import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type BranchDto,
  type OffsetPage,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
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
import { EntitlementService } from '../subscriptions/entitlement.service.js';
import type { UpdateBranchDto } from './dto/update-branch.dto.js';

export function toBranchDto(
  row: typeof schema.branches.$inferSelect,
): BranchDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    code: row.code,
    timezone: row.timezone,
    address: row.address ?? null,
    contactEmail: row.contactEmail ?? null,
    contactPhone: row.contactPhone ?? null,
    managerMembershipId: row.managerMembershipId ?? null,
    status: row.status,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt),
  };
}

/**
 * Service managing branch facility records and uniqueness constraints within tenant scopes.
 */
@Injectable()
export class BranchesService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    @Optional()
    private readonly tenantDb?: TenantDbService,
    @Optional()
    private readonly entitlementService?: EntitlementService,
    @Optional()
    private readonly auditService?: AuditService,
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
   * Retrieves paginated branches visible to the caller within a specific tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @param query - Offset pagination, search, status, and sort parameters.
   * @param actor - Optional actor context for non-owner branch scoping.
   * @returns Paginated `OffsetPage<BranchDto>`.
   */
  async list(
    tenantId: string,
    query: OffsetPaginationQueryDto = {},
    actor?: ActorContext,
  ): Promise<OffsetPage<BranchDto>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'name',
      'code',
      'status',
    ]);

    if (
      actor &&
      actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
      actor.branchIds.length === 0
    ) {
      return {
        data: [],
        page: {
          page: norm.page,
          pageSize: norm.pageSize,
          totalRecords: 0,
          totalPages: 1,
        },
      };
    }

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [eq(schema.branches.tenantId, tenantId)];

      if (actor && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
        conditions.push(inArray(schema.branches.id, [...actor.branchIds]));
      }
      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.branches.status, norm.status));
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          or(
            ilike(schema.branches.name, pattern),
            ilike(schema.branches.code, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'name'
          ? schema.branches.name
          : norm.sort === 'code'
            ? schema.branches.code
            : norm.sort === 'status'
              ? schema.branches.status
              : schema.branches.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rows = await client
            .select()
            .from(schema.branches)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.branches.id))
            .limit(norm.pageSize)
            .offset(norm.offset);
          return rows.map(toBranchDto);
        },
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.branches)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Registers a new branch location for a tenant, enforcing plan branch capacity.
   *
   * @param tenantId - The UUID of the tenant.
   * @param input - Branch parameters including title, code, and timezone.
   * @returns The newly created branch record.
   * @throws {ConflictException} If a branch with the specified code already exists in the tenant.
   * @throws {ForbiddenException} With `PLAN_LIMIT_REACHED` if branch limit is reached.
   */
  async create(
    tenantId: string,
    input: {
      name: string;
      code: string;
      timezone?: string;
      address?: string | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
    },
  ) {
    return this.withTenant(tenantId, async (client) => {
      if (this.entitlementService) {
        await this.entitlementService.assertCapacity(
          tenantId,
          'branches',
          client,
        );
      }

      const existing = await client
        .select()
        .from(schema.branches)
        .where(
          and(
            eq(schema.branches.tenantId, tenantId),
            eq(schema.branches.code, input.code),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Branch code already exists',
        });
      }

      const values: typeof schema.branches.$inferInsert = {
        tenantId,
        name: input.name,
        code: input.code,
        timezone: input.timezone || 'UTC',
        status: 'ACTIVE',
      };
      if (input.address !== undefined) values.address = input.address;
      if (input.contactEmail !== undefined)
        values.contactEmail = input.contactEmail;
      if (input.contactPhone !== undefined)
        values.contactPhone = input.contactPhone;

      const [branch] = await client
        .insert(schema.branches)
        .values(values)
        .returning();

      return branch;
    });
  }

  /**
   * Updates an existing branch's profile, manager assignment, or active status.
   *
   * @param actor - Authenticated actor context.
   * @param branchId - Target branch UUID.
   * @param dto - Validated branch update fields.
   * @returns Updated `BranchDto`.
   */
  async update(
    actor: ActorContext,
    branchId: string,
    dto: UpdateBranchDto,
  ): Promise<BranchDto> {
    if (
      actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
      !actor.branchIds.includes(branchId)
    ) {
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Branch not found.',
        requestId: actor.requestId,
      });
    }

    return this.withTenant(actor.tenantId, async (client) => {
      const [current] = await client
        .select()
        .from(schema.branches)
        .where(
          and(
            eq(schema.branches.tenantId, actor.tenantId),
            eq(schema.branches.id, branchId),
          ),
        )
        .limit(1);

      if (!current) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Branch not found.',
          requestId: actor.requestId,
        });
      }

      if (dto.code !== undefined && dto.code !== current.code) {
        const [dup] = await client
          .select({ id: schema.branches.id })
          .from(schema.branches)
          .where(
            and(
              eq(schema.branches.tenantId, actor.tenantId),
              eq(schema.branches.code, dto.code),
            ),
          )
          .limit(1);
        if (dup) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'A branch with this code already exists.',
            requestId: actor.requestId,
          });
        }
      }

      if (
        dto.managerMembershipId !== undefined &&
        dto.managerMembershipId !== null
      ) {
        const [mgr] = await client
          .select({
            id: schema.tenantMemberships.id,
            status: schema.tenantMemberships.status,
            roleKey: schema.tenantMemberships.roleKey,
            baseRoleKey: schema.tenantRoles.baseRoleKey,
          })
          .from(schema.tenantMemberships)
          .innerJoin(
            schema.tenantRoles,
            and(
              eq(
                schema.tenantRoles.tenantId,
                schema.tenantMemberships.tenantId,
              ),
              eq(schema.tenantRoles.code, schema.tenantMemberships.roleKey),
            ),
          )
          .where(
            and(
              eq(schema.tenantMemberships.tenantId, actor.tenantId),
              eq(schema.tenantMemberships.id, dto.managerMembershipId),
            ),
          )
          .limit(1);

        if (!mgr || mgr.status !== 'ACTIVE') {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: 'Branch manager must be an active member of the tenant.',
            requestId: actor.requestId,
          });
        }

        if (mgr.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
          const [assigned] = await client
            .select({ branchId: schema.membershipBranches.branchId })
            .from(schema.membershipBranches)
            .where(
              and(
                eq(schema.membershipBranches.tenantId, actor.tenantId),
                eq(schema.membershipBranches.membershipId, mgr.id),
                eq(schema.membershipBranches.branchId, branchId),
              ),
            )
            .limit(1);
          if (!assigned) {
            throw new BadRequestException({
              code: ERROR_CODES.VALIDATION_FAILED,
              message: 'Branch manager must be assigned to this branch.',
              requestId: actor.requestId,
            });
          }
        }
      }

      if (dto.status === 'INACTIVE' && current.status === 'ACTIVE') {
        const [activeRow] = await client
          .select({ value: count() })
          .from(schema.branches)
          .where(
            and(
              eq(schema.branches.tenantId, actor.tenantId),
              eq(schema.branches.status, 'ACTIVE'),
            ),
          );
        if (Number(activeRow?.value ?? 0) <= 1) {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'Cannot deactivate the last active branch.',
            requestId: actor.requestId,
          });
        }
      }

      if (
        dto.status === 'ACTIVE' &&
        current.status === 'INACTIVE' &&
        this.entitlementService
      ) {
        await this.entitlementService.assertCapacity(
          actor.tenantId,
          'branches',
          client,
        );
      }

      const changedFields: string[] = [];
      const updates: Partial<typeof schema.branches.$inferInsert> = {
        updatedAt: new Date(),
      };
      const editableFields = [
        'name',
        'code',
        'timezone',
        'address',
        'contactEmail',
        'contactPhone',
        'managerMembershipId',
      ] as const;

      for (const field of editableFields) {
        if (dto[field] !== undefined && dto[field] !== current[field]) {
          (updates as Record<string, unknown>)[field] = dto[field];
          changedFields.push(field);
        }
      }

      const statusChanged =
        dto.status !== undefined && dto.status !== current.status;
      if (statusChanged) {
        updates.status = dto.status;
      }

      if (changedFields.length === 0 && !statusChanged) {
        return toBranchDto(current);
      }

      const [updated] = await client
        .update(schema.branches)
        .set(updates)
        .where(
          and(
            eq(schema.branches.tenantId, actor.tenantId),
            eq(schema.branches.id, branchId),
          ),
        )
        .returning();

      if (this.auditService) {
        if (changedFields.length > 0) {
          await this.auditService.log({
            tenantId: actor.tenantId,
            actorAuthUserId: actor.authUserId,
            actorMembershipId: actor.membershipId,
            action: 'branch:update',
            subjectType: 'branch',
            subjectId: branchId,
            requestId: actor.requestId,
            summary: { changedFields },
          });
        }
        if (statusChanged) {
          await this.auditService.log({
            tenantId: actor.tenantId,
            actorAuthUserId: actor.authUserId,
            actorMembershipId: actor.membershipId,
            action: 'branch:status:update',
            subjectType: 'branch',
            subjectId: branchId,
            requestId: actor.requestId,
            summary: { from: current.status, to: dto.status! },
          });
        }
      }

      return toBranchDto(updated!);
    });
  }
}
