import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backfillRoleCeilings } from '../src/database/migrations/backfill-role-ceilings.js';

const DRIZZLE_DIR = path.resolve(import.meta.dirname, '../drizzle');

function getMigrationDirs(): string[] {
  return fs
    .readdirSync(DRIZZLE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function applyMigrationSql(
  client: Client,
  dirName: string,
): Promise<void> {
  const sqlPath = path.join(DRIZZLE_DIR, dirName, 'migration.sql');
  const raw = fs.readFileSync(sqlPath, 'utf8');
  const statements = raw
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await client.query(stmt);
  }
}

describe('TEST-SEC-ROLE-001: Staged Role Ceiling Backfill & Migrations', () => {
  const baseUrl =
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/tallybakery';
  const scratchDbName = `cadence_backfill_test_${Date.now()}`;

  let adminClient: Client;
  let scratchClient: Client;
  let scratchUrl: string;

  beforeAll(async () => {
    const parsed = new URL(baseUrl);
    const adminParsed = new URL(baseUrl);
    adminParsed.pathname = '/postgres';

    adminClient = new Client({ connectionString: adminParsed.toString() });
    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE "${scratchDbName}"`);

    parsed.pathname = `/${scratchDbName}`;
    scratchUrl = parsed.toString();
    scratchClient = new Client({ connectionString: scratchUrl });
    await scratchClient.connect();
  });

  afterAll(async () => {
    await scratchClient?.end();
    if (adminClient) {
      await adminClient.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [scratchDbName],
      );
      await adminClient.query(`DROP DATABASE IF EXISTS "${scratchDbName}"`);
      await adminClient.end();
    }
  });

  it('applies 0..N-1, seeds old-shape rows, applies N, enforces guard on N+1, backfills idempotently, and applies N+1', async () => {
    const dirs = getMigrationDirs();
    expect(dirs.length).toBeGreaterThanOrEqual(9);

    const prePhase1Dirs = dirs.slice(0, 7);
    const migrationN = dirs[7]!;
    const migrationNPlus1 = dirs[8]!;

    // 1. Apply migrations 0..N-1
    for (const dir of prePhase1Dirs) {
      await applyMigrationSql(scratchClient, dir);
    }

    // 2. Seed old-shape tenant, tenant_roles, and role_permissions
    const tenantId = '11111111-1111-4111-8111-111111111111';
    await scratchClient.query(
      `INSERT INTO tenants (id, name, status, subscription_tier, subscription_status, default_currency, settings)
       VALUES ($1, 'Backfill Bakery', 'ACTIVE', 'STANDARD', 'ACTIVE', 'NGN', '{}'::jsonb)`,
      [tenantId],
    );

    // System role (OWNER)
    await scratchClient.query(
      `INSERT INTO tenant_roles (tenant_id, code, name, is_system, status)
       VALUES ($1, 'OWNER', 'Owner', true, 'ACTIVE')`,
      [tenantId],
    );

    // Minimal-ceiling inference -> DISPATCH_OFFICER
    await scratchClient.query(
      `INSERT INTO tenant_roles (tenant_id, code, name, is_system, status)
       VALUES ($1, 'FLOOR_RUNNER', 'Floor Runner', false, 'ACTIVE')`,
      [tenantId],
    );
    await scratchClient.query(
      `INSERT INTO role_permissions (tenant_id, role_key, permission_key)
       VALUES ($1, 'FLOOR_RUNNER', 'transfer:accept'), ($1, 'FLOOR_RUNNER', 'fulfillment:read')`,
      [tenantId],
    );

    // Empty permissions -> RECEPTIONIST (permissions_customized remains false)
    await scratchClient.query(
      `INSERT INTO tenant_roles (tenant_id, code, name, is_system, status)
       VALUES ($1, 'EMPTY_ROLE', 'Empty Role', false, 'ACTIVE')`,
      [tenantId],
    );

    // Single-permission custom role -> RECEPTIONIST, permissions_customized = true (must not expand to defaults)
    await scratchClient.query(
      `INSERT INTO tenant_roles (tenant_id, code, name, is_system, status)
       VALUES ($1, 'SINGLE_PERM_ROLE', 'Single Perm Role', false, 'ACTIVE')`,
      [tenantId],
    );
    await scratchClient.query(
      `INSERT INTO role_permissions (tenant_id, role_key, permission_key)
       VALUES ($1, 'SINGLE_PERM_ROLE', 'orders:create')`,
      [tenantId],
    );

    // OWNER-only permissions -> stripped to MANAGER with audit_events row
    await scratchClient.query(
      `INSERT INTO tenant_roles (tenant_id, code, name, is_system, status)
       VALUES ($1, 'ROGUE_ROLE', 'Rogue Role', false, 'ACTIVE')`,
      [tenantId],
    );
    await scratchClient.query(
      `INSERT INTO role_permissions (tenant_id, role_key, permission_key)
       VALUES
         ($1, 'ROGUE_ROLE', 'tenant:update'),
         ($1, 'ROGUE_ROLE', 'subscription:manage'),
         ($1, 'ROGUE_ROLE', 'orders:read')`,
      [tenantId],
    );

    // Built-in-named orphan in role_permissions -> is_system = true, base_role_key = RECEPTIONIST
    await scratchClient.query(
      `INSERT INTO role_permissions (tenant_id, role_key, permission_key)
       VALUES ($1, 'RECEPTIONIST', 'orders:read')`,
      [tenantId],
    );

    // >50 char orphan in role_permissions -> inserted after code widened to varchar(100)
    const longOrphanCode =
      'CUSTOM_SUPER_LONG_ROLE_CODE_EXCEEDING_FIFTY_CHARACTERS_TEST';
    expect(longOrphanCode.length).toBeGreaterThan(50);
    await scratchClient.query(
      `INSERT INTO role_permissions (tenant_id, role_key, permission_key)
       VALUES ($1, $2, 'orders:read'), ($1, $2, 'orders:create')`,
      [tenantId, longOrphanCode],
    );

    // 3. Apply migration N (nullable base_role_key + CHECK + permissions_customized + varchar(100))
    await applyMigrationSql(scratchClient, migrationN);

    // CHECK constraint rejects invalid base_role_key
    await expect(
      scratchClient.query(
        `INSERT INTO tenant_roles (tenant_id, code, base_role_key, name, is_system, status)
         VALUES ($1, 'BAD_BASE', 'SUPER_ADMIN', 'Bad', false, 'ACTIVE')`,
        [tenantId],
      ),
    ).rejects.toThrow();

    // Migration N+1 guard raises when base_role_key IS NULL rows exist
    await expect(
      applyMigrationSql(scratchClient, migrationNPlus1),
    ).rejects.toThrow(/Run db:backfill-role-ceilings before this migration/);

    // 4. Run backfill script
    const firstRun = await backfillRoleCeilings(scratchUrl);
    expect(firstRun.rolesUpdated).toBeGreaterThanOrEqual(4);
    expect(firstRun.orphansInserted).toBe(2);
    expect(firstRun.permissionsStripped).toBe(2);

    const rolesRes = await scratchClient.query(
      `SELECT code, base_role_key, is_system, permissions_customized
       FROM tenant_roles WHERE tenant_id = $1`,
      [tenantId],
    );
    const byCode = new Map(rolesRes.rows.map((r) => [r.code, r]));

    expect(byCode.get('OWNER')).toMatchObject({
      base_role_key: 'OWNER',
      is_system: true,
    });
    expect(byCode.get('FLOOR_RUNNER')).toMatchObject({
      base_role_key: 'DISPATCH_OFFICER',
      is_system: false,
    });
    expect(byCode.get('EMPTY_ROLE')).toMatchObject({
      base_role_key: 'RECEPTIONIST',
      is_system: false,
      permissions_customized: false,
    });
    expect(byCode.get('SINGLE_PERM_ROLE')).toMatchObject({
      base_role_key: 'RECEPTIONIST',
      is_system: false,
      permissions_customized: true,
    });
    expect(byCode.get('ROGUE_ROLE')).toMatchObject({
      base_role_key: 'MANAGER',
      is_system: false,
    });
    expect(byCode.get('RECEPTIONIST')).toMatchObject({
      base_role_key: 'RECEPTIONIST',
      is_system: true,
      permissions_customized: true,
    });
    expect(byCode.get(longOrphanCode)).toMatchObject({
      base_role_key: 'RECEPTIONIST',
      is_system: false,
      permissions_customized: true,
    });

    // Verify ROGUE_ROLE stripped OWNER-only perms and kept orders:read
    const roguePerms = await scratchClient.query(
      `SELECT permission_key FROM role_permissions WHERE tenant_id = $1 AND role_key = 'ROGUE_ROLE'`,
      [tenantId],
    );
    expect(roguePerms.rows.map((r) => r.permission_key)).toEqual([
      'orders:read',
    ]);

    // Verify audit_events row for stripped permissions
    const auditRes = await scratchClient.query(
      `SELECT action, actor_auth_user_id, summary
       FROM audit_events WHERE tenant_id = $1 AND action = 'role:backfill_strip'`,
      [tenantId],
    );
    expect(auditRes.rows).toHaveLength(1);
    expect(auditRes.rows[0]!.actor_auth_user_id).toBe('system');
    expect(auditRes.rows[0]!.summary).toMatchObject({
      roleKey: 'ROGUE_ROLE',
    });

    // 5. Re-run backfill: idempotent no-op
    const secondRun = await backfillRoleCeilings(scratchUrl);
    expect(secondRun).toEqual({
      rolesUpdated: 0,
      orphansInserted: 0,
      permissionsStripped: 0,
    });

    // 6. Apply migration N+1: succeeds and enforces NOT NULL
    await applyMigrationSql(scratchClient, migrationNPlus1);
    await expect(
      scratchClient.query(
        `INSERT INTO tenant_roles (tenant_id, code, base_role_key, name, is_system, status)
         VALUES ($1, 'NULL_BASE', NULL, 'Null Base', false, 'ACTIVE')`,
        [tenantId],
      ),
    ).rejects.toThrow();
  });
});
