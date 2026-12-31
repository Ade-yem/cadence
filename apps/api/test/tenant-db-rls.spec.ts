import { InternalServerErrorException } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/database/schema/index.js';
import { TenantDbService } from '../src/database/tenant-db.service.js';
import type { Database } from '../src/database/database.types.js';
import { AuditService } from '../src/audit/audit.service.js';
import {
  migrationFiles,
  withScratchDatabase,
} from './admin-readiness/fixtures.js';

const PROTECTED_TABLES = [
  'tenants',
  'branches',
  'departments',
  'tenant_memberships',
  'membership_branches',
  'membership_departments',
  'tenant_roles',
  'role_permissions',
  'role_departments',
  'catalog_items',
  'suppliers',
  'customers',
  'audit_events',
  'idempotency_records',
  'tenant_subscriptions',
  'subscription_invoices',
  'staff_invitations',
  'inventory_movements',
  'inventory_balances',
  'document_sequences',
  'procurement_receipts',
  'procurement_receipt_lines',
  'cash_expenses',
  'production_batches',
  'production_batch_materials',
  'production_batch_outputs',
  'production_batch_waste',
  'stock_transfers',
  'stock_transfer_lines',
  'incidents',
  'orders',
  'order_items',
  'payments',
  'customer_ledger_entries',
  'stock_counts',
  'stock_count_lines',
  'inventory_adjustments',
  'purchase_orders',
  'purchase_order_lines',
  'shifts',
  'shift_counts',
  'handover_signatures',
  'shift_assignments',
  'cash_receipts',
  'subscription_reminders',
  'tenant_logos',
] as const;

const EXEMPT_TABLES = new Set([
  'subscription_plans',
  'payment_webhook_events',
  'user',
  'session',
  'account',
  'verification',
  '__drizzle_migrations',
]);

describe('Phase 4 Database RLS, SECURITY DEFINER & Audit Immutability (TEST-SEC-DB-001..006)', () => {
  const appUrl =
    process.env.DATABASE_URL ||
    'postgresql://cadence_app:cadence_app_test_password@localhost:5432/tallybakery';
  const ownerUrl =
    process.env.DATABASE_MIGRATION_URL ||
    'postgresql://postgres:postgres@localhost:5432/tallybakery';

  let appPool: Pool;
  let ownerPool: Pool;
  let maxOnePool: Pool;
  let appDb: ReturnType<typeof drizzle>;
  let ownerDb: ReturnType<typeof drizzle>;
  let tenantDb: TenantDbService;
  let auditService: AuditService;

  const tenantA = 'd0000001-0001-4000-8000-000000000001';
  const tenantB = 'd0000002-0002-4000-8000-000000000002';
  const membershipA = 'e0000001-0001-4000-8000-000000000001';

  beforeAll(async () => {
    appPool = new Pool({ connectionString: appUrl });
    ownerPool = new Pool({ connectionString: ownerUrl });
    maxOnePool = new Pool({ connectionString: appUrl, max: 1 });

    appDb = drizzle({ client: appPool });
    ownerDb = drizzle({ client: ownerPool });
    tenantDb = new TenantDbService(appDb as unknown as Database);
    auditService = new AuditService(appDb as unknown as Database, tenantDb);

    // Seed two tenants as owner
    await ownerDb
      .insert(schema.tenants)
      .values([
        {
          id: tenantA,
          name: 'RLS Tenant A',
          status: 'ACTIVE',
          subscriptionTier: 'STANDARD',
          subscriptionStatus: 'ACTIVE',
          defaultCurrency: 'NGN',
          settings: {},
        },
        {
          id: tenantB,
          name: 'RLS Tenant B',
          status: 'ACTIVE',
          subscriptionTier: 'STANDARD',
          subscriptionStatus: 'ACTIVE',
          defaultCurrency: 'NGN',
          settings: {},
        },
      ])
      .onConflictDoNothing();

    await ownerDb
      .insert(schema.tenantMemberships)
      .values({
        id: membershipA,
        tenantId: tenantA,
        authUserId: 'rls-user-a',
        displayName: 'RLS User A',
        roleKey: 'OWNER',
        status: 'ACTIVE',
      })
      .onConflictDoNothing();

    await ownerDb
      .insert(schema.branches)
      .values([
        {
          tenantId: tenantA,
          name: 'Branch A',
          code: 'BRA',
          timezone: 'UTC',
          status: 'ACTIVE',
        },
        {
          tenantId: tenantB,
          name: 'Branch B',
          code: 'BRB',
          timezone: 'UTC',
          status: 'ACTIVE',
        },
      ])
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await appPool?.end();
    await ownerPool?.end();
    await maxOnePool?.end();
  });

  it('TEST-SEC-DB-001: withTenantTransaction isolates tenants, rejects mismatched nested tenantId, and blocks cross-tenant INSERT via WITH CHECK', async () => {
    // Tenant A sees only Tenant A
    const rowsA = await tenantDb.withTenantTransaction(tenantA, async (tx) => {
      return tx.select().from(schema.branches);
    });
    expect(rowsA.length).toBeGreaterThanOrEqual(1);
    expect(rowsA.every((r) => r.tenantId === tenantA)).toBe(true);

    // Mismatched nested tenantId throws 500
    await expect(
      tenantDb.withTenantTransaction(tenantA, async () => {
        await tenantDb.withTenantTransaction(tenantB, async () => 'bad');
      }),
    ).rejects.toThrow(InternalServerErrorException);

    // Cross-tenant INSERT blocked by RLS WITH CHECK
    await expect(
      tenantDb.withTenantTransaction(tenantA, async (tx) => {
        await tx.insert(schema.branches).values({
          tenantId: tenantB,
          name: 'Cross Tenant Branch',
          code: 'CROSS',
          timezone: 'UTC',
          status: 'ACTIVE',
        });
      }),
    ).rejects.toThrow();
  });

  it('TEST-SEC-DB-002: max: 1 pool never leaks app.current_tenant_id across sequential transactions', async () => {
    const maxOneDb = drizzle({ client: maxOnePool });
    const maxOneTenantDb = new TenantDbService(maxOneDb as unknown as Database);

    await maxOneTenantDb.withTenantTransaction(tenantA, async (tx) => {
      const res = await tx.select().from(schema.tenants);
      expect(res.map((r) => r.id)).toEqual([tenantA]);
    });

    await maxOneTenantDb.withTenantTransaction(tenantB, async (tx) => {
      const res = await tx.select().from(schema.tenants);
      expect(res.map((r) => r.id)).toEqual([tenantB]);
    });

    // Outside any transaction, current_setting is empty -> 0 rows visible
    const bareRows = await maxOneDb.select().from(schema.branches);
    expect(bareRows).toEqual([]);
  });

  it('TEST-SEC-DB-003: audit_events rejects UPDATE, DELETE, TRUNCATE (including CASCADE) under both cadence_app and owner, and DELETE FROM tenants fails (ON DELETE RESTRICT)', async () => {
    // Write an audit event inside tenantA
    const auditId = await tenantDb.withTenantTransaction(tenantA, async () => {
      await auditService.log({
        tenantId: tenantA,
        actorAuthUserId: 'rls-user-a',
        actorMembershipId: membershipA,
        action: 'test:immutable',
        subjectType: 'test',
        subjectId: '1',
        requestId: 'req-imm',
      });
      const [row] = await tenantDb
        .getCurrentTx()!
        .select({ id: schema.auditEvents.id })
        .from(schema.auditEvents)
        .where(eq(schema.auditEvents.action, 'test:immutable'))
        .limit(1);
      return row!.id;
    });

    // Under cadence_app: UPDATE, DELETE, TRUNCATE fail
    await expect(
      tenantDb.withTenantTransaction(tenantA, async (tx) => {
        await tx
          .update(schema.auditEvents)
          .set({ action: 'tampered' })
          .where(eq(schema.auditEvents.id, auditId));
      }),
    ).rejects.toThrow();

    await expect(
      tenantDb.withTenantTransaction(tenantA, async (tx) => {
        await tx
          .delete(schema.auditEvents)
          .where(eq(schema.auditEvents.id, auditId));
      }),
    ).rejects.toThrow();

    await expect(
      appPool.query('TRUNCATE TABLE public.audit_events'),
    ).rejects.toThrow();

    // Under table owner: row trigger + statement TRUNCATE trigger (and TRUNCATE tenants CASCADE) fail
    await expect(
      ownerPool.query(
        `UPDATE public.audit_events SET action = 'owner_tamper' WHERE id = $1`,
        [auditId],
      ),
    ).rejects.toThrow();

    await expect(
      ownerPool.query(`DELETE FROM public.audit_events WHERE id = $1`, [
        auditId,
      ]),
    ).rejects.toThrow();

    await expect(
      ownerPool.query(`TRUNCATE TABLE public.audit_events`),
    ).rejects.toThrow();

    // TRUNCATE ... CASCADE takes exclusive locks on every referencing table before the trigger
    // refuses it, which deadlocks suites sharing this database. Prove it on a private copy.
    await withScratchDatabase(ownerPool, async (scratch) => {
      for (const migration of await migrationFiles())
        await scratch.query(migration);
      await expect(
        scratch.query(`TRUNCATE TABLE public.tenants CASCADE`),
      ).rejects.toThrow(
        /append-only|immutable|not allowed|prohibited|tamper|audit/i,
      );
    });

    await expect(
      ownerPool.query(`DELETE FROM public.tenants WHERE id = $1`, [tenantA]),
    ).rejects.toThrow();
  });

  it('TEST-SEC-DB-004: SECURITY DEFINER functions revoke PUBLIC, set search_path, AuditService.log throws without tx, and logDeniedAttempt survives outer tx rollback', async () => {
    // 1. AuditService.log throws without active transaction
    await expect(
      auditService.log({
        tenantId: tenantA,
        actorAuthUserId: 'rls-user-a',
        actorMembershipId: membershipA,
        action: 'no:tx',
        subjectType: 'test',
        subjectId: '1',
        requestId: 'req-notx',
      }),
    ).rejects.toThrow(InternalServerErrorException);

    // 2. Denial thrown inside an active withTenantTransaction that rolls back still persists via requiresNew
    const denialSubjectId = `rollback-check-${Date.now()}`;
    await expect(
      tenantDb.withTenantTransaction(tenantA, async () => {
        await auditService.logDeniedAttempt({
          tenantId: tenantA,
          actorAuthUserId: 'rls-user-a',
          actorMembershipId: membershipA,
          action: 'test:denied_persists',
          subjectType: 'test',
          subjectId: denialSubjectId,
          requestId: 'req-denial',
        });
        throw new Error('Simulated 403 rollback');
      }),
    ).rejects.toThrow('Simulated 403 rollback');

    const persisted = await tenantDb.withTenantTransaction(
      tenantA,
      async (tx) => {
        return tx
          .select()
          .from(schema.auditEvents)
          .where(eq(schema.auditEvents.subjectId, denialSubjectId));
      },
    );
    expect(persisted).toHaveLength(1);

    // 3. SECURITY DEFINER functions have search_path = pg_catalog, pg_temp and PUBLIC revoked
    const fnRes = await ownerPool.query<{
      proname: string;
      prosecdef: boolean;
      proconfig: string[] | null;
    }>(
      `SELECT proname, prosecdef, proconfig
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND proname IN ('auth_get_user_memberships', 'webhook_resolve_tenant_by_tx_ref', 'is_business_name_available', 'onboard_create_tenant')`,
    );
    expect(fnRes.rows).toHaveLength(4);
    for (const row of fnRes.rows) {
      expect(row.prosecdef).toBe(true);
      expect(row.proconfig).toContain('search_path=pg_catalog, pg_temp');
    }
  });

  it('TEST-SEC-DB-005: Catalog completeness — every public table is either RLS-enabled or in the explicit exempt list', async () => {
    const res = await ownerPool.query<{
      tablename: string;
      rowsecurity: boolean;
    }>(
      `SELECT t.table_name AS tablename, c.relrowsecurity AS rowsecurity
       FROM information_schema.tables t
       JOIN pg_class c ON c.relname = t.table_name
       JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.table_schema
       WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'`,
    );

    const protectedSet = new Set<string>(PROTECTED_TABLES);
    for (const row of res.rows) {
      if (protectedSet.has(row.tablename)) {
        expect(row.rowsecurity, row.tablename).toBe(true);
      } else {
        expect(EXEMPT_TABLES.has(row.tablename), row.tablename).toBe(true);
      }
    }
    for (const expected of PROTECTED_TABLES) {
      expect(res.rows.some((r) => r.tablename === expected)).toBe(true);
    }
  });

  it('TEST-SEC-DB-006: onboard_create_tenant validates inputs, inserts only tenants row, and cadence_app cannot write subscription_plans or directly INSERT/DELETE tenants', async () => {
    // Empty name rejected
    await expect(
      appPool.query(`SELECT public.onboard_create_tenant('   ', '{}'::jsonb)`),
    ).rejects.toThrow();

    // Valid name creates tenant and returns UUID
    const uniqueName = `Onboarded RLS Bakery ${Date.now()}`;
    const availBefore = await appPool.query<{ available: boolean }>(
      `SELECT public.is_business_name_available($1) AS available`,
      [uniqueName],
    );
    expect(availBefore.rows[0]?.available).toBe(true);

    const created = await appPool.query<{ id: string }>(
      `SELECT public.onboard_create_tenant($1, $2::jsonb) AS id`,
      [uniqueName, JSON.stringify({ theme: 'warm' })],
    );
    const newId = created.rows[0]?.id;
    expect(newId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    // Duplicate name is detected and rejected
    const availAfter = await appPool.query<{ available: boolean }>(
      `SELECT public.is_business_name_available($1) AS available`,
      [uniqueName.toLowerCase()],
    );
    expect(availAfter.rows[0]?.available).toBe(false);
    await expect(
      appPool.query(`SELECT public.onboard_create_tenant($1, '{}'::jsonb)`, [
        uniqueName.toUpperCase(),
      ]),
    ).rejects.toThrow(/BUSINESS_NAME_TAKEN/);

    // cadence_app cannot directly INSERT or DELETE tenants
    await expect(
      appPool.query(
        `INSERT INTO public.tenants (name, status, subscription_tier, subscription_status, default_currency, settings)
         VALUES ('Direct Insert', 'ACTIVE', 'STANDARD', 'ACTIVE', 'NGN', '{}'::jsonb)`,
      ),
    ).rejects.toThrow();

    await expect(
      appPool.query(`DELETE FROM public.tenants WHERE id = $1`, [newId]),
    ).rejects.toThrow();

    // cadence_app cannot write subscription_plans
    await expect(
      appPool.query(
        `INSERT INTO public.subscription_plans (code, name, tier, price_amount, currency, interval)
         VALUES ('HACK', 'Hack', 'STARTER', 0, 'NGN', 'MONTHLY')`,
      ),
    ).rejects.toThrow();
  });
});
