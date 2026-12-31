import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ERROR_CODES, type OffsetPage } from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  getColumns,
  ilike,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import {
  normalizeOffsetPagination,
  paginate,
  type OffsetPaginationQueryDto,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import type { UpdateSupplierDto } from './dto/supplier.dto.js';

export type SupplierRow = typeof schema.suppliers.$inferSelect;

/**
 * Service managing supplier directories and vendor procurement references.
 */
@Injectable()
export class SuppliersService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly auditService: AuditService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  private withTenant<T>(
    tenantId: string,
    fn: (client: Database) => Promise<T>,
  ): Promise<T> {
    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, (tx) =>
        fn(tx as unknown as Database),
      );
    }
    return fn(this.db);
  }

  /**
   * Retrieves paginated suppliers for the specified tenant.
   */
  async list(
    tenantId: string,
    query: OffsetPaginationQueryDto = {},
  ): Promise<OffsetPage<SupplierRow & { lastDeliveryOn: string | null }>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'name',
      'status',
    ]);

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [eq(schema.suppliers.tenantId, tenantId)];

      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.suppliers.status, norm.status));
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          or(
            ilike(schema.suppliers.name, pattern),
            ilike(schema.suppliers.contactName, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'name'
          ? schema.suppliers.name
          : norm.sort === 'status'
            ? schema.suppliers.status
            : schema.suppliers.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        () =>
          client
            .select({
              ...getColumns(schema.suppliers),
              lastDeliveryOn: sql<string | null>`(
                SELECT max(r.received_on)::text FROM public.procurement_receipts r
                 WHERE r.tenant_id = suppliers.tenant_id AND r.supplier_id = suppliers.id
                   AND r.status = 'POSTED' AND r.reverses_receipt_id IS NULL)`,
            })
            .from(schema.suppliers)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.suppliers.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.suppliers)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Retrieves a single supplier by ID within the caller's tenant.
   */
  async findById(
    actor: ActorContext,
    supplierId: string,
  ): Promise<SupplierRow> {
    return this.withTenant(actor.tenantId, async (client) => {
      const [supplier] = await client
        .select()
        .from(schema.suppliers)
        .where(
          and(
            eq(schema.suppliers.tenantId, actor.tenantId),
            eq(schema.suppliers.id, supplierId),
          ),
        )
        .limit(1);

      if (!supplier) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Supplier not found.',
          requestId: actor.requestId,
        });
      }

      return supplier;
    });
  }

  /**
   * Registers a new vendor supplier with audit attribution.
   */
  async create(
    tenantId: string,
    actor: ActorContext,
    input: {
      name: string;
      externalReference?: string;
      contactName?: string;
      contactPhone?: string;
      contactEmail?: string;
    },
  ) {
    return this.withTenant(tenantId, async (client) => {
      const [supplier] = await client
        .insert(schema.suppliers)
        .values({
          tenantId,
          name: input.name,
          normalizedName: input.name.trim().toLowerCase(),
          externalReference: input.externalReference,
          contactName: input.contactName,
          contactPhone: input.contactPhone,
          contactEmail: input.contactEmail,
          status: 'ACTIVE',
        })
        .returning();

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'suppliers:create',
        subjectType: 'supplier',
        subjectId: supplier!.id,
        requestId: actor.requestId,
        summary: { name: supplier!.name },
      });

      return supplier!;
    });
  }

  /**
   * Updates editable supplier fields or status with optimistic concurrency and audits.
   */
  async update(
    actor: ActorContext,
    supplierId: string,
    dto: UpdateSupplierDto,
  ): Promise<SupplierRow> {
    return this.withTenant(actor.tenantId, async (client) => {
      const [current] = await client
        .select()
        .from(schema.suppliers)
        .where(
          and(
            eq(schema.suppliers.tenantId, actor.tenantId),
            eq(schema.suppliers.id, supplierId),
          ),
        )
        .limit(1);

      if (!current) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Supplier not found.',
          requestId: actor.requestId,
        });
      }

      if (
        dto.expectedUpdatedAt !== undefined &&
        new Date(dto.expectedUpdatedAt).getTime() !==
          current.updatedAt.getTime()
      ) {
        throw new ConflictException({
          code: ERROR_CODES.STALE_RECORD,
          message: 'Supplier record has been modified. Refresh and retry.',
          requestId: actor.requestId,
        });
      }

      const changedFields: string[] = [];
      const updates: Partial<typeof schema.suppliers.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (dto.name !== undefined && dto.name !== current.name) {
        updates.name = dto.name;
        updates.normalizedName = dto.name.trim().toLowerCase();
        changedFields.push('name');
      }
      for (const field of [
        'contactName',
        'contactPhone',
        'contactEmail',
      ] as const) {
        if (dto[field] !== undefined && dto[field] !== current[field]) {
          updates[field] = dto[field];
          changedFields.push(field);
        }
      }

      const statusChanged =
        dto.status !== undefined && dto.status !== current.status;
      if (statusChanged) {
        updates.status = dto.status;
      }

      if (changedFields.length === 0 && !statusChanged) {
        return current;
      }

      const [updated] = await client
        .update(schema.suppliers)
        .set(updates)
        .where(
          and(
            eq(schema.suppliers.tenantId, actor.tenantId),
            eq(schema.suppliers.id, supplierId),
          ),
        )
        .returning();

      if (changedFields.length > 0) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'supplier:update',
          subjectType: 'supplier',
          subjectId: supplierId,
          requestId: actor.requestId,
          summary: { changedFields },
        });
      }

      if (statusChanged) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'supplier:status:update',
          subjectType: 'supplier',
          subjectId: supplierId,
          requestId: actor.requestId,
          summary: { from: current.status, to: dto.status! },
        });
      }

      return updated!;
    });
  }
}
