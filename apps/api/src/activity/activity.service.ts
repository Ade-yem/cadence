import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type ActivityItemDto,
  type ActivityType,
  type KeysetPage,
} from '@repo/shared';
import { sql, type SQL } from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { extractRows } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import type { ListActivityQueryDto } from './activity.dto.js';
import {
  decodeActivityCursor,
  encodeActivityCursor,
  toActivityItemDto,
} from './activity.mapper.js';

interface RawActivityRow {
  id: string;
  source: string;
  type: ActivityType;
  occurred_at: Date | string;
  title: string;
  actor_name: string;
  amount: string | null;
  currency: string | null;
  status: string;
  target_kind: string;
  target_id: string;
}

@Injectable()
export class ActivityService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
  ) {}

  async list(
    actor: ActorContext,
    query: ListActivityQueryDto,
  ): Promise<KeysetPage<ActivityItemDto>> {
    const limit = query.limit ?? 50;
    const cursor = query.cursor ? decodeActivityCursor(query.cursor) : null;
    if (query.cursor && !cursor) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Invalid activity cursor.',
      });
    }

    const canProc = actor.permissions.has(PERMISSION_KEYS.PROCUREMENT_READ);
    const canCash = actor.permissions.has(PERMISSION_KEYS.EXPENSES_READ);
    const canCount = actor.permissions.has(PERMISSION_KEYS.INVENTORY_COUNT);
    const canAdjust = actor.permissions.has(PERMISSION_KEYS.INVENTORY_ADJUST);
    const canShifts = actor.permissions.has(PERMISSION_KEYS.SHIFTS_READ);

    if (!canProc && !canCash && !canCount && !canAdjust && !canShifts) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You do not have permission to view department activity.',
      });
    }

    if (
      actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
      actor.departmentIds.length === 0
    ) {
      return { data: [], page: { limit, nextCursor: null } };
    }

    const deptIds = [...actor.departmentIds];
    const deptFilter = (col: SQL) =>
      actor.baseRoleKey === BASE_ROLE_KEYS.OWNER
        ? sql`TRUE`
        : sql`${col} IN (${sql.join(
            deptIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`;

    const branches: SQL[] = [];
    if (canProc) {
      branches.push(sql`
        SELECT r.id::text AS id, 'receipt'::text AS source,
               CASE WHEN r.reverses_receipt_id IS NOT NULL THEN 'RECEIPT_REVERSED' ELSE 'RECEIPT_POSTED' END AS type,
               date_trunc('milliseconds', r.created_at) AS occurred_at,
               ('Delivery ' || r.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               r.total_amount::text AS amount, r.currency AS currency,
               r.status AS status, 'receipt'::text AS target_kind, r.id::text AS target_id
          FROM public.procurement_receipts r
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = r.tenant_id AND m.id = r.created_by_membership_id
         WHERE r.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`r.department_id`)}
      `);
      branches.push(sql`
        SELECT p.id::text AS id, 'po'::text AS source,
               CASE WHEN p.status = 'CANCELLED' THEN 'PO_CANCELLED' ELSE 'PO_RAISED' END AS type,
               date_trunc('milliseconds', p.created_at) AS occurred_at,
               ('PO ' || p.number) AS title,
               NULL::text AS amount, NULL::text AS currency,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               p.status AS status, 'purchase_order'::text AS target_kind, p.id::text AS target_id
          FROM public.purchase_orders p
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = p.tenant_id AND m.id = p.created_by_membership_id
         WHERE p.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`p.department_id`)}
      `);
    }
    if (canCash) {
      branches.push(sql`
        SELECT e.id::text AS id, 'expense'::text AS source,
               CASE e.status
                 WHEN 'APPROVED' THEN 'CASH_APPROVED'
                 WHEN 'REJECTED' THEN 'CASH_REJECTED'
                 WHEN 'REVERSED' THEN 'CASH_REVERSED'
                 ELSE 'CASH_RECORDED'
               END AS type,
               date_trunc('milliseconds', e.created_at) AS occurred_at,
               ('Cash ' || e.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               e.amount::text AS amount, e.currency AS currency,
               e.status AS status, 'expense'::text AS target_kind, e.id::text AS target_id
          FROM public.cash_expenses e
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = e.tenant_id AND m.id = e.created_by_membership_id
         WHERE e.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`e.department_id`)}
      `);
    }
    if (canCount) {
      branches.push(sql`
        SELECT c.id::text AS id, 'count'::text AS source,
               'COUNT_RECORDED'::text AS type,
               date_trunc('milliseconds', c.created_at) AS occurred_at,
               ('Stock count ' || c.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               NULL::text AS amount, NULL::text AS currency,
               'RECORDED'::text AS status, 'count'::text AS target_kind, c.id::text AS target_id
          FROM public.stock_counts c
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = c.tenant_id AND m.id = c.created_by_membership_id
         WHERE c.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`c.department_id`)}
      `);
    }
    if (canAdjust) {
      branches.push(sql`
        SELECT a.id::text AS id, 'adjustment'::text AS source,
               'STOCK_ADJUSTED'::text AS type,
               date_trunc('milliseconds', a.created_at) AS occurred_at,
               ('Adjustment ' || a.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               NULL::text AS amount, NULL::text AS currency,
               'POSTED'::text AS status, 'adjustment'::text AS target_kind, a.id::text AS target_id
          FROM public.inventory_adjustments a
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = a.tenant_id AND m.id = a.created_by_membership_id
         WHERE a.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`a.department_id`)}
      `);
    }
    if (canShifts) {
      branches.push(sql`
        SELECT s.id::text AS id, 'shift'::text AS source,
               CASE s.status
                 WHEN 'SEALED' THEN 'SHIFT_SEALED'
                 WHEN 'AWAITING_INCOMING_SIGNOFF' THEN 'HANDOVER_SUBMITTED'
                 ELSE 'SHIFT_OPENED'
               END AS type,
               date_trunc('milliseconds', s.opened_at) AS occurred_at,
               'Department shift' AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               NULL::text AS amount, NULL::text AS currency,
               s.status AS status, 'shift'::text AS target_kind, s.id::text AS target_id
          FROM public.shifts s
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = s.tenant_id AND m.id = s.opened_by_membership_id
         WHERE s.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`s.department_id`)}
      `);
    }

    const unionSql = sql.join(branches, sql` UNION ALL `);
    const typeFilter =
      query.types && query.types.length > 0
        ? sql`AND act.type IN (${sql.join(
            query.types.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``;
    const cursorFilter = cursor
      ? sql`AND (act.occurred_at, act.source, act.id) < (${cursor.occurredAt}::timestamptz, ${cursor.source}, ${cursor.id})`
      : sql``;

    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const result = await tx.execute(sql`
        SELECT act.*
          FROM (${unionSql}) act
         WHERE TRUE
           ${typeFilter}
           ${cursorFilter}
         ORDER BY act.occurred_at DESC, act.source DESC, act.id DESC
         LIMIT ${limit + 1}
      `);
      const rows = extractRows<RawActivityRow>(result);
      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        data: pageRows.map((row) =>
          toActivityItemDto({
            id: row.id,
            type: row.type,
            occurredAt:
              row.occurred_at instanceof Date
                ? row.occurred_at
                : new Date(row.occurred_at),
            title: row.title,
            actorName: row.actor_name,
            amount: row.amount,
            currency: row.currency,
            status: row.status,
            targetKind: row.target_kind,
            targetId: row.target_id,
          }),
        ),
        page: {
          limit,
          nextCursor:
            hasMore && last
              ? encodeActivityCursor({
                  occurredAt: (last.occurred_at instanceof Date
                    ? last.occurred_at
                    : new Date(last.occurred_at)
                  ).toISOString(),
                  source: last.source,
                  id: last.id,
                })
              : null,
        },
      };
    });
  }
}
