import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { Client } from 'pg';
import {
  ROLE_CEILINGS,
  type PermissionKey,
} from '../../access-control/permissions.js';

const BUILT_IN_ROLES = new Set([
  'OWNER',
  'MANAGER',
  'RECEPTIONIST',
  'PRODUCTION_SUPERVISOR',
  'DISPATCH_OFFICER',
]);

const CANDIDATE_CEILINGS = [
  'DISPATCH_OFFICER',
  'PRODUCTION_SUPERVISOR',
  'RECEPTIONIST',
  'MANAGER',
] as const;

export interface BackfillResult {
  rolesUpdated: number;
  orphansInserted: number;
  permissionsStripped: number;
}

/**
 * Converts a snake_case or UPPER_SNAKE_CASE role key into a readable Title Case name.
 *
 * @param roleKey - Raw role code/key string.
 * @returns Title-cased display name.
 */
function titleCase(roleKey: string): string {
  return roleKey
    .toLowerCase()
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Infers the narrowest built-in base role ceiling that covers a permission list.
 *
 * @param permissions - Assigned permission keys for the role.
 * @returns Chosen base role key and any permissions that exceed its ceiling.
 */
function inferBaseRoleKey(permissions: string[]): {
  baseRoleKey: string;
  removedPermissions: string[];
} {
  if (permissions.length === 0) {
    return { baseRoleKey: 'RECEPTIONIST', removedPermissions: [] };
  }

  for (const candidate of CANDIDATE_CEILINGS) {
    const ceiling = ROLE_CEILINGS[candidate]!;
    if (permissions.every((perm) => ceiling.has(perm as PermissionKey))) {
      return { baseRoleKey: candidate, removedPermissions: [] };
    }
  }

  const managerCeiling = ROLE_CEILINGS.MANAGER!;
  const removedPermissions = permissions.filter(
    (perm) => !managerCeiling.has(perm as PermissionKey),
  );
  return { baseRoleKey: 'MANAGER', removedPermissions };
}

/**
 * Strips permissions exceeding a chosen ceiling after recording a reversible audit event.
 *
 * @param client - Connected pg Client inside an active transaction.
 * @param tenantId - Tenant UUID.
 * @param roleKey - Role code/key being backfilled.
 * @param removedPermissions - Permission keys to strip.
 * @returns Count of stripped permissions.
 */
async function stripExceedingPermissions(
  client: Client,
  tenantId: string,
  roleKey: string,
  removedPermissions: string[],
): Promise<number> {
  if (removedPermissions.length === 0) {
    return 0;
  }

  console.warn(
    `[backfill-role-ceilings] Stripping ${removedPermissions.length} out-of-ceiling permissions from role ${roleKey} in tenant ${tenantId}: ${removedPermissions.join(', ')}`,
  );

  await client.query(
    `INSERT INTO public.audit_events (
      tenant_id,
      actor_auth_user_id,
      actor_membership_id,
      action,
      subject_type,
      subject_id,
      request_id,
      summary
    ) VALUES ($1, 'system', '00000000-0000-0000-0000-000000000000', 'role:backfill_strip', 'role', $2, 'backfill', $3::jsonb)`,
    [
      tenantId,
      roleKey,
      JSON.stringify({
        roleKey,
        removedPermissions,
      }),
    ],
  );

  await client.query(
    `DELETE FROM public.role_permissions
     WHERE tenant_id = $1 AND role_key = $2 AND permission_key = ANY($3::varchar[])`,
    [tenantId, roleKey, removedPermissions],
  );

  return removedPermissions.length;
}

/**
 * Idempotently backfills `base_role_key` on `tenant_roles` and materializes orphaned
 * `role_permissions` rows into `tenant_roles` before `NOT NULL` is enforced.
 *
 * @param connectionString - PostgreSQL connection URL (defaults to `DATABASE_MIGRATION_URL` or `DATABASE_URL`).
 * @returns Counts of updated roles, inserted orphan roles, and stripped permissions.
 */
export async function backfillRoleCeilings(
  connectionString?: string,
): Promise<BackfillResult> {
  const url =
    connectionString ||
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      'DATABASE_MIGRATION_URL or DATABASE_URL is required to run backfillRoleCeilings',
    );
  }

  const client = new Client({ connectionString: url });
  await client.connect();

  let rolesUpdated = 0;
  let orphansInserted = 0;
  let permissionsStripped = 0;

  try {
    const tenantsRes = await client.query<{ tenant_id: string }>(
      `SELECT DISTINCT tenant_id FROM public.tenant_roles WHERE base_role_key IS NULL
       UNION
       SELECT DISTINCT rp.tenant_id
       FROM public.role_permissions rp
       LEFT JOIN public.tenant_roles tr
         ON tr.tenant_id = rp.tenant_id AND tr.code = rp.role_key
       WHERE tr.id IS NULL`,
    );

    for (const { tenant_id: tenantId } of tenantsRes.rows) {
      await client.query('BEGIN');
      try {
        // 1. Materialize orphaned role_permissions rows
        const orphansRes = await client.query<{ role_key: string }>(
          `SELECT DISTINCT rp.role_key
           FROM public.role_permissions rp
           LEFT JOIN public.tenant_roles tr
             ON tr.tenant_id = rp.tenant_id AND tr.code = rp.role_key
           WHERE rp.tenant_id = $1 AND tr.id IS NULL`,
          [tenantId],
        );

        for (const { role_key: roleKey } of orphansRes.rows) {
          const permsRes = await client.query<{ permission_key: string }>(
            `SELECT permission_key FROM public.role_permissions
             WHERE tenant_id = $1 AND role_key = $2`,
            [tenantId, roleKey],
          );
          const perms = permsRes.rows.map((r) => r.permission_key);

          const isBuiltIn = BUILT_IN_ROLES.has(roleKey);
          let baseRoleKey: string;
          if (isBuiltIn) {
            baseRoleKey = roleKey;
            const ceiling = ROLE_CEILINGS[baseRoleKey]!;
            const exceeding = perms.filter(
              (p) => !ceiling.has(p as PermissionKey),
            );
            permissionsStripped += await stripExceedingPermissions(
              client,
              tenantId,
              roleKey,
              exceeding,
            );
          } else {
            const inferred = inferBaseRoleKey(perms);
            baseRoleKey = inferred.baseRoleKey;
            permissionsStripped += await stripExceedingPermissions(
              client,
              tenantId,
              roleKey,
              inferred.removedPermissions,
            );
          }

          await client.query(
            `INSERT INTO public.tenant_roles (
              tenant_id, code, base_role_key, name, is_system, permissions_customized, status
            ) VALUES ($1, $2, $3, $4, $5, true, 'ACTIVE')`,
            [tenantId, roleKey, baseRoleKey, titleCase(roleKey), isBuiltIn],
          );
          orphansInserted += 1;
        }

        // 2. Backfill remaining tenant_roles with base_role_key IS NULL
        const nullRolesRes = await client.query<{
          id: string;
          code: string;
          is_system: boolean;
        }>(
          `SELECT id, code, is_system
           FROM public.tenant_roles
           WHERE tenant_id = $1 AND base_role_key IS NULL`,
          [tenantId],
        );

        for (const role of nullRolesRes.rows) {
          const permsRes = await client.query<{ permission_key: string }>(
            `SELECT permission_key FROM public.role_permissions
             WHERE tenant_id = $1 AND role_key = $2`,
            [tenantId, role.code],
          );
          const perms = permsRes.rows.map((r) => r.permission_key);

          let baseRoleKey: string;
          if (BUILT_IN_ROLES.has(role.code)) {
            baseRoleKey = role.code;
            const ceiling = ROLE_CEILINGS[baseRoleKey]!;
            const exceeding = perms.filter(
              (p) => !ceiling.has(p as PermissionKey),
            );
            permissionsStripped += await stripExceedingPermissions(
              client,
              tenantId,
              role.code,
              exceeding,
            );
          } else {
            const inferred = inferBaseRoleKey(perms);
            baseRoleKey = inferred.baseRoleKey;
            permissionsStripped += await stripExceedingPermissions(
              client,
              tenantId,
              role.code,
              inferred.removedPermissions,
            );
          }

          await client.query(
            `UPDATE public.tenant_roles
             SET base_role_key = $1,
                 permissions_customized = CASE WHEN $2 THEN true ELSE permissions_customized END
             WHERE id = $3`,
            [baseRoleKey, perms.length > 0, role.id],
          );
          rolesUpdated += 1;
        }

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.end();
  }

  return { rolesUpdated, orphansInserted, permissionsStripped };
}

const isCliEntrypoint =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntrypoint) {
  backfillRoleCeilings()
    .then((result) => {
      console.log('[backfill-role-ceilings] Completed:', result);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[backfill-role-ceilings] Failed:', err);
      process.exit(1);
    });
}
