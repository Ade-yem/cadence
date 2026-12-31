/// <reference types="vite/client" />

import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Client } from 'pg';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TenantDbService } from '../../src/database/tenant-db.service.js';
import {
  allModules,
  assertAbsentKeys,
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

const roles = [
  'OWNER',
  'MANAGER',
  'RECEPTIONIST',
  'PRODUCTION_SUPERVISOR',
  'DISPATCH_OFFICER',
];
const probe = '/_readiness/context';
const resolverModules = import.meta.glob<{
  AccessContextResolver: {
    prototype: {
      resolve: (userId: string, selectors: object) => Promise<unknown>;
    };
  };
}>('../../src/access-control/access-context.resolver.ts');

describe('ADM-01 to ADM-03 selected-tenant context', () => {
  const { api, db, identity, member, service, tenant } = readinessApp();
  let owner: Tenant;
  let foreign: Tenant;
  let secondBranch: string;
  let secondDepartment: string;
  let inactiveBranch: string;
  let inactiveDepartment: string;

  beforeAll(async () => {
    [owner, foreign] = await Promise.all([tenant(), tenant()]);
    for (const status of ['ACTIVE', 'INACTIVE']) {
      const {
        rows: [branch],
      } = await db.query(
        "INSERT INTO branches (tenant_id, name, code, timezone, status) VALUES ($1, $2, $2, 'UTC', $3) RETURNING id",
        [owner.tenantId, `ADM_${status}`, status],
      );
      const {
        rows: [department],
      } = await db.query(
        "INSERT INTO departments (tenant_id, branch_id, name, code, slug, type, status) VALUES ($1, $2, 'Extra scope', 'EXTRA', 'extra', 'PRODUCTION', $3) RETURNING id",
        [owner.tenantId, branch.id, status],
      );
      if (status === 'ACTIVE') {
        secondBranch = branch.id;
        secondDepartment = department.id;
      } else {
        inactiveBranch = branch.id;
        inactiveDepartment = department.id;
      }
    }
  });

  async function custom(code: string, base: string, permissions: string[]) {
    const role = assertStatus(
      await api('post', '/roles', owner).send({
        code,
        baseRoleKey: base,
        name: code.replaceAll('_', ' '),
        permissions,
      }),
      201,
    );
    return { role, actor: await member(owner, code) };
  }

  it('TEST-ADM-ROLE-001 permits owner bypass within the tenant and denies an unassigned manager branch', async () => {
    const { actor } = await custom('OWNER_ASSISTANT', 'MANAGER', [
      'branches:read',
    ]);
    expect(
      assertStatus(
        await api('get', probe, owner).set('x-branch-id', secondBranch),
        200,
      ).activeBranchId,
    ).toBe(secondBranch);
    assertStatus(
      await api('get', '/branches', actor).set('x-branch-id', secondBranch),
      403,
      'SCOPE_FORBIDDEN',
    );
    assertStatus(
      await api('get', probe, owner).set('x-branch-id', foreign.branchId),
      403,
      'SCOPE_FORBIDDEN',
    );
  });

  it('TEST-ADM-ROLE-002/003/004 applies catalog visibility and counts by base role', async () => {
    const ids: Record<string, string[]> = {};
    for (const [type, count] of [
      ['RAW_MATERIAL', 2],
      ['FINISHED_GOOD', 3],
    ] as const) {
      ids[type] = (
        await db.query<{ id: string }>(
          `INSERT INTO catalog_items (tenant_id, item_type, name, normalized_name, sku, uom)
         SELECT $1, $2::text, $2::text, lower($2::text), $2::text || series, 'EACH' FROM generate_series(1, $3) AS series RETURNING id`,
          [owner.tenantId, type, count],
        )
      ).rows.map(({ id }) => id);
    }
    for (const [code, base, expected] of [
      ['NIGHT_BAKER', 'PRODUCTION_SUPERVISOR', ids.RAW_MATERIAL!],
      ['LATE_RECEPTION', 'RECEPTIONIST', ids.FINISHED_GOOD!],
      ['LATE_DISPATCH', 'DISPATCH_OFFICER', ids.FINISHED_GOOD!],
      ['NIGHT_MANAGER', 'MANAGER', Object.values(ids).flat()],
    ] as const) {
      const { actor } = await custom(code, base, ['items:read']);
      expect(assertStatus(await api('get', probe, actor), 200)).toMatchObject({
        roleCode: code,
        baseRoleKey: base,
        roleName: code.replaceAll('_', ' '),
      });
      const result = assertStatus(await api('get', '/items', actor), 200);
      expect(result).toMatchObject({ page: { totalRecords: expected.length } });
      expect(
        result.data.map((record: { id: string }) => record.id).sort(),
      ).toEqual([...expected].sort());
      if (code === 'NIGHT_BAKER')
        assertStatus(
          await api('get', `/items/${ids.FINISHED_GOOD![0]}`, actor),
          404,
          'RESOURCE_NOT_FOUND',
        );
    }
  });

  it('TEST-ADM-ROLE-005 fails closed and logs the missing role once per request', async () => {
    const ghost = await member(owner, 'MANAGER');
    await db.query(
      "UPDATE tenant_memberships SET role_key = 'GHOST' WHERE id = $1",
      [ghost.membershipId],
    );
    const warn = vi.spyOn(Logger.prototype, 'warn');
    try {
      for (const path of [probe, '/me', '/items']) {
        warn.mockClear();
        const result = await api('get', path, ghost);
        if (path === '/items') assertStatus(result, 403, 'SCOPE_FORBIDDEN');
        else {
          const body = assertStatus(result, 200);
          expect((body.activeContext ?? body).permissions).toEqual([]);
        }
        const warnings = warn.mock.calls.filter((args) =>
          JSON.stringify(args).includes('ROLE_NOT_FOUND'),
        );
        expect(warnings).toHaveLength(1);
        for (const value of ['GHOST', owner.tenantId, ghost.membershipId])
          expect(JSON.stringify(warnings)).toContain(value);
      }
    } finally {
      warn.mockRestore();
    }
  });

  it('TEST-ADM-ROLE-006 ignores grants outside the persisted base-role ceiling', async () => {
    const { actor } = await custom('LIMITED_DISPATCH', 'DISPATCH_OFFICER', [
      'items:read',
    ]);
    await db.query(
      "INSERT INTO role_permissions (tenant_id, role_key, permission_key) VALUES ($1, 'LIMITED_DISPATCH', 'tenant:update')",
      [owner.tenantId],
    );
    expect(
      assertStatus(await api('get', probe, actor), 200).permissions,
    ).toEqual(['items:read']);
    expect(
      assertStatus(await api('get', '/me', actor), 200).activeContext
        .permissions,
    ).toEqual(['items:read']);
    assertStatus(
      await api('patch', '/tenants/current', actor).send({
        name: 'Denied update',
      }),
      403,
      'SCOPE_FORBIDDEN',
    );
  });

  it('TEST-ADM-ROLE-007 applies status, customized grants and resets on the next request', async () => {
    const { role, actor } = await custom('MUTABLE_ROLE', 'MANAGER', [
      'items:read',
    ]);
    const status = (value: string) =>
      api('patch', `/roles/${role.id}`, owner).send({ status: value });
    const items = () => api('get', '/items', actor);
    assertStatus(await items(), 200);
    assertStatus(await status('INACTIVE'), 200);
    assertStatus(await items(), 403, 'SCOPE_FORBIDDEN');
    assertStatus(await status('ACTIVE'), 200);
    assertStatus(await items(), 200);
    assertStatus(
      await api('put', '/roles/MUTABLE_ROLE/permissions', owner).send({
        permissions: [],
      }),
      200,
    );
    assertStatus(await items(), 403, 'SCOPE_FORBIDDEN');
    assertStatus(
      await api('patch', `/roles/${role.id}`, owner).send({
        resetToDefaults: true,
      }),
      200,
    );
    assertStatus(await items(), 200);
  });

  it('TEST-ADM-ROLE-008 seeds every system role and does not synthesize rows for an empty catalog', async () => {
    const fresh = await tenant();
    const persisted = await db.query<{ code: string }>(
      'SELECT code FROM tenant_roles WHERE tenant_id = $1 AND is_system',
      [fresh.tenantId],
    );
    expect(persisted.rows.map(({ code }) => code).sort()).toEqual(
      [...roles].sort(),
    );
    // At the service boundary a verified system caller can inspect this exceptional state.
    const { AccessControlService } =
      await import('../../src/access-control/access-control.service.js');
    await db.query('DELETE FROM tenant_roles WHERE tenant_id = $1', [
      fresh.tenantId,
    ]);
    const result = await service(AccessControlService).listRoles(
      fresh.tenantId,
    );
    expect(result).toEqual(
      expect.objectContaining({
        data: [],
        page: expect.objectContaining({ totalRecords: 0 }),
      }),
    );
  });

  it('TEST-ADM-CTX-001 routes both identity and guard scope through the resolver', async () => {
    const load =
      resolverModules['../../src/access-control/access-context.resolver.ts'];
    expect(load, 'Expected AccessContextResolver').toBeTypeOf('function');
    const { AccessContextResolver } = await load!();
    const resolve = vi.spyOn(AccessContextResolver.prototype, 'resolve');
    try {
      for (const path of [probe, '/me']) {
        resolve.mockClear();
        assertStatus(
          await api('get', path, owner).set('x-branch-id', owner.branchId),
          200,
        );
        expect(resolve).toHaveBeenCalledOnce();
        expect(resolve).toHaveBeenCalledWith(
          owner.userId,
          expect.objectContaining({
            tenantId: owner.tenantId,
            branchId: owner.branchId,
          }),
        );
      }
    } finally {
      resolve.mockRestore();
    }
  });

  it('TEST-ADM-CTX-003/004 reports rejected selectors and keeps identity available', async () => {
    const manager = await member(owner, 'MANAGER');
    for (const [actor, headers, selector] of [
      [manager, { 'x-branch-id': secondBranch }, 'branch'],
      [
        owner,
        { 'x-branch-id': owner.branchId, 'x-department-id': secondDepartment },
        'department',
      ],
      [owner, { 'x-branch-id': inactiveBranch }, 'branch'],
      [owner, { 'x-department-id': inactiveDepartment }, 'department'],
    ] as const) {
      assertStatus(
        await api('get', '/branches', actor).set(headers),
        403,
        'SCOPE_FORBIDDEN',
      );
      const { activeContext } = assertStatus(
        await api('get', '/me', actor).set(headers),
        200,
      );
      expect(activeContext).toMatchObject({
        selectorErrors: expect.any(Array),
      });
      expect(activeContext.selectorErrors).toContainEqual(
        expect.objectContaining({ selector, code: 'SCOPE_FORBIDDEN' }),
      );
      expect(
        activeContext[
          selector === 'branch' ? 'activeBranchId' : 'activeDepartmentId'
        ],
      ).toBeNull();
    }
  });

  it('TEST-ADM-CTX-005/006 hides foreign tenant existence and never enters its transaction', async () => {
    const withTenant = vi.spyOn(
      TenantDbService.prototype,
      'withTenantTransaction',
    );
    try {
      const foreignResult = await api('get', '/me', owner).set(
        'x-tenant-id',
        foreign.tenantId,
      );
      const unknownResult = await api('get', '/me', owner).set(
        'x-tenant-id',
        randomUUID(),
      );
      expect(assertStatus(foreignResult, 200).activeContext).toBeNull();
      assertStatus(unknownResult, 200);
      expect(foreignResult.text).toBe(unknownResult.text);
      const upper = await api('get', probe, owner).set(
        'x-tenant-id',
        owner.tenantId.toUpperCase(),
      );
      assertStatus(upper, 403, 'ACTIVE_TENANT_REQUIRED');
      expect(withTenant).not.toHaveBeenCalled();
      assertStatus(await api('get', probe, owner), 200);
      expect(withTenant).toHaveBeenCalled();
      expect(
        new Set(withTenant.mock.calls.map(([tenantId]) => tenantId)),
      ).toEqual(new Set([owner.tenantId]));
    } finally {
      withTenant.mockRestore();
    }
  });

  it('TEST-ADM-ROLE-007 a manager covers every department of their branches and no other', async () => {
    const {
      rows: [sibling],
    } = await db.query(
      "INSERT INTO departments (tenant_id, branch_id, name, code, slug, type, status) VALUES ($1, $2, 'Night counter', 'NIGHT', 'night', 'RECEPTION', 'ACTIVE') RETURNING id",
      [owner.tenantId, owner.branchId],
    );
    try {
      const manager = await member(owner, 'MANAGER');
      const cashier = await member(owner, 'RECEPTIONIST');
      const ids = async (who: typeof manager) =>
        assertStatus(
          await api('get', '/me', who),
          200,
        ).activeContext.departments.map((d: { id: string }) => d.id);

      const managed = await ids(manager);
      expect(managed[0]).toBe(owner.departmentId);
      expect(managed).toContain(sibling.id);
      expect(managed).not.toContain(secondDepartment);
      expect(await ids(cashier)).toEqual([owner.departmentId]);

      const select = { 'x-department-id': sibling.id };
      assertStatus(await api('get', '/me', manager).set(select), 200);
      assertStatus(
        await api('get', '/branches', cashier).set(select),
        403,
        'SCOPE_FORBIDDEN',
      );
    } finally {
      await db.query('DELETE FROM departments WHERE id = $1', [sibling.id]);
    }
  });

  it('TEST-ADM-ME-001..005 exposes sorted grants, assigned scopes and safe entitlements', async () => {
    const manager = await member(owner, 'MANAGER');
    const dispatcher = await member(owner, 'DISPATCH_OFFICER');
    const body = assertStatus(await api('get', '/me', manager), 200);
    const context = body.activeContext;
    expect(context).toMatchObject({
      tenantId: owner.tenantId,
      tenantName: owner.name,
      tenantLogoUrl: null,
      tenantStatus: 'ACTIVE',
      membershipId: manager.membershipId,
      role: 'MANAGER',
      roleDetails: {
        code: 'MANAGER',
        name: expect.any(String),
        baseRoleKey: 'MANAGER',
        isSystem: true,
      },
      branches: [
        {
          id: owner.branchId,
          name: expect.any(String),
          code: expect.any(String),
          status: 'ACTIVE',
          timezone: expect.any(String),
        },
      ],
      departments: [
        {
          id: owner.departmentId,
          branchId: owner.branchId,
          name: expect.any(String),
          code: expect.any(String),
          type: expect.any(String),
          status: 'ACTIVE',
        },
        // The rest of the manager's branch follows the assigned department.
        ...Array.from({ length: 4 }, () =>
          expect.objectContaining({ branchId: owner.branchId }),
        ),
      ],
      activeBranchId: null,
      activeDepartmentId: null,
      selectorErrors: [],
      entitlements: {
        enabledModules: expect.any(Array),
        maxBranches: expect.any(Number),
        maxDepartments: expect.any(Number),
        maxStaff: expect.any(Number),
        tier: expect.any(String),
        subscriptionStatus: expect.any(String),
        isMultiBranchSupported: expect.any(Boolean),
      },
    });
    expect(context.permissions).toEqual(
      [...new Set<string>(context.permissions)].sort(),
    );
    expect(context.role).toBe(
      body.memberships.find(
        (entry: { id: string }) => entry.id === manager.membershipId,
      ).role,
    );
    const ownerContext = assertStatus(
      await api('get', '/me', owner),
      200,
    ).activeContext;
    expect(
      ownerContext.branches.map(({ id }: { id: string }) => id).sort(),
    ).toEqual([owner.branchId, secondBranch, inactiveBranch].sort());
    expect(ownerContext.departments).toContainEqual(
      expect.objectContaining({ id: inactiveDepartment, status: 'INACTIVE' }),
    );
    const dispatch = assertStatus(await api('get', '/me', dispatcher), 200);
    expect(dispatch.activeContext.permissions).not.toContain(
      'subscription:read',
    );
    expect(dispatch.activeContext.entitlements).toEqual(context.entitlements);
    assertAbsentKeys(
      dispatch,
      /^(flw.*|price.*|invoice.*|.*Amount|thresholds|credit|contactEmail|contactPhone|settings)$/i,
    );
  });

  it('TEST-ADM-ME-006 resolves 50 branches and 201 departments within the query budget', async () => {
    const fresh = await tenant();
    await db.query(
      `WITH added AS (
        INSERT INTO branches (tenant_id, name, code, timezone)
        SELECT $1, 'Fixture branch', 'FIXTURE-' || n, 'UTC' FROM generate_series(1,49) n RETURNING id
      )
      INSERT INTO departments (tenant_id, branch_id, name, code, slug, type)
      SELECT $1, id, 'Fixture department ' || n, 'DEPT-' || n, 'dept-' || n, 'PRODUCTION' FROM added CROSS JOIN generate_series(1,4) n`,
      [fresh.tenantId],
    );
    const query = vi.spyOn(Client.prototype, 'query');
    try {
      const { activeContext } = assertStatus(
        await api('get', '/me', fresh),
        200,
      );
      expect(activeContext.branches).toHaveLength(50);
      expect(activeContext.departments).toHaveLength(201);
      const statements = query.mock.calls.map(([arg]) =>
        typeof arg === 'string' ? arg : (arg as { text?: string }).text,
      );
      const selects = statements.filter(
        (sql) =>
          /^\s*(select|with)\b/i.test(sql ?? '') &&
          !/^\s*select\s+set_config\b/i.test(sql ?? ''),
      );
      expect(selects.length).toBeGreaterThan(0);
      expect(selects.length).toBeLessThanOrEqual(8);
    } finally {
      query.mockRestore();
    }
  });

  it('TEST-ADM-ME-007 serializes only membership metadata for a suspended member', async () => {
    const staff = await member(owner, 'MANAGER');
    await db.query(
      "UPDATE tenant_memberships SET status = 'SUSPENDED' WHERE id = $1",
      [staff.membershipId],
    );
    const body = assertStatus(await api('get', '/me', staff), 200);
    expect(body.activeContext).toBeNull();
    expect(body.memberships).toEqual([
      {
        id: staff.membershipId,
        tenantId: owner.tenantId,
        tenantName: owner.name,
        role: 'MANAGER',
        status: 'SUSPENDED',
      },
    ]);
  });

  it('TEST-ADM-CTX-002 keeps /me and the guard in parity over 500 generated contexts', async () => {
    const fresh = await tenant();
    const account = await identity();
    const actor = { ...account, tenantId: fresh.tenantId };
    const {
      rows: [membership],
    } = await db.query(
      "INSERT INTO tenant_memberships (tenant_id, auth_user_id, role_key, display_name, status) VALUES ($1, $2, 'OWNER', 'Parity tester', 'ACTIVE') RETURNING id",
      [fresh.tenantId, account.userId],
    );
    await db.query(
      'INSERT INTO membership_branches (tenant_id, membership_id, branch_id) VALUES ($1, $2, $3)',
      [fresh.tenantId, membership.id, fresh.branchId],
    );
    await db.query(
      'INSERT INTO membership_departments (tenant_id, membership_id, department_id) VALUES ($1, $2, $3)',
      [fresh.tenantId, membership.id, fresh.departmentId],
    );
    const makeScope = async (status: string) => {
      const {
        rows: [branch],
      } = await db.query(
        "INSERT INTO branches (tenant_id, name, code, timezone, status) VALUES ($1, $2::text, $2::text, 'UTC', $2::text::record_status) RETURNING id",
        [fresh.tenantId, status],
      );
      const {
        rows: [department],
      } = await db.query(
        "INSERT INTO departments (tenant_id, branch_id, name, code, slug, type, status) VALUES ($1, $2, 'Parity', 'PARITY', 'parity', 'PRODUCTION', $3) RETURNING id",
        [fresh.tenantId, branch.id, status],
      );
      return [branch.id as string, department.id as string];
    };
    const [unassigned, inactive] = await Promise.all([
      makeScope('ACTIVE'),
      makeScope('INACTIVE'),
    ]);
    const branches = [
      undefined,
      fresh.branchId,
      unassigned![0],
      inactive![0],
      foreign.branchId,
    ];
    const departments = [
      undefined,
      fresh.departmentId,
      unassigned![1],
      inactive![1],
      foreign.departmentId,
    ];

    let total = 0;
    for (const [tierIndex, tier] of [
      'STARTER',
      'GROWTH',
      'ENTERPRISE',
      null,
    ].entries()) {
      if (tier) {
        const enabledModules =
          tier === 'ENTERPRISE'
            ? allModules
            : allModules.filter(
                (module) =>
                  module !== 'credits' &&
                  (tier === 'GROWTH' ||
                    !['production', 'procurement'].includes(module)),
              );
        await setPlan(db, fresh.tenantId, {
          tier: tier as 'STARTER' | 'GROWTH' | 'ENTERPRISE',
          enabledModules,
        });
      } else {
        await db.query(
          'DELETE FROM tenant_subscriptions WHERE tenant_id = $1',
          [fresh.tenantId],
        );
        await db.query(
          "UPDATE tenants SET subscription_tier = 'STARTER' WHERE id = $1",
          [fresh.tenantId],
        );
      }
      for (const base of roles) {
        for (const [variant, customized, active] of [
          ['system', false, true],
          ['custom', true, true],
          ['empty', true, true],
          ['default', false, true],
          ['inactive', false, false],
        ] as const) {
          const code =
            variant === 'system'
              ? base
              : `ADM_${base}_${variant.toUpperCase()}`;
          if (variant !== 'system') {
            await db.query(
              'INSERT INTO tenant_roles (tenant_id, code, base_role_key, name, permissions_customized, status) VALUES ($1,$2,$3,$2,$4,$5) ON CONFLICT (tenant_id, code) DO NOTHING',
              [
                fresh.tenantId,
                code,
                base,
                customized,
                active ? 'ACTIVE' : 'INACTIVE',
              ],
            );
            if (variant === 'custom')
              await db.query(
                "INSERT INTO role_permissions (tenant_id, role_key, permission_key) VALUES ($1, $2, 'items:read') ON CONFLICT DO NOTHING",
                [fresh.tenantId, code],
              );
          }
          await db.query(
            'UPDATE tenant_memberships SET role_key = $1 WHERE id = $2',
            [code, membership.id],
          );
          for (const [selectorIndex, branch] of branches.entries()) {
            const department =
              departments[
                (selectorIndex + tierIndex + roles.indexOf(base)) %
                  departments.length
              ];
            const headers: Record<string, string> = {};
            if (branch) headers['x-branch-id'] = branch;
            if (department) headers['x-department-id'] = department;
            const [guardResponse, meResponse] = await Promise.all([
              api('get', probe, actor).set(headers),
              api('get', '/me', actor).set(headers),
            ]);
            const me = assertStatus(meResponse, 200).activeContext;
            const caseName = `${tier}/${code}/branch=${branch}/department=${department}`;
            if (guardResponse.status === 200) {
              const guarded = guardResponse.body;
              expect(me.selectorErrors, caseName).toEqual([]);
              expect(new Set(me.permissions), caseName).toEqual(
                new Set(guarded.permissions),
              );
              expect(
                new Set(me.branches.map(({ id }: { id: string }) => id)),
                caseName,
              ).toEqual(new Set(guarded.branchIds));
              expect(
                new Set(me.departments.map(({ id }: { id: string }) => id)),
                caseName,
              ).toEqual(new Set(guarded.departmentIds));
              expect(me.activeBranchId, caseName).toBe(
                guarded.activeBranchId ?? null,
              );
              expect(me.activeDepartmentId, caseName).toBe(
                guarded.activeDepartmentId ?? null,
              );
              if (variant === 'empty' || variant === 'inactive')
                expect(me.permissions, caseName).toEqual([]);
            } else {
              assertStatus(guardResponse, 403, 'SCOPE_FORBIDDEN');
              expect(me.selectorErrors.length, caseName).toBeGreaterThan(0);
              for (const error of me.selectorErrors) {
                expect(error.code, caseName).toBe('SCOPE_FORBIDDEN');
                expect(
                  me[
                    error.selector === 'branch'
                      ? 'activeBranchId'
                      : 'activeDepartmentId'
                  ],
                  caseName,
                ).toBeNull();
              }
            }
            total++;
          }
        }
      }
    }
    expect(total).toBe(500);
  }, 120_000);
});
