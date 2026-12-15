import { Inject, Injectable, Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { BaseRoleKey } from '@repo/shared';
import { and, eq } from 'drizzle-orm';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_CEILINGS,
  VALID_PERMISSIONS,
  type PermissionKey,
} from './permissions.js';

export interface ResolvedRole {
  code: string;
  baseRoleKey: BaseRoleKey;
  name: string;
  isSystem: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  grants: ReadonlySet<PermissionKey>;
}

/**
 * Single source of truth for resolving effective permissions for a `(tenantId, roleKey)` pair.
 * Used by both `TenantScopeGuard` and `MeController` to guarantee permission parity.
 */
@Injectable()
export class PermissionResolutionService {
  private readonly logger = new Logger(PermissionResolutionService.name);

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
  ) {}

  /**
   * Resolves role metadata and ceiling-bounded grants for a `(tenantId, roleKey)` pair.
   * Logs `ROLE_NOT_FOUND` and returns `null` when the role does not exist.
   * Returns an empty grant set if the role is not `ACTIVE`.
   *
   * @param tenantId - Tenant UUID.
   * @param roleKey - Role code (`tenant_roles.code`).
   * @param dbClient - Optional Drizzle database or transaction client.
   * @returns Resolved role record with grants, or `null` if not found.
   */
  async resolveRole(
    tenantId: string,
    roleKey: string,
    dbClient?: Database,
    membershipId?: string,
  ): Promise<ResolvedRole | null> {
    const client = dbClient ?? this.db;
    const rows = await client
      .select({
        code: schema.tenantRoles.code,
        name: schema.tenantRoles.name,
        isSystem: schema.tenantRoles.isSystem,
        roleStatus: schema.tenantRoles.status,
        baseRoleKey: schema.tenantRoles.baseRoleKey,
        permissionsCustomized: schema.tenantRoles.permissionsCustomized,
        permissionKey: schema.rolePermissions.permissionKey,
      })
      .from(schema.tenantRoles)
      .leftJoin(
        schema.rolePermissions,
        and(
          eq(schema.rolePermissions.tenantId, schema.tenantRoles.tenantId),
          eq(schema.rolePermissions.roleKey, schema.tenantRoles.code),
        ),
      )
      .where(
        and(
          eq(schema.tenantRoles.tenantId, tenantId),
          eq(schema.tenantRoles.code, roleKey),
        ),
      );

    if (rows.length === 0) {
      this.logger.warn(
        `ROLE_NOT_FOUND: tenantId=${tenantId} roleKey=${roleKey}${membershipId ? ` membershipId=${membershipId}` : ''}`,
      );
      return null;
    }

    const first = rows[0]!;
    if (first.roleStatus !== 'ACTIVE') {
      return {
        code: first.code,
        baseRoleKey: first.baseRoleKey as BaseRoleKey,
        name: first.name,
        isSystem: first.isSystem,
        status: first.roleStatus,
        grants: new Set(),
      };
    }

    const ceiling =
      ROLE_CEILINGS[first.baseRoleKey] ?? new Set<PermissionKey>();
    const rawPermissions: string[] = first.permissionsCustomized
      ? rows
          .map((r) => r.permissionKey)
          .filter((p): p is string => typeof p === 'string')
      : (DEFAULT_ROLE_PERMISSIONS[first.baseRoleKey] ?? []);

    const grants = new Set<PermissionKey>();
    for (const perm of rawPermissions) {
      if (
        VALID_PERMISSIONS.has(perm as PermissionKey) &&
        ceiling.has(perm as PermissionKey)
      ) {
        grants.add(perm as PermissionKey);
      }
    }

    return {
      code: first.code,
      baseRoleKey: first.baseRoleKey as BaseRoleKey,
      name: first.name,
      isSystem: first.isSystem,
      status: first.roleStatus,
      grants,
    };
  }

  /**
   * Resolves effective permissions for a role within a tenant using a single LEFT JOIN.
   * Returns an empty set if the role is missing or not `ACTIVE`, honors `permissionsCustomized`
   * (including deliberately empty `[]`), and intersects with `VALID_PERMISSIONS ∩ ROLE_CEILINGS[baseRoleKey]`.
   *
   * @param tenantId - Tenant UUID.
   * @param roleKey - Role code (`tenant_roles.code`).
   * @param dbClient - Optional Drizzle database or transaction client.
   * @returns ReadonlySet of effective permission keys.
   */
  async resolveRolePermissions(
    tenantId: string,
    roleKey: string,
    dbClient?: Database,
  ): Promise<ReadonlySet<PermissionKey>> {
    const resolved = await this.resolveRole(tenantId, roleKey, dbClient);
    return resolved?.grants ?? new Set();
  }
}
