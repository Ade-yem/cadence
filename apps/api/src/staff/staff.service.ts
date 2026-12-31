import { applyModuleFilter } from '../subscriptions/entitlements.js';
import {
  Injectable,
  Inject,
  Optional,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import {
  eq,
  and,
  asc,
  count,
  desc,
  ilike,
  inArray,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { AuthService } from '../auth/auth.service.js';
import { PermissionResolutionService } from '../access-control/permission-resolution.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type BaseRoleKey,
  type OffsetPage,
} from '@repo/shared';
import { EntitlementService } from '../subscriptions/entitlement.service.js';
import {
  normalizeOffsetPagination,
  paginate,
  OffsetPaginationQueryDto,
} from '../common/pagination/index.js';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class ListStaffQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsString()
  roleKey?: string;

  @IsOptional()
  @IsUUID('4')
  branchId?: string;
}

export interface UpdateStaffAccessInput {
  roleKey?: string;
  customPermissions?: string[];
  branchIds?: string[];
  departmentIds?: string[];
}

export interface CreateStaffInput {
  authUserId: string;
  displayName: string;
  roleKey: string;
  branchIds?: string[];
  departmentIds?: string[];
  status?: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
}

/**
 * Service managing tenant staff memberships, branch/department access assignments,
 * and role ceiling validation.
 */
@Injectable()
export class StaffService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly permissionResolution: PermissionResolutionService,
    @Optional()
    private readonly auditService?: AuditService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
    @Optional()
    private readonly entitlementService?: EntitlementService,
    @Optional()
    private readonly authService?: AuthService,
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

  private get client(): Database {
    return (
      (this.tenantDb?.getCurrentTx() as unknown as Database | undefined) ??
      this.db
    );
  }

  private async runTx<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
    const active = this.tenantDb?.getCurrentTx();
    if (active) {
      return fn(active as unknown as Database);
    }
    return this.db.transaction((tx) => fn(tx as unknown as Database));
  }

  private async recordDenial(
    tenantId: string,
    actor: ActorContext,
    action: string,
    subjectId: string,
    reason: string,
  ): Promise<void> {
    if (!this.auditService) return;
    await this.auditService.logDeniedAttempt({
      tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType: 'membership',
      subjectId,
      requestId: actor.requestId,
      summary: { reason },
    });
  }

  /**
   * Ensures the calling actor is authorized to mutate the target member's membership.
   */
  private async assertCanMutateMember(
    tenantId: string,
    targetMembership: { id: string; roleKey: string },
    actor?: ActorContext,
  ): Promise<void> {
    if (!actor) return;

    const targetRole =
      typeof this.permissionResolution.resolveRole === 'function'
        ? await this.permissionResolution.resolveRole(
            tenantId,
            targetMembership.roleKey,
            this.tenantDb ? this.client : undefined,
          )
        : null;
    const targetIsOwner = targetRole
      ? targetRole.baseRoleKey === BASE_ROLE_KEYS.OWNER
      : targetMembership.roleKey === BASE_ROLE_KEYS.OWNER;

    if (targetIsOwner && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      await this.recordDenial(
        tenantId,
        actor,
        'staff:mutate_denied',
        targetMembership.id,
        'Non-OWNER cannot mutate OWNER member',
      );
      throw new ForbiddenException(
        'Only an OWNER can modify an OWNER membership',
      );
    }

    const targetPerms =
      targetRole?.grants ??
      (await this.permissionResolution.resolveRolePermissions(
        tenantId,
        targetMembership.roleKey,
        this.tenantDb ? this.client : undefined,
      ));
    if (actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      for (const perm of targetPerms) {
        if (!actor.permissions.has(perm)) {
          await this.recordDenial(
            tenantId,
            actor,
            'staff:mutate_denied',
            targetMembership.id,
            `Target member role ${targetMembership.roleKey} exceeds actor permissions`,
          );
          throw new ForbiddenException(
            'Cannot mutate a member whose role permissions exceed your own',
          );
        }
      }
    }
  }

  /**
   * Ensures the calling actor is authorized to assign `targetRoleKey`.
   */
  async assertCanAssignRole(
    tenantId: string,
    targetRoleKey: string,
    subjectId: string,
    actor?: ActorContext,
    dbClient?: Database,
  ): Promise<void> {
    if (!actor) return;

    const client = dbClient ?? (this.tenantDb ? this.client : undefined);
    const targetRole =
      typeof this.permissionResolution.resolveRole === 'function'
        ? await this.permissionResolution.resolveRole(
            tenantId,
            targetRoleKey,
            client,
          )
        : null;
    const targetIsOwner = targetRole
      ? targetRole.baseRoleKey === BASE_ROLE_KEYS.OWNER
      : targetRoleKey === BASE_ROLE_KEYS.OWNER;

    if (targetIsOwner && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      await this.recordDenial(
        tenantId,
        actor,
        'staff:role_assign_denied',
        subjectId,
        'Non-OWNER cannot assign OWNER role',
      );
      throw new ForbiddenException({
        code: ERROR_CODES.ROLE_ASSIGNMENT_FORBIDDEN,
        message: 'Only an OWNER can assign the OWNER role',
      });
    }

    const rolePerms =
      targetRole?.grants ??
      (await this.permissionResolution.resolveRolePermissions(
        tenantId,
        targetRoleKey,
        client,
      ));
    if (actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      // The actor's permissions are already limited to the plan's modules, so compare like with
      // like: a permission the plan does not include is inert for both of them.
      const enabled = this.entitlementService
        ? (await this.entitlementService.resolve(tenantId, client))
            .enabledModules
        : null;
      for (const perm of enabled
        ? applyModuleFilter(rolePerms, enabled)
        : rolePerms) {
        if (!actor.permissions.has(perm)) {
          await this.recordDenial(
            tenantId,
            actor,
            'staff:role_assign_denied',
            subjectId,
            `Assigned role ${targetRoleKey} exceeds actor permissions`,
          );
          throw new ForbiddenException({
            code: ERROR_CODES.ROLE_ASSIGNMENT_FORBIDDEN,
            message: 'Cannot assign a role whose permissions exceed your own',
          });
        }
      }
    }
  }

  /**
   * Retrieves all staff memberships for the given tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @returns Array of tenant membership records.
   */
  async list(
    tenantId: string,
    query: ListStaffQueryDto = {},
  ): Promise<
    OffsetPage<
      typeof schema.tenantMemberships.$inferSelect & {
        branchIds: string[];
        departmentIds: string[];
      }
    >
  > {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'displayName',
      'status',
    ]);

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [
        eq(schema.tenantMemberships.tenantId, tenantId),
      ];

      if (
        norm.status === 'ACTIVE' ||
        norm.status === 'INACTIVE' ||
        norm.status === 'SUSPENDED' ||
        norm.status === 'INVITED'
      ) {
        conditions.push(eq(schema.tenantMemberships.status, norm.status));
      } else {
        // ADM-08.6: Removed (INACTIVE) staff are left out of the default staff list.
        conditions.push(ne(schema.tenantMemberships.status, 'INACTIVE'));
      }
      if (query.roleKey) {
        conditions.push(eq(schema.tenantMemberships.roleKey, query.roleKey));
      }
      if (query.branchId) {
        conditions.push(
          sql`EXISTS (SELECT 1 FROM public.membership_branches mb WHERE mb.tenant_id = ${tenantId} AND mb.membership_id = ${schema.tenantMemberships.id} AND mb.branch_id = ${query.branchId})`,
        );
      }
      if (norm.search) {
        conditions.push(
          ilike(schema.tenantMemberships.displayName, `%${norm.search}%`),
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'displayName'
          ? schema.tenantMemberships.displayName
          : norm.sort === 'status'
            ? schema.tenantMemberships.status
            : schema.tenantMemberships.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rows = await client
            .select()
            .from(schema.tenantMemberships)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.tenantMemberships.id))
            .limit(norm.pageSize)
            .offset(norm.offset);
          return this.withScopes(client, tenantId, rows);
        },
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.tenantMemberships)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Attaches branch and department scope IDs, so clients can edit access without clearing it.
   */
  private async withScopes<T extends { id: string; authUserId?: string }>(
    client: Database,
    tenantId: string,
    rows: T[],
  ) {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const authUserIds = rows
      .map((row) => row.authUserId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const branches = await client
      .select()
      .from(schema.membershipBranches)
      .where(
        and(
          eq(schema.membershipBranches.tenantId, tenantId),
          inArray(schema.membershipBranches.membershipId, ids),
        ),
      );
    const departments = await client
      .select()
      .from(schema.membershipDepartments)
      .where(
        and(
          eq(schema.membershipDepartments.tenantId, tenantId),
          inArray(schema.membershipDepartments.membershipId, ids),
        ),
      );
    const users =
      authUserIds.length > 0
        ? await this.db
            .select({
              id: schema.user.id,
              lastSignInAt: schema.user.lastSignInAt,
            })
            .from(schema.user)
            .where(inArray(schema.user.id, authUserIds))
        : [];
    const lastSignInByUser = new Map(
      users.map((u) => [
        u.id,
        u.lastSignInAt instanceof Date
          ? u.lastSignInAt.toISOString()
          : (u.lastSignInAt ?? null),
      ]),
    );
    return rows.map((row) => ({
      ...row,
      lastSignInAt: row.authUserId
        ? (lastSignInByUser.get(row.authUserId) ?? null)
        : null,
      branchIds: branches
        .filter((b) => b.membershipId === row.id)
        .map((b) => b.branchId),
      departmentIds: departments
        .filter((d) => d.membershipId === row.id)
        .map((d) => d.departmentId),
    }));
  }

  /**
   * Updates a staff member's role and branch/department access scopes atomically.
   *
   * @param tenantId - The UUID of the tenant.
   * @param membershipId - The UUID of the membership to modify.
   * @param input - The role and branch/department scope assignments.
   * @returns The updated membership record.
   * @throws {NotFoundException} If the membership or any branch/department does not belong to the tenant.
   * @throws {ForbiddenException} If assigned permissions exceed the target role ceiling.
   * @throws {BadRequestException} If any assigned department is inactive.
   */
  async updateAccess(
    tenantId: string,
    membershipId: string,
    input: UpdateStaffAccessInput,
    actor?: ActorContext,
  ) {
    if (input.customPermissions !== undefined) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'customPermissions is not supported',
      });
    }

    return this.withTenant(tenantId, async () => {
      // 1. Locate membership in tenant scope
      const [membership] = await this.client
        .select()
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.id, membershipId),
            eq(schema.tenantMemberships.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (!membership) {
        throw new NotFoundException('Staff membership not found');
      }

      // 2. Enforce escalation guards
      await this.assertCanMutateMember(tenantId, membership, actor);

      const targetRole = (input.roleKey || membership.roleKey) as BaseRoleKey;
      if (input.roleKey && input.roleKey !== membership.roleKey) {
        if (actor && membership.id === actor.membershipId) {
          await this.recordDenial(
            tenantId,
            actor,
            'staff:self_role_change_denied',
            membership.id,
            'Actor cannot change their own roleKey',
          );
          throw new ForbiddenException('You cannot change your own role');
        }
        await this.assertCanAssignRole(
          tenantId,
          targetRole,
          membership.id,
          actor,
        );
      }

      // 3. Validate branch scopes if provided
      if (input.branchIds && input.branchIds.length > 0) {
        const foundBranches = await this.client
          .select({ id: schema.branches.id })
          .from(schema.branches)
          .where(
            and(
              eq(schema.branches.tenantId, tenantId),
              inArray(schema.branches.id, input.branchIds),
            ),
          );

        if (foundBranches.length !== input.branchIds.length) {
          throw new NotFoundException(
            'One or more branches not found in tenant',
          );
        }
      }

      // 4. Validate department scopes if provided
      if (input.departmentIds && input.departmentIds.length > 0) {
        const foundDepts = await this.client
          .select({
            id: schema.departments.id,
            name: schema.departments.name,
            status: schema.departments.status,
          })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.tenantId, tenantId),
              inArray(schema.departments.id, input.departmentIds),
            ),
          );

        if (foundDepts.length !== input.departmentIds.length) {
          throw new NotFoundException(
            'One or more departments not found in tenant',
          );
        }

        // Inactive departments cannot be selected for active operations or memberships
        const inactiveDepts = foundDepts.filter((d) => d.status !== 'ACTIVE');
        if (inactiveDepts.length > 0) {
          throw new BadRequestException(
            'Cannot assign inactive department to membership: ' +
              inactiveDepts.map((d) => d.name).join(', '),
          );
        }

        // Check role-department scoping constraints if role has explicit department mappings
        const [roleRow] = await this.client
          .select({ id: schema.tenantRoles.id, code: schema.tenantRoles.code })
          .from(schema.tenantRoles)
          .where(
            and(
              eq(schema.tenantRoles.tenantId, tenantId),
              eq(schema.tenantRoles.code, targetRole),
            ),
          )
          .limit(1);

        if (roleRow) {
          const allowedRoleDepts = await this.client
            .select({ departmentId: schema.roleDepartments.departmentId })
            .from(schema.roleDepartments)
            .where(
              and(
                eq(schema.roleDepartments.tenantId, tenantId),
                eq(schema.roleDepartments.roleId, roleRow.id),
              ),
            );

          if (allowedRoleDepts.length > 0) {
            const allowedDeptSet = new Set(
              allowedRoleDepts.map((r) => r.departmentId),
            );
            const unauthorizedDepts = input.departmentIds.filter(
              (id) => !allowedDeptSet.has(id),
            );
            if (unauthorizedDepts.length > 0) {
              throw new ForbiddenException(
                `Role ${targetRole} is not authorized for department(s): ${unauthorizedDepts.join(', ')}`,
              );
            }
          }
        }
      }

      // 5. Execute atomic database update in transaction
      return this.runTx(async (tx) => {
        if (input.branchIds) {
          await tx
            .delete(schema.membershipBranches)
            .where(
              and(
                eq(schema.membershipBranches.tenantId, tenantId),
                eq(schema.membershipBranches.membershipId, membershipId),
              ),
            );

          if (input.branchIds.length > 0) {
            await tx.insert(schema.membershipBranches).values(
              input.branchIds.map((branchId) => ({
                tenantId,
                membershipId,
                branchId,
              })),
            );
          }
        }

        if (input.departmentIds) {
          await tx
            .delete(schema.membershipDepartments)
            .where(
              and(
                eq(schema.membershipDepartments.tenantId, tenantId),
                eq(schema.membershipDepartments.membershipId, membershipId),
              ),
            );

          if (input.departmentIds.length > 0) {
            await tx.insert(schema.membershipDepartments).values(
              input.departmentIds.map((departmentId) => ({
                tenantId,
                membershipId,
                departmentId,
              })),
            );
          }
        }

        const [updated] = await tx
          .update(schema.tenantMemberships)
          .set({
            roleKey: targetRole,
            updatedAt: new Date(),
          })
          .where(eq(schema.tenantMemberships.id, membershipId))
          .returning();

        return updated;
      });
    });
  }

  /**
   * Creates or invites a new staff member into the tenant with designated role and scopes.
   *
   * @param tenantId - The UUID of the tenant.
   * @param input - The staff creation parameters including authUserId, roleKey, and scope IDs.
   * @returns Newly created tenant membership record.
   * @throws {BadRequestException} If the user is already a member or if an inactive department is assigned.
   * @throws {NotFoundException} If referenced branches or departments are not found in the tenant.
   * @throws {ForbiddenException} If the assigned departments are not authorized for the specified role.
   */
  async create(
    tenantId: string,
    input: CreateStaffInput,
    actor?: ActorContext,
  ) {
    return this.withTenant(tenantId, async () => {
      if (this.entitlementService) {
        await this.entitlementService.assertCapacity(
          tenantId,
          'staff',
          this.client,
        );
      }

      // 1. Check if user already has a membership in this tenant
      const [existing] = await this.client
        .select({ id: schema.tenantMemberships.id })
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.tenantId, tenantId),
            eq(schema.tenantMemberships.authUserId, input.authUserId),
          ),
        )
        .limit(1);

      if (existing) {
        throw new BadRequestException(
          'User already has a membership in this tenant',
        );
      }

      await this.assertCanAssignRole(
        tenantId,
        input.roleKey,
        input.authUserId,
        actor,
      );

      // 2. Validate branch scopes if provided
      if (input.branchIds && input.branchIds.length > 0) {
        const foundBranches = await this.client
          .select({ id: schema.branches.id })
          .from(schema.branches)
          .where(
            and(
              eq(schema.branches.tenantId, tenantId),
              inArray(schema.branches.id, input.branchIds),
            ),
          );

        if (foundBranches.length !== input.branchIds.length) {
          throw new NotFoundException(
            'One or more branches not found in tenant',
          );
        }
      }

      // 3. Validate department scopes if provided
      if (input.departmentIds && input.departmentIds.length > 0) {
        const foundDepts = await this.client
          .select({
            id: schema.departments.id,
            name: schema.departments.name,
            status: schema.departments.status,
          })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.tenantId, tenantId),
              inArray(schema.departments.id, input.departmentIds),
            ),
          );

        if (foundDepts.length !== input.departmentIds.length) {
          throw new NotFoundException(
            'One or more departments not found in tenant',
          );
        }

        const inactiveDepts = foundDepts.filter((d) => d.status !== 'ACTIVE');
        if (inactiveDepts.length > 0) {
          throw new BadRequestException(
            'Cannot assign inactive department to membership: ' +
              inactiveDepts.map((d) => d.name).join(', '),
          );
        }

        // Check role-department scoping constraints if role has explicit department mappings
        const [roleRow] = await this.client
          .select({ id: schema.tenantRoles.id, code: schema.tenantRoles.code })
          .from(schema.tenantRoles)
          .where(
            and(
              eq(schema.tenantRoles.tenantId, tenantId),
              eq(schema.tenantRoles.code, input.roleKey),
            ),
          )
          .limit(1);

        if (roleRow) {
          const allowedRoleDepts = await this.client
            .select({ departmentId: schema.roleDepartments.departmentId })
            .from(schema.roleDepartments)
            .where(
              and(
                eq(schema.roleDepartments.tenantId, tenantId),
                eq(schema.roleDepartments.roleId, roleRow.id),
              ),
            );

          if (allowedRoleDepts.length > 0) {
            const allowedDeptSet = new Set(
              allowedRoleDepts.map((r) => r.departmentId),
            );
            const unauthorizedDepts = input.departmentIds.filter(
              (id) => !allowedDeptSet.has(id),
            );
            if (unauthorizedDepts.length > 0) {
              throw new ForbiddenException(
                `Role ${input.roleKey} is not authorized for department(s): ${unauthorizedDepts.join(', ')}`,
              );
            }
          }
        }
      }

      // 4. Atomically insert membership and scopes
      return this.runTx(async (tx) => {
        const [membership] = await tx
          .insert(schema.tenantMemberships)
          .values({
            tenantId,
            authUserId: input.authUserId,
            displayName: input.displayName,
            roleKey: input.roleKey,
            status: input.status || 'ACTIVE',
          })
          .returning();

        if (input.branchIds && input.branchIds.length > 0) {
          await tx.insert(schema.membershipBranches).values(
            input.branchIds.map((branchId) => ({
              tenantId,
              membershipId: membership!.id,
              branchId,
            })),
          );
        }

        if (input.departmentIds && input.departmentIds.length > 0) {
          await tx.insert(schema.membershipDepartments).values(
            input.departmentIds.map((departmentId) => ({
              tenantId,
              membershipId: membership!.id,
              departmentId,
            })),
          );
        }

        return membership!;
      });
    });
  }

  /**
   * Updates a staff member's operational status (ACTIVE, SUSPENDED, INACTIVE).
   * Enforces the invariant that a tenant must retain at least one active OWNER.
   *
   * @param tenantId - The UUID of the tenant.
   * @param membershipId - The UUID of the membership to modify.
   * @param status - Target status enum value.
   * @returns Updated tenant membership record.
   * @throws {NotFoundException} If the membership is not found within the tenant.
   * @throws {BadRequestException} If deactivating or suspending the last active OWNER.
   */
  async updateStatus(
    tenantId: string,
    membershipId: string,
    status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE',
    actor?: ActorContext,
  ) {
    return this.withTenant(tenantId, async () => {
      const [membership] = await this.client
        .select()
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.id, membershipId),
            eq(schema.tenantMemberships.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (!membership) {
        throw new NotFoundException('Staff membership not found');
      }

      await this.assertCanMutateMember(tenantId, membership, actor);

      const targetRole =
        typeof this.permissionResolution.resolveRole === 'function'
          ? await this.permissionResolution.resolveRole(
              tenantId,
              membership.roleKey,
              this.tenantDb ? this.client : undefined,
            )
          : null;
      const isOwnerMember = targetRole
        ? targetRole.baseRoleKey === BASE_ROLE_KEYS.OWNER
        : membership.roleKey === BASE_ROLE_KEYS.OWNER;

      if (
        status === 'ACTIVE' &&
        membership.status !== 'ACTIVE' &&
        membership.status !== 'INVITED' &&
        this.entitlementService
      ) {
        await this.entitlementService.assertCapacity(
          tenantId,
          'staff',
          this.client,
        );
      }

      if (status !== 'ACTIVE' && isOwnerMember) {
        const activeOwners = await this.client
          .select({ id: schema.tenantMemberships.id })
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
              eq(schema.tenantMemberships.tenantId, tenantId),
              eq(schema.tenantRoles.baseRoleKey, BASE_ROLE_KEYS.OWNER),
              eq(schema.tenantMemberships.status, 'ACTIVE'),
            ),
          );

        if (activeOwners.length <= 1) {
          throw new BadRequestException(
            'Cannot deactivate the last active OWNER of the tenant',
          );
        }
      }

      const [updated] = await this.client
        .update(schema.tenantMemberships)
        .set({
          status,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.tenantMemberships.id, membershipId),
            eq(schema.tenantMemberships.tenantId, tenantId),
          ),
        )
        .returning();

      if (status !== 'ACTIVE') {
        await this.revokeSessionsIfNoOtherActiveBusiness(
          membership.authUserId,
          tenantId,
        );
      }

      return updated!;
    });
  }

  /**
   * Deletes a user's active sessions if they hold no other ACTIVE tenant membership.
   */
  private async revokeSessionsIfNoOtherActiveBusiness(
    authUserId: string,
    excludedTenantId: string,
  ): Promise<void> {
    const otherActive = await this.db
      .select({ id: schema.tenantMemberships.id })
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.authUserId, authUserId),
          ne(schema.tenantMemberships.tenantId, excludedTenantId),
          eq(schema.tenantMemberships.status, 'ACTIVE'),
        ),
      )
      .limit(1);

    if (otherActive.length === 0) {
      await this.db
        .delete(schema.session)
        .where(eq(schema.session.userId, authUserId));
    }
  }

  /**
   * Requests a Better Auth password-reset email for a staff member in the caller's tenant
   * without returning the reset link or token.
   */
  async sendPasswordLink(
    tenantId: string,
    membershipId: string,
    actor?: ActorContext,
  ): Promise<{ sent: true }> {
    return this.withTenant(tenantId, async () => {
      const [membership] = await this.client
        .select()
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.id, membershipId),
            eq(schema.tenantMemberships.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (!membership) {
        throw new NotFoundException('Staff membership not found');
      }

      await this.assertCanMutateMember(tenantId, membership, actor);

      const [userRow] = await this.db
        .select({ email: schema.user.email })
        .from(schema.user)
        .where(eq(schema.user.id, membership.authUserId))
        .limit(1);

      if (!userRow?.email) {
        throw new NotFoundException('Staff account email not found');
      }

      if (this.authService?.auth?.api?.requestPasswordReset) {
        await this.authService.auth.api.requestPasswordReset({
          body: { email: userRow.email },
        });
      }

      return { sent: true };
    });
  }

  /**
   * Removes a staff member from the tenant by setting status to `INACTIVE`, keeping
   * the row so historical records retain their name. Drops branch/department links
   * and ends their sessions if they have no other active business.
   *
   * @param tenantId - The UUID of the tenant.
   * @param membershipId - The UUID of the membership to remove.
   * @returns Updated (INACTIVE) membership record.
   * @throws {NotFoundException} If the membership is not found within the tenant.
   * @throws {BadRequestException} If attempting to remove the last active OWNER.
   */
  async remove(tenantId: string, membershipId: string, actor?: ActorContext) {
    return this.withTenant(tenantId, async () => {
      const [membership] = await this.client
        .select()
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.id, membershipId),
            eq(schema.tenantMemberships.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (!membership) {
        throw new NotFoundException('Staff membership not found');
      }

      await this.assertCanMutateMember(tenantId, membership, actor);

      const targetRole =
        typeof this.permissionResolution.resolveRole === 'function'
          ? await this.permissionResolution.resolveRole(
              tenantId,
              membership.roleKey,
              this.tenantDb ? this.client : undefined,
            )
          : null;
      const isOwnerMember = targetRole
        ? targetRole.baseRoleKey === BASE_ROLE_KEYS.OWNER
        : membership.roleKey === BASE_ROLE_KEYS.OWNER;

      if (isOwnerMember) {
        const activeOwners = await this.client
          .select({ id: schema.tenantMemberships.id })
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
              eq(schema.tenantMemberships.tenantId, tenantId),
              eq(schema.tenantRoles.baseRoleKey, BASE_ROLE_KEYS.OWNER),
              eq(schema.tenantMemberships.status, 'ACTIVE'),
            ),
          );

        if (activeOwners.length <= 1) {
          throw new BadRequestException(
            'Cannot remove the last active OWNER of the tenant',
          );
        }
      }

      const updated = await this.runTx(async (tx) => {
        await tx
          .delete(schema.membershipBranches)
          .where(
            and(
              eq(schema.membershipBranches.tenantId, tenantId),
              eq(schema.membershipBranches.membershipId, membershipId),
            ),
          );

        await tx
          .delete(schema.membershipDepartments)
          .where(
            and(
              eq(schema.membershipDepartments.tenantId, tenantId),
              eq(schema.membershipDepartments.membershipId, membershipId),
            ),
          );

        const [row] = await tx
          .update(schema.tenantMemberships)
          .set({ status: 'INACTIVE', updatedAt: new Date() })
          .where(
            and(
              eq(schema.tenantMemberships.id, membershipId),
              eq(schema.tenantMemberships.tenantId, tenantId),
            ),
          )
          .returning();

        return row!;
      });

      await this.revokeSessionsIfNoOtherActiveBusiness(
        membership.authUserId,
        tenantId,
      );

      return updated;
    });
  }
}
