import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  migrationFiles,
  readinessApp,
  setPlan,
  withScratchDatabase,
  type Tenant,
} from './fixtures.js';

describe('ADM migrations and PostgreSQL integration', () => {
  const { db, tenant } = readinessApp();
  let owner: Tenant;
  let other: Tenant;

  beforeAll(async () => {
    [owner, other] = await Promise.all([tenant(), tenant()]);
  });

  it('verifies the API database login cannot bypass row-level security', async () => {
    const app = new Client({ connectionString: process.env.DATABASE_URL });
    await app.connect();
    try {
      expect(
        (
          await app.query(
            'SELECT current_user AS role, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
          )
        ).rows,
      ).toEqual([
        { role: 'cadence_app', rolsuper: false, rolbypassrls: false },
      ]);
    } finally {
      await app.end();
    }
  });

  it('TEST-ADM-ENT-011 rejects unsupported module values at the database boundary', async () => {
    const plan = await setPlan(db, owner.tenantId);
    await expect(
      db.query(
        "UPDATE subscription_plans SET enabled_modules = ARRAY['payroll'] WHERE id = $1",
        [plan.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it.each([
    [
      'catalog_items',
      'tenant_id, name, normalized_name, item_type, sku, uom, status',
      "$1, 'Fixture', 'fixture', 'RAW_MATERIAL', 'ARCHIVED-1', 'EACH', 'ARCHIVED'",
    ],
    [
      'suppliers',
      'tenant_id, name, normalized_name, status',
      "$1, 'Fixture', 'fixture', 'ARCHIVED'",
    ],
    [
      'customers',
      'tenant_id, display_name, normalized_name, status',
      "$1, 'Fixture', 'fixture', 'ARCHIVED'",
    ],
  ])(
    'TEST-ADM-MD-011 validates and enforces the status check on %s',
    async (table, columns, values) => {
      const { rows } = await db.query(
        "SELECT convalidated FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%status%'",
        [table],
      );
      const tx = await db.connect();
      try {
        await tx.query('BEGIN');
        await expect(
          tx.query(`INSERT INTO ${table} (${columns}) VALUES (${values})`, [
            owner.tenantId,
          ]),
        ).rejects.toMatchObject({ code: '23514' });
        expect(rows).toContainEqual({ convalidated: true });
      } finally {
        await tx.query('ROLLBACK');
        tx.release();
      }
    },
  );

  it('TEST-ADM-MD-011 reports legacy invalid statuses during migration', async () => {
    const files = await migrationFiles();
    const statusMigration = files.findIndex((sql) =>
      /ALTER TABLE\s+(?:"?public"?\.)?"?catalog_items"?[^;]+?CHECK\s*\([^;]*status[^;]*INACTIVE/i.test(
        sql,
      ),
    );
    expect(
      statusMigration,
      'Expected the catalog status constraint migration',
    ).toBeGreaterThanOrEqual(0);

    // Replay the deployment against a private copy of the pre-migration schema.
    await withScratchDatabase(db, async (historical) => {
      for (const sql of files.slice(0, statusMigration))
        await historical.query(sql);
      const {
        rows: [legacy],
      } = await historical.query(
        `INSERT INTO tenants (name, subscription_tier, subscription_status, default_currency)
         VALUES ('Legacy status fixture', 'STARTER', 'ACTIVE', 'NGN') RETURNING id`,
      );
      await historical.query(
        `INSERT INTO catalog_items (tenant_id, name, normalized_name, item_type, sku, uom, status)
         VALUES ($1, 'Legacy item', 'legacy item', 'RAW_MATERIAL', 'LEGACY', 'BAG', 'ARCHIVED')`,
        [legacy.id],
      );
      await expect(historical.query(files[statusMigration]!)).rejects.toThrow(
        /catalog_items.*status|status.*catalog_items/i,
      );
    });
  });

  it('rejects a foreign manager at the composite foreign key', async () => {
    await expect(
      db.query('UPDATE branches SET manager_membership_id = $1 WHERE id = $2', [
        other.membershipId,
        owner.branchId,
      ]),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('TEST-ADM-INV-014/TEST-ADM-X-003 isolates invitation data and restricts token lookup', async () => {
    const tokenHash = 'a'.repeat(64);
    const invitationId = randomUUID();
    await db.query(
      `INSERT INTO staff_invitations (id, tenant_id, email, display_name, role_key, token_hash, expires_at, invited_by_membership_id)
       VALUES ($1,$2,'test-invite@cadence.test','Invite Fixture','MANAGER',$3,now()+ interval '7 days',$4)`,
      [invitationId, other.tenantId, tokenHash, other.membershipId],
    );
    const {
      rows: [relation],
    } = await db.query(
      "SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = 'staff_invitations'::regclass",
    );
    expect(relation).toMatchObject({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });
    const {
      rows: [fn],
    } = await db.query(
      `SELECT p.prosecdef, p.proconfig, EXISTS (
         SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner)))
         WHERE grantee = 0 AND privilege_type = 'EXECUTE'
       ) AS public_execute
       FROM pg_proc p WHERE p.oid = 'public.invitation_resolve_by_token_hash(text)'::regprocedure`,
    );
    expect(fn).toMatchObject({
      prosecdef: true,
      proconfig: ['search_path=pg_catalog, pg_temp'],
      public_execute: false,
    });
    const driver = new Client({ connectionString: process.env.DATABASE_URL });
    await driver.connect();
    try {
      await driver.query('BEGIN');
      await driver.query(
        "SELECT set_config('app.current_tenant_id', $1, true)",
        [owner.tenantId],
      );
      expect(
        (
          await driver.query('SELECT id FROM staff_invitations WHERE id = $1', [
            invitationId,
          ])
        ).rows,
      ).toEqual([]);
      expect(
        (
          await driver.query(
            'SELECT * FROM public.invitation_resolve_by_token_hash($1)',
            [tokenHash],
          )
        ).rows,
      ).toEqual([{ tenant_id: other.tenantId, invitation_id: invitationId }]);
      expect(
        (
          await driver.query(
            'SELECT * FROM public.invitation_resolve_by_token_hash($1)',
            ['b'.repeat(64)],
          )
        ).rows,
      ).toEqual([]);
      expect(
        (
          await driver.query(
            "UPDATE staff_invitations SET status = 'REVOKED' WHERE id = $1",
            [invitationId],
          )
        ).rowCount,
      ).toBe(0);
    } finally {
      await driver.end();
    }
  });
});
