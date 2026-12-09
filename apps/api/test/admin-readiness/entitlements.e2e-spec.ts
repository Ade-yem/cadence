import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  assertStatus,
  migrationFiles,
  withScratchDatabase,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

const starterModules = ['inventory', 'sales', 'orders', 'payments'];

describe('ADM-07 plan entitlements', () => {
  const { api, db, identity, member, tenant } = readinessApp();
  const subscription = '/subscriptions/current';

  it('TEST-ADM-ENT-001/006 resolves the live plan and reports database usage', async () => {
    const owner = await tenant();
    const modules = [...starterModules, 'procurement', 'production'];
    const plan = await setPlan(db, owner.tenantId, {
      tier: 'GROWTH',
      maxDepartments: 15,
      maxBranches: 3,
      enabledModules: modules,
    });
    const response = assertStatus(await api('get', subscription, owner), 200);
    expect(response.entitlements).toEqual({
      planCode: plan.code,
      tier: 'GROWTH',
      subscriptionStatus: 'ACTIVE',
      enabledModules: expect.arrayContaining(modules),
      maxBranches: 3,
      maxDepartments: 15,
      maxStaff: 100,
      isMultiBranchSupported: true,
    });
    expect(response.entitlements.enabledModules).toHaveLength(modules.length);
    const usage = (
      await db.query(
        `SELECT
       (SELECT count(*)::int FROM branches WHERE tenant_id = $1 AND status = 'ACTIVE') AS branches,
       (SELECT count(*)::int FROM departments WHERE tenant_id = $1 AND status = 'ACTIVE') AS departments,
       (SELECT count(*)::int FROM tenant_memberships WHERE tenant_id = $1 AND status <> 'INACTIVE') AS staff`,
        [owner.tenantId],
      )
    ).rows[0];
    expect(response.usage).toEqual(usage);
    expect(
      assertStatus(await api('get', '/me', owner), 200).activeContext
        .entitlements,
    ).toEqual(response.entitlements);
  });

  it('TEST-ADM-ENT-002 serves STARTER fallback without a subscription', async () => {
    const owner = await tenant();
    await db.query('DELETE FROM tenant_subscriptions WHERE tenant_id = $1', [
      owner.tenantId,
    ]);
    await db.query(
      "UPDATE tenants SET subscription_tier = 'STARTER' WHERE id = $1",
      [owner.tenantId],
    );
    const { entitlements } = assertStatus(
      await api('get', '/me', owner),
      200,
    ).activeContext;
    expect(entitlements).toMatchObject({
      tier: 'STARTER',
      subscriptionStatus: 'NONE',
      maxDepartments: 3,
      isMultiBranchSupported: false,
    });
    expect(new Set<string>(entitlements.enabledModules)).toEqual(
      new Set(starterModules),
    );
    expect(entitlements.enabledModules).toHaveLength(starterModules.length);
    await withScratchDatabase(db, async (seedDb, connectionString) => {
      for (const migration of await migrationFiles())
        await seedDb.query(migration);
      execFileSync('./node_modules/.bin/tsx', ['src/database/seed/seed.ts'], {
        env: { ...process.env, DATABASE_URL: connectionString },
        stdio: 'pipe',
      });
      const {
        rows: [seeded],
      } = await seedDb.query(
        `SELECT max_branches AS "maxBranches", max_departments AS "maxDepartments",
          max_staff AS "maxStaff", enabled_modules AS "enabledModules"
          FROM subscription_plans WHERE code = 'STARTER_MONTHLY'`,
      );
      expect(seeded).toBeDefined();
      expect(entitlements).toMatchObject({
        ...seeded,
        enabledModules: expect.arrayContaining(seeded.enabledModules),
      });
      expect(entitlements.enabledModules).toHaveLength(
        seeded.enabledModules.length,
      );
    });
  });

  it('TEST-ADM-ENT-003 strips gated grants and TEST-ADM-ENT-004 retains foundation grants', async () => {
    const owner = await tenant();
    const manager = await member(owner, 'MANAGER');
    await setPlan(db, owner.tenantId, {
      tier: 'STARTER',
      enabledModules: starterModules,
    });
    const grants: string[] = assertStatus(await api('get', '/me', manager), 200)
      .activeContext.permissions;
    expect(
      grants.filter((grant) => /^(production:|procurement:)/.test(grant)),
    ).toEqual([]);
    assertStatus(
      await api('get', '/_readiness/production', manager),
      403,
      'SCOPE_FORBIDDEN',
    );
    await setPlan(db, owner.tenantId, { enabledModules: [] });
    expect(
      assertStatus(await api('get', '/me', owner), 200).activeContext
        .permissions,
    ).toEqual(
      expect.arrayContaining([
        'tenant:read',
        'subscription:read',
        'settings:read',
        'staff:read',
        'roles:read',
      ]),
    );
    assertStatus(await api('get', subscription, owner), 200);
  });

  function createDepartment(owner: Tenant, code: string) {
    return api('post', '/departments', owner).send({
      branchId: owner.branchId,
      name: `Department ${code}`,
      code,
      type: 'PRODUCTION',
    });
  }

  it('TEST-ADM-ENT-007 reports the active limit and current usage for each resource', async () => {
    const owner = await tenant();
    await db.query(
      "UPDATE departments SET status = 'INACTIVE' WHERE tenant_id = $1 AND id <> $2",
      [owner.tenantId, owner.departmentId],
    );
    await setPlan(db, owner.tenantId, {
      maxBranches: 1,
      maxDepartments: 1,
      maxStaff: 1,
    });
    const account = await identity();
    const attempts = [
      [
        'maxBranches',
        api('post', '/branches', owner).send({
          name: 'Second branch',
          code: 'SECOND',
        }),
      ],
      ['maxDepartments', createDepartment(owner, 'EXTRA')],
      [
        'maxStaff',
        api('post', '/staff', owner).send({
          authUserId: account.userId,
          displayName: 'Extra staff',
          roleKey: 'MANAGER',
          branchIds: [owner.branchId],
        }),
      ],
    ] as const;
    for (const [entitlement, operation] of attempts) {
      expect(
        assertStatus(await operation, 403, 'PLAN_LIMIT_REACHED').details,
      ).toEqual({ entitlement, current: 1, limit: 1 });
    }
  });

  it('TEST-ADM-ENT-008 admits one request when five creates compete for one slot', async () => {
    const owner = await tenant();
    await db.query(
      `UPDATE departments SET status = 'INACTIVE' WHERE tenant_id = $1 AND id NOT IN
      (SELECT id FROM departments WHERE tenant_id = $1 ORDER BY id LIMIT 2)`,
      [owner.tenantId],
    );
    await setPlan(db, owner.tenantId, { maxDepartments: 3 });
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        createDepartment(owner, `EXTRA${index}`),
      ),
    );
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 403, 403, 403, 403]);
    for (const response of responses.filter(
      (result) => result.status === 403,
    )) {
      expect(assertStatus(response, 403, 'PLAN_LIMIT_REACHED').details).toEqual(
        { entitlement: 'maxDepartments', current: 3, limit: 3 },
      );
    }
    expect(
      (
        await db.query(
          "SELECT 1 FROM departments WHERE tenant_id = $1 AND status = 'ACTIVE'",
          [owner.tenantId],
        )
      ).rowCount,
    ).toBe(3);
  });

  it('TEST-ADM-ENT-009/TEST-ADM-BR-007 keeps existing data and blocks reactivation after downgrade', async () => {
    const owner = await tenant();
    const inactive = (
      await db.query<{ id: string }>(
        "INSERT INTO branches (tenant_id, name, code, timezone, status) VALUES ($1, 'Dormant', 'DORMANT', 'UTC', 'INACTIVE') RETURNING id",
        [owner.tenantId],
      )
    ).rows[0]!.id;
    await setPlan(db, owner.tenantId, { maxBranches: 1, maxDepartments: 1 });
    const count = (
      await db.query(
        "SELECT 1 FROM departments WHERE tenant_id = $1 AND status = 'ACTIVE'",
        [owner.tenantId],
      )
    ).rowCount;
    expect(count).toBeGreaterThan(1);
    assertStatus(await api('get', '/departments', owner), 200);
    assertStatus(
      await createDepartment(owner, 'BLOCKED'),
      403,
      'PLAN_LIMIT_REACHED',
    );
    expect(
      assertStatus(
        await api('patch', `/branches/${inactive}`, owner).send({
          status: 'ACTIVE',
        }),
        403,
        'PLAN_LIMIT_REACHED',
      ).details,
    ).toEqual({ entitlement: 'maxBranches', current: 1, limit: 1 });
    expect(
      (
        await db.query(
          "SELECT 1 FROM departments WHERE tenant_id = $1 AND status = 'ACTIVE'",
          [owner.tenantId],
        )
      ).rowCount,
    ).toBe(count);
  });

  it('TEST-ADM-ENT-010 exposes entitlements while enforcing the suspended mutation lock', async () => {
    const owner = await tenant();
    await db.query("UPDATE tenants SET status = 'SUSPENDED' WHERE id = $1", [
      owner.tenantId,
    ]);
    expect(
      assertStatus(await api('get', '/me', owner), 200).activeContext,
    ).toMatchObject({
      tenantStatus: 'SUSPENDED',
      entitlements: expect.objectContaining({
        enabledModules: expect.any(Array),
      }),
    });
    assertStatus(
      await createDepartment(owner, 'LOCKED'),
      403,
      'ACTIVE_TENANT_REQUIRED',
    );
  });
});
