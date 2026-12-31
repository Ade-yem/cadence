import { omit } from '../common/omit.js';
import { Inject, Injectable } from '@nestjs/common';
import type {
  IncidentDto,
  IncidentSeverity,
  IncidentType,
  OffsetPage,
} from '@repo/shared';
import { and, count, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import { extractRows } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { LocationService } from '../ledger/location.service.js';
import type { IncidentsQueryDto } from './incidents.dto.js';

export interface IncidentInput {
  tenantId: string;
  branchId: string;
  departmentId: string;
  type: IncidentType;
  severity: IncidentSeverity;
  subjectType: string;
  subjectId: string;
  summary: Record<string, unknown>;
}

type IncidentRow = typeof schema.incidents.$inferSelect;

interface SummaryLine {
  itemId?: string | null;
  expected?: string;
  counted?: string;
  submitted?: string;
  accepted?: string;
}

const NOTHING = {
  departmentName: '',
  number: null,
  batchId: null,
  batchNumber: null,
  madeByName: null,
  countedByName: null,
  customerName: null,
};

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;
const linesOf = (summary: Record<string, unknown>) =>
  Array.isArray(summary.lines) ? (summary.lines as SummaryLine[]) : [];

/** Incidents are raised only inside the transaction of the operation that caused them. */
@Injectable()
export class IncidentService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly locations: LocationService,
  ) {}

  async raise(tx: TenantTx, incident: IncidentInput): Promise<void> {
    await tx.insert(schema.incidents).values(incident);
  }

  list(
    actor: ActorContext,
    query: IncidentsQueryDto,
  ): Promise<OffsetPage<IncidentDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.incidents;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        // A credit breach reveals customer money.
        actor.permissions.has(PERMISSION_KEYS.CUSTOMERS_READ)
          ? undefined
          : ne(table.type, 'DEBT_CEILING_BREACH'),
        query.types?.length ? inArray(table.type, query.types) : undefined,
        query.from ? gte(table.createdAt, new Date(query.from)) : undefined,
      );
      const page = await paginate(
        () =>
          tx
            .select()
            .from(table)
            .where(where)
            .orderBy(desc(table.createdAt), desc(table.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () =>
          Number(
            (await tx.select({ value: count() }).from(table).where(where))[0]
              ?.value ?? 0,
          ),
        norm.page,
        norm.pageSize,
      );
      const about = await this.about(tx, actor.tenantId, page.data);
      return {
        page: page.page,
        data: page.data.map((row) => {
          const { items, ...names } = about(row);
          return {
            ...omit(row, 'tenantId'),
            type: row.type as IncidentType,
            severity: row.severity as IncidentSeverity,
            status: row.status as 'OPEN',
            createdAt: row.createdAt.toISOString(),
            ...names,
            reason: text(row.summary.reason),
            lines: linesOf(row.summary).map((line) => {
              const item = items.find((i) => i.id === line.itemId);
              return {
                itemId: line.itemId ?? null,
                label: line.itemId ? (item?.name ?? 'Item') : 'Cash',
                uom: item?.uom ?? null,
                // Transfers were first recorded as submitted and accepted.
                expected: line.expected ?? line.submitted ?? '0.0000',
                counted: line.counted ?? line.accepted ?? '0.0000',
              };
            }),
          };
        }),
      };
    });
  }

  /** The people and documents a page of incidents is about. */
  private async about(tx: TenantTx, tenantId: string, rows: IncidentRow[]) {
    if (!rows.length) return () => ({ ...NOTHING, items: [] });
    const ids = sql.join(
      rows.map((row) => sql`${row.id}::uuid`),
      sql`, `,
    );
    const names = extractRows<{
      id: string;
      department: string;
      number: string | null;
      batch_id: string | null;
      batch_number: string | null;
      made_by: string | null;
      counted_by: string | null;
      customer: string | null;
    }>(
      await tx.execute(sql`
        SELECT x.id, d.name AS department,
               COALESCE(t.number, b.number, o.number) AS number,
               b.id AS batch_id, b.number AS batch_number,
               made.display_name AS made_by, counted.display_name AS counted_by,
               c.display_name AS customer
          FROM public.incidents x
          JOIN public.departments d ON d.tenant_id = x.tenant_id AND d.id = x.department_id
          LEFT JOIN public.stock_transfers t
            ON x.subject_type = 'stock_transfer' AND t.tenant_id = x.tenant_id AND t.id = x.subject_id
          LEFT JOIN public.production_batches b
            ON b.tenant_id = x.tenant_id
           AND b.id = CASE x.subject_type WHEN 'production_batch' THEN x.subject_id ELSE t.batch_id END
          LEFT JOIN public.orders o
            ON x.subject_type = 'order' AND o.tenant_id = x.tenant_id AND o.id = x.subject_id
          LEFT JOIN public.customers c ON c.tenant_id = o.tenant_id AND c.id = o.customer_id
          LEFT JOIN public.shifts s
            ON x.subject_type = 'shift' AND s.tenant_id = x.tenant_id AND s.id = x.subject_id
          LEFT JOIN public.tenant_memberships made
            ON made.tenant_id = x.tenant_id AND made.id = b.created_by_membership_id
          LEFT JOIN public.tenant_memberships counted
            ON counted.tenant_id = x.tenant_id
           AND counted.id = COALESCE(t.accepted_by_membership_id,
                                     (x.summary->>'countedByMembershipId')::uuid,
                                     s.opened_by_membership_id)
         WHERE x.tenant_id = ${tenantId}::uuid AND x.id IN (${ids})`),
    );
    const itemIds = rows
      .flatMap((row) => linesOf(row.summary))
      .flatMap((line) => line.itemId ?? []);
    const items = itemIds.length
      ? await tx
          .select({
            id: schema.catalogItems.id,
            name: schema.catalogItems.name,
            uom: schema.catalogItems.uom,
          })
          .from(schema.catalogItems)
          .where(
            and(
              eq(schema.catalogItems.tenantId, tenantId),
              inArray(schema.catalogItems.id, [...new Set(itemIds)]),
            ),
          )
      : [];
    return (row: IncidentRow) => {
      const found = names.find((n) => n.id === row.id);
      return found
        ? {
            departmentName: found.department,
            number: found.number,
            batchId: found.batch_id,
            batchNumber: found.batch_number,
            madeByName: found.made_by,
            countedByName: found.counted_by,
            customerName: found.customer,
            items,
          }
        : { ...NOTHING, items };
    };
  }
}
