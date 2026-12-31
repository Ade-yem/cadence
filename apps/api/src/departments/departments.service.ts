import {
  Injectable,
  Inject,
  Optional,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { EntitlementService } from '../subscriptions/entitlement.service.js';
import * as schema from '../database/schema/index.js';
import {
  eq,
  and,
  ne,
  or,
  asc,
  desc,
  count,
  ilike,
  inArray,
  type SQL,
} from 'drizzle-orm';
import {
  BASE_ROLE_KEYS,
  DEPARTMENT_CAPABILITIES,
  DEPARTMENT_TYPES,
  ERROR_CODES,
  areCapabilitiesValidForType,
  type CreateDepartmentDto,
  type DepartmentType,
  type OffsetPage,
  type UpdateDepartmentDto,
} from '@repo/shared';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  paginate,
  OffsetPaginationQueryDto,
} from '../common/pagination/index.js';
import { IsOptional, IsUUID } from 'class-validator';

export class ListDepartmentsQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsUUID('4')
  branchId?: string;
}

export type CreateDepartmentInput = CreateDepartmentDto;
export type UpdateDepartmentInput = UpdateDepartmentDto & {
  capabilities?: string[];
  requiresShift?: boolean;
};

/**
 * Service managing tenant department catalog operations including creation,
 * renaming, status toggling, and tenant-scoped retrieval.
 */
@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    @Optional()
    private readonly tenantDb?: TenantDbService,
    @Optional()
    private readonly entitlementService?: EntitlementService,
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
   * Retrieves all departments belonging strictly to the specified tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @returns An array of department records for the tenant.
   */
  async list(
    tenantId: string,
    query: ListDepartmentsQueryDto = {},
    actor?: ActorContext,
  ): Promise<OffsetPage<typeof schema.departments.$inferSelect>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'name',
      'code',
      'status',
    ]);

    if (
      actor &&
      actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
      actor.departmentIds.length === 0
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
      const conditions: SQL[] = [eq(schema.departments.tenantId, tenantId)];

      if (actor && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
        conditions.push(
          inArray(schema.departments.id, [...actor.departmentIds]),
        );
      }
      if (query.branchId) {
        conditions.push(eq(schema.departments.branchId, query.branchId));
      }
      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.departments.status, norm.status));
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          or(
            ilike(schema.departments.name, pattern),
            ilike(schema.departments.code, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'name'
          ? schema.departments.name
          : norm.sort === 'code'
            ? schema.departments.code
            : norm.sort === 'status'
              ? schema.departments.status
              : schema.departments.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        () =>
          client
            .select()
            .from(schema.departments)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.departments.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.departments)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Creates a new department within a branch belonging to the tenant.
   *
   * @param tenantId - The UUID of the tenant owning the department.
   * @param input - The department creation parameters including a valid DepartmentType.
   * @returns The created department database record.
   * @throws {BadRequestException} If type is missing or not in DEPARTMENT_TYPES.
   * @throws {NotFoundException} If the specified branchId does not belong to the tenant.
   * @throws {ConflictException} If a department with the same name or code already exists in the branch.
   */
  async create(tenantId: string, input: CreateDepartmentInput) {
    if (!input.type || !DEPARTMENT_TYPES.includes(input.type)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: `Department type must be one of: ${DEPARTMENT_TYPES.join(', ')}`,
      });
    }

    return this.withTenant(tenantId, async (client) => {
      if (this.entitlementService) {
        await this.entitlementService.assertCapacity(
          tenantId,
          'departments',
          client,
        );
      }

      // 1. Verify branch belongs to this tenant (cross-tenant protection)
      const [branch] = await client
        .select({ id: schema.branches.id })
        .from(schema.branches)
        .where(
          and(
            eq(schema.branches.tenantId, tenantId),
            eq(schema.branches.id, input.branchId),
          ),
        )
        .limit(1);

      if (!branch) {
        throw new NotFoundException('Branch not found in tenant');
      }

      // 2. Verify department name and code uniqueness in the branch
      const existing = await client
        .select({
          id: schema.departments.id,
          code: schema.departments.code,
          name: schema.departments.name,
        })
        .from(schema.departments)
        .where(
          and(
            eq(schema.departments.tenantId, tenantId),
            eq(schema.departments.branchId, input.branchId),
            or(
              eq(schema.departments.name, input.name),
              eq(schema.departments.code, input.code),
            ),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        const match = existing[0]!;
        if (match.code === input.code) {
          throw new ConflictException(
            'Department code already exists in this branch',
          );
        }
        throw new ConflictException(
          'Department name already exists in this branch',
        );
      }

      const [dept] = await client
        .insert(schema.departments)
        .values({
          tenantId,
          branchId: input.branchId,
          slug: input.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
          name: input.name,
          code: input.code,
          type: input.type,
          capabilities: [...DEPARTMENT_CAPABILITIES[input.type]],
          requiresShift: true,
          description: input.description || null,
          status: 'ACTIVE',
        })
        .returning();

      return dept;
    });
  }

  /**
   * Updates an existing department's name, code, type, description, or status.
   *
   * @param tenantId - The UUID of the tenant owning the department.
   * @param departmentId - The UUID of the department to update.
   * @param input - The update fields.
   * @returns The updated department database record.
   * @throws {BadRequestException} If a provided type is not in DEPARTMENT_TYPES.
   * @throws {NotFoundException} If the department is not found in the tenant.
   * @throws {ConflictException} If name or code conflicts with another department in the branch.
   */
  async update(
    tenantId: string,
    departmentId: string,
    input: UpdateDepartmentInput,
  ) {
    if (input.type !== undefined && !DEPARTMENT_TYPES.includes(input.type)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: `Department type must be one of: ${DEPARTMENT_TYPES.join(', ')}`,
      });
    }

    return this.withTenant(tenantId, async (client) => {
      // 1. Locate department within tenant scope
      const [department] = await client
        .select()
        .from(schema.departments)
        .where(
          and(
            eq(schema.departments.tenantId, tenantId),
            eq(schema.departments.id, departmentId),
          ),
        )
        .limit(1);

      if (!department) {
        throw new NotFoundException('Department not found');
      }

      if (
        input.status === 'ACTIVE' &&
        department.status === 'INACTIVE' &&
        this.entitlementService
      ) {
        await this.entitlementService.assertCapacity(
          tenantId,
          'departments',
          client,
        );
      }

      // 2. If renaming or changing code, check for collision in the same branch excluding this department
      const nameChanged = input.name && input.name !== department.name;
      const codeChanged = input.code && input.code !== department.code;

      if (nameChanged || codeChanged) {
        const collisionConditions = [];
        if (nameChanged)
          collisionConditions.push(eq(schema.departments.name, input.name!));
        if (codeChanged)
          collisionConditions.push(eq(schema.departments.code, input.code!));

        const conflict = await client
          .select({
            id: schema.departments.id,
            code: schema.departments.code,
            name: schema.departments.name,
          })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.tenantId, tenantId),
              eq(schema.departments.branchId, department.branchId),
              ne(schema.departments.id, departmentId),
              or(...collisionConditions),
            ),
          )
          .limit(1);

        if (conflict.length > 0) {
          const match = conflict[0]!;
          if (codeChanged && match.code === input.code) {
            throw new ConflictException(
              'Department code already exists in this branch',
            );
          }
          throw new ConflictException(
            'Department name already exists in this branch',
          );
        }
      }

      const effectiveType = (input.type ?? department.type) as DepartmentType;
      if (input.capabilities !== undefined) {
        if (!areCapabilitiesValidForType(effectiveType, input.capabilities)) {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: `One or more capabilities are not valid for department type ${effectiveType}.`,
          });
        }
      }

      // 3. Perform update
      const [updated] = await client
        .update(schema.departments)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.capabilities !== undefined
            ? { capabilities: input.capabilities }
            : {}),
          ...(input.requiresShift !== undefined
            ? { requiresShift: input.requiresShift }
            : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.departments.tenantId, tenantId),
            eq(schema.departments.id, departmentId),
          ),
        )
        .returning();

      return updated;
    });
  }
}
