import { omit } from '../common/omit.js';
import { Inject, Injectable } from '@nestjs/common';
import type {
  IncidentDto,
  IncidentSeverity,
  IncidentType,
  OffsetPage,
} from '@repo/shared';
import { and, count, desc, eq, ne } from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  OffsetPaginationQueryDto,
  paginate,
} from '../common/pagination/index.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { LocationService } from '../ledger/location.service.js';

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
    query: OffsetPaginationQueryDto,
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
      return {
        page: page.page,
        data: page.data.map((row) => ({
          ...omit(row, 'tenantId'),
          type: row.type as IncidentType,
          severity: row.severity as IncidentSeverity,
          status: row.status as 'OPEN',
          createdAt: row.createdAt.toISOString(),
        })),
      };
    });
  }
}
