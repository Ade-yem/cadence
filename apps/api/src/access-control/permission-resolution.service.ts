import { Inject, Injectable } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { and, eq } from 'drizzle-orm';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_CEILINGS,
  VALID_PERMISSIONS,
  type PermissionKey,
} from './permissions.js';

/**
 * Single source of truth for resolving effective permissions for a `(tenantId, roleKey)` pair.
 * Used by both `TenantScopeGuard` and `MeController` to guarantee permission parity.
 */
@Injectable()
export class PermissionResolutionService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
  ) {}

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
    const client = dbClient ?? this.db;
    const rows = await client
      .select({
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
      return new Set();
    }

    const first = rows[0]!;
    if (first.roleStatus !== 'ACTIVE') {
      return new Set();
    }

    const ceiling = ROLE_CEILINGS[first.baseRoleKey] ?? new Set<PermissionKey>();
    const rawPermissions: string[] = first.permissionsCustomized
      ? rows
          .map((r) => r.permissionKey)
          .filter((p): p is string => typeof p === 'string')
      : DEFAULT_ROLE_PERMISSIONS[first.baseRoleKey] ?? [];

    const effective = new Set<PermissionKey>();
    for (const perm of rawPermissions) {
      if (
        VALID_PERMISSIONS.has(perm as PermissionKey) &&
        ceiling.has(perm as PermissionKey)
      ) {
        effective.add(perm as PermissionKey);
      }
    }

    return effective;
  }
}
