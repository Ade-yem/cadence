import type { ListRolesQueryDto } from './dto/list-roles-query.dto.js';
import {
  Injectable,
  Inject,
  Optional,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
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
  or,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import {
  VALID_PERMISSIONS,
  ROLE_CEILINGS,
  DEFAULT_ROLE_PERMISSIONS,
  type PermissionKey,
} from './permissions.js';
import {
  BASE_ROLE_KEYS,
  type CreateRoleDto,
  type OffsetPage,
  type RoleDto,
  type UpdateRoleDto,
} from '@repo/shared';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import type { ActorContext } from '../auth/actor-context.js';

export interface CloneRoleInput {
  sourceRoleKey: string;
  newRoleKey: string;
  newRoleName?: string;
  permissions?: PermissionKey[];
}

/**
 * Service managing dynamic role catalogues, custom roles,
 * department mappings, permission assignments, and system safeguards per tenant.
 */
@Injectable()
export class AccessControlService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly auditService: AuditService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  private withTenant<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, () => fn());
    }
    return fn();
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

  /**
   * Lists the dynamic roles and their currently assigned permissions & department scopes for a tenant.
   *
   * @param tenantId - The UUID of the tenant.
   * @returns An array of role definitions with metadata, permissions, and department mappings.
   */
  async listRoles(
    tenantId: string,
    query: ListRolesQueryDto = {},
  ): Promise<OffsetPage<RoleDto>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'name',
      'code',
      'status',
    ]);

    return this.withTenant(tenantId, async () => {
      const conditions: SQL[] = [eq(schema.tenantRoles.tenantId, tenantId)];

      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.tenantRoles.status, norm.status));
      }
      if (query.type) {
        conditions.push(
          eq(schema.tenantRoles.isSystem, query.type === 'system'),
        );
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          or(
            ilike(schema.tenantRoles.name, pattern),
            ilike(schema.tenantRoles.code, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'name'
          ? schema.tenantRoles.name
          : norm.sort === 'code'
            ? schema.tenantRoles.code
            : norm.sort === 'status'
              ? schema.tenantRoles.status
              : schema.tenantRoles.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rolesFromDb = await this.client
            .select()
            .from(schema.tenantRoles)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.tenantRoles.id))
            .limit(norm.pageSize)
            .offset(norm.offset);

          if (!rolesFromDb || rolesFromDb.length === 0) {
            return [];
          }

          const roleCodes = rolesFromDb.map((r) => r.code);
          const roleIds = rolesFromDb.map((r) => r.id);

          const perms = await this.client
            .select({
              roleKey: schema.rolePermissions.roleKey,
              permissionKey: schema.rolePermissions.permissionKey,
            })
            .from(schema.rolePermissions)
            .where(
              and(
                eq(schema.rolePermissions.tenantId, tenantId),
                inArray(schema.rolePermissions.roleKey, roleCodes),
              ),
            );

          const depts = await this.client
            .select({
              roleId: schema.roleDepartments.roleId,
              departmentId: schema.roleDepartments.departmentId,
            })
            .from(schema.roleDepartments)
            .where(
              and(
                eq(schema.roleDepartments.tenantId, tenantId),
                inArray(schema.roleDepartments.roleId, roleIds),
              ),
            );

          const permsByRole: Record<string, string[]> = {};
          for (const p of perms) {
            if (!permsByRole[p.roleKey]) permsByRole[p.roleKey] = [];
            permsByRole[p.roleKey]!.push(p.permissionKey);
          }

          const deptsByRole: Record<string, string[]> = {};
          for (const d of depts) {
            if (!deptsByRole[d.roleId]) deptsByRole[d.roleId] = [];
            deptsByRole[d.roleId]!.push(d.departmentId);
          }

          return rolesFromDb.map((role) => ({
            id: role.id,
            tenantId: role.tenantId,
            code: role.code,
            baseRoleKey: role.baseRoleKey,
            name: role.name,
            description: role.description,
            isSystem: role.isSystem,
            permissionsCustomized: role.permissionsCustomized,
            status: role.status,
            permissions: permsByRole[role.code] || [],
            departmentIds: deptsByRole[role.id] || [],
            createdAt: role.createdAt,
            updatedAt: role.updatedAt,
          }));
        },
        async () => {
          const [row] = await this.client
            .select({ value: count() })
            .from(schema.tenantRoles)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Validates that all requested permissions are known, within the base role ceiling,
   * and within the calling actor's own effective permissions.
   */
  private assertPermissionsAllowed(
    permissions: string[],
    baseRoleKey: string,
    actor?: ActorContext,
  ): void {
    const invalidPerms = permissions.filter(
      (p) => !VALID_PERMISSIONS.has(p as PermissionKey),
    );
    if (invalidPerms.length > 0) {
      throw new BadRequestException(
        `Unknown permission key: ${invalidPerms.join(', ')}`,
      );
    }

    const ceiling = ROLE_CEILINGS[baseRoleKey];
    if (!ceiling) {
      throw new BadRequestException(`Invalid base role key: ${baseRoleKey}`);
    }

    const ceilingViolations = permissions.filter(
      (p) => !ceiling.has(p as PermissionKey),
    );
    if (ceilingViolations.length > 0) {
      throw new ForbiddenException(
        `Permissions exceed ceiling for base role ${baseRoleKey}: ${ceilingViolations.join(', ')}`,
      );
    }

    if (actor && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      const actorViolations = permissions.filter(
        (p) => !actor.permissions.has(p as PermissionKey),
      );
      if (actorViolations.length > 0) {
        throw new ForbiddenException(
          `Permissions exceed actor permissions: ${actorViolations.join(', ')}`,
        );
      }
    }
  }

  /**
   * Creates a new custom role for a tenant with metadata, permissions, and optional department scoping.
   *
   * @param tenantId - The UUID of the tenant.
   * @param input - The role creation parameters.
   * @param actorAuthUserId - Optional actor user ID for audit logging.
   * @param actorMembershipId - Optional membership ID for audit logging.
   * @param actor - Optional authenticated actor context for escalation checks.
   * @returns The created role record.
   * @throws {BadRequestException} If baseRoleKey is missing/invalid or any permission is unknown.
   * @throws {ForbiddenException} If baseRoleKey is OWNER or permissions exceed ceiling/actor.permissions.
   * @throws {ConflictException} If the role code already exists in the tenant.
   */
  async createRole(
    tenantId: string,
    input: CreateRoleDto,
    actorAuthUserId?: string,
    actorMembershipId?: string,
    actor?: ActorContext,
  ) {
    if (!input.baseRoleKey || !ROLE_CEILINGS[input.baseRoleKey]) {
      throw new BadRequestException(
        `Valid baseRoleKey is required: ${input.baseRoleKey ?? ''}`,
      );
    }

    if (input.baseRoleKey === 'OWNER') {
      throw new ForbiddenException(
        'Custom roles cannot use OWNER as their baseRoleKey',
      );
    }

    // 1. Validate permissions against allowlist, baseRoleKey ceiling, and actor.permissions
    this.assertPermissionsAllowed(input.permissions, input.baseRoleKey, actor);

    return this.withTenant(tenantId, async () => {
      // 2. Validate unique code within tenant
      const existing = await this.client
        .select({ id: schema.tenantRoles.id })
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.code, input.code),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException(`Role code already exists: ${input.code}`);
      }

      // 3. Atomically persist role, permissions, and department mappings
      let createdRole!: typeof schema.tenantRoles.$inferSelect;
      await this.runTx(async (tx) => {
        const [role] = await tx
          .insert(schema.tenantRoles)
          .values({
            tenantId,
            code: input.code,
            baseRoleKey: input.baseRoleKey,
            name: input.name,
            description: input.description || null,
            isSystem: false,
            permissionsCustomized: true,
            status: 'ACTIVE',
          })
          .returning();

        createdRole = role!;

        if (input.permissions.length > 0) {
          await tx.insert(schema.rolePermissions).values(
            input.permissions.map((p) => ({
              tenantId,
              roleKey: input.code,
              permissionKey: p,
            })),
          );
        }

        if (input.departmentIds && input.departmentIds.length > 0) {
          await tx.insert(schema.roleDepartments).values(
            input.departmentIds.map((deptId) => ({
              tenantId,
              roleId: role.id,
              departmentId: deptId,
              isPrimary: false,
            })),
          );
        }
      });

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actorAuthUserId || 'system',
        actorMembershipId:
          actorMembershipId || '00000000-0000-0000-0000-000000000000',
        action: 'role:create',
        subjectType: 'role',
        subjectId: createdRole.id,
        requestId: 'internal',
        summary: { code: input.code, name: input.name },
      });

      return {
        ...createdRole,
        permissions: input.permissions,
        departmentIds: input.departmentIds || [],
      };
    });
  }

  /**
   * Updates an existing role's title, description, permissions, department mappings, or status.
   *
   * @param tenantId - The UUID of the tenant.
   * @param roleId - The UUID of the role to update.
   * @param input - The update fields.
   * @param actorAuthUserId - Optional actor user ID for audit logging.
   * @param actorMembershipId - Optional membership ID for audit logging.
   * @returns The updated role.
   * @throws {NotFoundException} If the role is not found in the tenant.
   * @throws {ForbiddenException} If attempting to deactivate or strip permissions from the system OWNER role.
   */
  async updateRole(
    tenantId: string,
    roleId: string,
    input: UpdateRoleDto & { resetToDefaults?: boolean },
    actorAuthUserId?: string,
    actorMembershipId?: string,
    actor?: ActorContext,
  ) {
    return this.withTenant(tenantId, async () => {
      const [role] = await this.client
        .select()
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.id, roleId),
          ),
        )
        .limit(1);

      if (!role) {
        throw new NotFoundException('Role not found');
      }

      if (
        (role.code === BASE_ROLE_KEYS.OWNER ||
          role.baseRoleKey === BASE_ROLE_KEYS.OWNER) &&
        (input.status === 'INACTIVE' ||
          input.permissions !== undefined ||
          input.resetToDefaults)
      ) {
        throw new ForbiddenException(
          'System OWNER role cannot be modified or deactivated',
        );
      }

      const baseRoleKey = role.baseRoleKey ?? role.code;
      let nextPermissions: string[] | undefined;
      let nextPermissionsCustomized: boolean | undefined;

      if (input.resetToDefaults) {
        nextPermissions = DEFAULT_ROLE_PERMISSIONS[baseRoleKey] ?? [];
        this.assertPermissionsAllowed(nextPermissions, baseRoleKey, actor);
        nextPermissionsCustomized = false;
      } else if (input.permissions !== undefined) {
        this.assertPermissionsAllowed(input.permissions, baseRoleKey, actor);
        nextPermissions = input.permissions;
        nextPermissionsCustomized = true;
      } else if (input.status === 'ACTIVE' && role.status !== 'ACTIVE') {
        // Reactivating an INACTIVE role: verify actor holds all permissions that will become active
        let effectivePerms: string[];
        if (role.permissionsCustomized) {
          const existingPerms = await this.client
            .select({ permissionKey: schema.rolePermissions.permissionKey })
            .from(schema.rolePermissions)
            .where(
              and(
                eq(schema.rolePermissions.tenantId, tenantId),
                eq(schema.rolePermissions.roleKey, role.code),
              ),
            );
          effectivePerms = existingPerms.map((p) => p.permissionKey);
        } else {
          effectivePerms = DEFAULT_ROLE_PERMISSIONS[baseRoleKey] ?? [];
        }
        this.assertPermissionsAllowed(effectivePerms, baseRoleKey, actor);
      }

      await this.runTx(async (tx) => {
        await tx
          .update(schema.tenantRoles)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined
              ? { description: input.description }
              : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(nextPermissionsCustomized !== undefined
              ? { permissionsCustomized: nextPermissionsCustomized }
              : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.tenantRoles.tenantId, tenantId),
              eq(schema.tenantRoles.id, roleId),
            ),
          );

        if (nextPermissions !== undefined) {
          await tx
            .delete(schema.rolePermissions)
            .where(
              and(
                eq(schema.rolePermissions.tenantId, tenantId),
                eq(schema.rolePermissions.roleKey, role.code),
              ),
            );

          if (nextPermissions.length > 0) {
            await tx.insert(schema.rolePermissions).values(
              nextPermissions.map((p) => ({
                tenantId,
                roleKey: role.code,
                permissionKey: p,
              })),
            );
          }
        }

        if (input.departmentIds !== undefined) {
          await tx
            .delete(schema.roleDepartments)
            .where(
              and(
                eq(schema.roleDepartments.tenantId, tenantId),
                eq(schema.roleDepartments.roleId, roleId),
              ),
            );

          if (input.departmentIds.length > 0) {
            await tx.insert(schema.roleDepartments).values(
              input.departmentIds.map((deptId) => ({
                tenantId,
                roleId,
                departmentId: deptId,
                isPrimary: false,
              })),
            );
          }
        }
      });

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actorAuthUserId || 'system',
        actorMembershipId:
          actorMembershipId || '00000000-0000-0000-0000-000000000000',
        action: 'role:update',
        subjectType: 'role',
        subjectId: roleId,
        requestId: 'internal',
        summary: { roleCode: role.code },
      });

      return {
        ...role,
        name: input.name ?? role.name,
        description: input.description ?? role.description,
        status: input.status ?? role.status,
      };
    });
  }

  /**
   * Deactivates a non-system role.
   *
   * @param tenantId - The UUID of the tenant.
   * @param roleId - The UUID of the role to deactivate.
   * @param actorAuthUserId - Optional actor user ID for audit logging.
   * @param actorMembershipId - Optional membership ID for audit logging.
   * @throws {NotFoundException} If the role is not found.
   * @throws {ForbiddenException} If attempting to delete the system OWNER role.
   */
  async deleteRole(
    tenantId: string,
    roleId: string,
    actorAuthUserId?: string,
    actorMembershipId?: string,
  ) {
    return this.withTenant(tenantId, async () => {
      const [role] = await this.client
        .select()
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.id, roleId),
          ),
        )
        .limit(1);

      if (!role) {
        throw new NotFoundException('Role not found');
      }

      if (role.isSystem) {
        throw new ForbiddenException(
          'System OWNER role cannot be deleted or deactivated',
        );
      }

      await this.client
        .update(schema.tenantRoles)
        .set({
          status: 'INACTIVE',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.id, roleId),
          ),
        );

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actorAuthUserId || 'system',
        actorMembershipId:
          actorMembershipId || '00000000-0000-0000-0000-000000000000',
        action: 'role:deactivate',
        subjectType: 'role',
        subjectId: roleId,
        requestId: 'internal',
        summary: { roleCode: role.code },
      });

      return { success: true };
    });
  }

  /**
   * Assigns explicit department scopes to a role.
   *
   * @param tenantId - The UUID of the tenant.
   * @param roleId - The UUID of the role.
   * @param departmentIds - Array of department IDs to link.
   * @returns Array of assigned department IDs.
   */
  async assignRoleDepartments(
    tenantId: string,
    roleId: string,
    departmentIds: string[],
  ): Promise<string[]> {
    return this.withTenant(tenantId, async () => {
      await this.runTx(async (tx) => {
        await tx
          .delete(schema.roleDepartments)
          .where(
            and(
              eq(schema.roleDepartments.tenantId, tenantId),
              eq(schema.roleDepartments.roleId, roleId),
            ),
          );

        if (departmentIds.length > 0) {
          await tx.insert(schema.roleDepartments).values(
            departmentIds.map((deptId) => ({
              tenantId,
              roleId,
              departmentId: deptId,
              isPrimary: false,
            })),
          );
        }
      });

      return departmentIds;
    });
  }

  /**
   * Updates permissions assigned to a role for a tenant.
   */
  async updateRolePermissions(
    tenantId: string,
    roleKey: string,
    permissions: PermissionKey[],
    actorAuthUserId?: string,
    actorMembershipId?: string,
    actor?: ActorContext,
  ) {
    return this.withTenant(tenantId, async () => {
      const [roleRow] = await this.client
        .select({
          id: schema.tenantRoles.id,
          code: schema.tenantRoles.code,
          baseRoleKey: schema.tenantRoles.baseRoleKey,
          isSystem: schema.tenantRoles.isSystem,
        })
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.code, roleKey),
          ),
        )
        .limit(1);

      if (!roleRow) {
        throw new NotFoundException(`Role not found: ${roleKey}`);
      }

      if (
        roleRow.code === BASE_ROLE_KEYS.OWNER ||
        roleRow.baseRoleKey === BASE_ROLE_KEYS.OWNER
      ) {
        throw new ForbiddenException(
          'System OWNER role permissions cannot be modified or reduced',
        );
      }

      const baseRoleKey = roleRow.baseRoleKey;
      if (!ROLE_CEILINGS[baseRoleKey]) {
        throw new NotFoundException(`Role not found: ${roleKey}`);
      }

      this.assertPermissionsAllowed(permissions, baseRoleKey, actor);

      await this.runTx(async (tx) => {
        await tx
          .update(schema.tenantRoles)
          .set({ permissionsCustomized: true, updatedAt: new Date() })
          .where(
            and(
              eq(schema.tenantRoles.tenantId, tenantId),
              eq(schema.tenantRoles.id, roleRow.id),
            ),
          );

        await tx
          .delete(schema.rolePermissions)
          .where(
            and(
              eq(schema.rolePermissions.tenantId, tenantId),
              eq(schema.rolePermissions.roleKey, roleKey),
            ),
          );

        if (permissions.length > 0) {
          await tx.insert(schema.rolePermissions).values(
            permissions.map((permissionKey) => ({
              tenantId,
              roleKey,
              permissionKey,
            })),
          );
        }
      });

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actorAuthUserId || 'system',
        actorMembershipId:
          actorMembershipId || '00000000-0000-0000-0000-000000000000',
        action: 'role:permissions:update',
        subjectType: 'role',
        subjectId: roleKey,
        requestId: 'internal',
        summary: { roleKey, permissionCount: permissions.length },
      });

      return { roleKey, permissions };
    });
  }

  /**
   * Clones an existing role into a new custom role within the source role's ceiling.
   */
  async cloneRole(
    tenantId: string,
    input: CloneRoleInput,
    actorAuthUserId?: string,
    actorMembershipId?: string,
    actor?: ActorContext,
  ) {
    return this.withTenant(tenantId, async () => {
      const [sourceRole] = await this.client
        .select({
          code: schema.tenantRoles.code,
          baseRoleKey: schema.tenantRoles.baseRoleKey,
          status: schema.tenantRoles.status,
          permissionsCustomized: schema.tenantRoles.permissionsCustomized,
        })
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.code, input.sourceRoleKey),
          ),
        )
        .limit(1);

      if (sourceRole && sourceRole.status !== 'ACTIVE') {
        throw new ForbiddenException('Cannot clone an inactive role');
      }

      const baseRoleKey = sourceRole?.baseRoleKey ?? input.sourceRoleKey;
      if (!ROLE_CEILINGS[baseRoleKey]) {
        throw new NotFoundException(
          `Source role not found: ${input.sourceRoleKey}`,
        );
      }

      if (input.sourceRoleKey === 'OWNER' || baseRoleKey === 'OWNER') {
        throw new ForbiddenException(
          'Cannot clone OWNER or an OWNER-derived role',
        );
      }

      let targetPermissions: PermissionKey[];
      if (input.permissions !== undefined) {
        targetPermissions = input.permissions;
      } else if (sourceRole?.permissionsCustomized) {
        const sourcePerms = await this.client
          .select({ permissionKey: schema.rolePermissions.permissionKey })
          .from(schema.rolePermissions)
          .where(
            and(
              eq(schema.rolePermissions.tenantId, tenantId),
              eq(schema.rolePermissions.roleKey, sourceRole.code),
            ),
          );
        targetPermissions = sourcePerms.map(
          (p) => p.permissionKey as PermissionKey,
        );
      } else {
        targetPermissions = DEFAULT_ROLE_PERMISSIONS[baseRoleKey] || [];
      }

      this.assertPermissionsAllowed(targetPermissions, baseRoleKey, actor);

      const existing = await this.client
        .select({ id: schema.tenantRoles.id })
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, tenantId),
            eq(schema.tenantRoles.code, input.newRoleKey),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException(
          `Role key already exists: ${input.newRoleKey}`,
        );
      }

      const resolvedName =
        input.newRoleName?.trim() ||
        input.newRoleKey
          .toLowerCase()
          .split(/[_\s-]+/)
          .filter(Boolean)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');

      await this.runTx(async (tx) => {
        await tx.insert(schema.tenantRoles).values({
          tenantId,
          code: input.newRoleKey,
          baseRoleKey,
          name: resolvedName,
          description: null,
          isSystem: false,
          permissionsCustomized: true,
          status: 'ACTIVE',
        });

        if (targetPermissions.length > 0) {
          await tx.insert(schema.rolePermissions).values(
            targetPermissions.map((permissionKey) => ({
              tenantId,
              roleKey: input.newRoleKey,
              permissionKey,
            })),
          );
        }
      });

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actorAuthUserId || 'system',
        actorMembershipId:
          actorMembershipId || '00000000-0000-0000-0000-000000000000',
        action: 'role:clone',
        subjectType: 'role',
        subjectId: input.newRoleKey,
        requestId: 'internal',
        summary: {
          sourceRoleKey: input.sourceRoleKey,
          newRoleKey: input.newRoleKey,
          newRoleName: input.newRoleName,
        },
      });

      return {
        roleKey: input.newRoleKey,
        baseRoleKey,
        permissions: targetPermissions,
      };
    });
  }
}
