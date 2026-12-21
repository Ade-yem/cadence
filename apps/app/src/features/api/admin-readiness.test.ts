import { describe, expect, it, vi } from 'vitest';
import { createAuthClient } from '@repo/ui/api/auth-client';
import * as contracts from '@repo/ui/api/contracts';
import type { ApiClient } from '@repo/ui/api/http';

const user = { id: 'adm-user', email: 'staff@cadence.test', name: 'Readiness Staff' };
const scope = { tenantId: 'adm-tenant', branchId: 'adm-branch', departmentId: 'adm-department' };
const activeContext = {
  tenantId: scope.tenantId,
  membershipId: 'adm-member',
  tenantName: 'Readiness Bakery',
  tenantLogoUrl: 'https://cadence.test/bakery.png',
  tenantStatus: 'ACTIVE',
  role: 'NIGHT_BAKER',
  roleDetails: {
    code: 'NIGHT_BAKER',
    name: 'Night Baker',
    baseRoleKey: 'PRODUCTION_SUPERVISOR',
    isSystem: false,
  },
  permissions: ['branches:read', 'departments:read', 'production:read'],
  branches: [
    {
      id: scope.branchId,
      name: 'Branch',
      code: 'BRANCH',
      status: 'ACTIVE',
      timezone: 'Africa/Lagos',
    },
  ],
  departments: [
    {
      id: scope.departmentId,
      branchId: scope.branchId,
      name: 'Production',
      code: 'PROD',
      type: 'PRODUCTION',
      status: 'ACTIVE',
    },
  ],
  activeBranchId: null,
  activeDepartmentId: null,
  selectorErrors: [],
  entitlements: {
    planCode: 'GROWTH_MONTHLY',
    tier: 'GROWTH',
    subscriptionStatus: 'ACTIVE',
    enabledModules: ['production', 'inventory'],
    maxBranches: 3,
    maxDepartments: 15,
    maxStaff: 20,
    isMultiBranchSupported: true,
  },
};
const response = {
  user,
  memberships: [
    {
      id: 'adm-member',
      tenantId: scope.tenantId,
      tenantName: 'Readiness Bakery',
      role: 'NIGHT_BAKER',
      status: 'ACTIVE',
    },
  ],
  activeContext,
};

describe('Tenant admin readiness client contracts', () => {
  it('preserves validated selector and entitlement data from /me', () => {
    expect(contracts.parseIdentity(response).activeContext).toMatchObject(activeContext);
  });

  it.each([
    { role: 'FORGED_ROLE' },
    { branches: { id: scope.branchId } },
    { entitlements: { ...activeContext.entitlements, enabledModules: ['unknown-module'] } },
    { selectorErrors: ['SCOPE_FORBIDDEN'] },
  ])('rejects a malformed /me context %#', (patch) => {
    expect(() =>
      contracts.parseIdentity({ ...response, activeContext: { ...activeContext, ...patch } })
    ).toThrow(expect.objectContaining({ code: 'INVALID_RESPONSE' }));
  });

  it('TEST-ADM-PAGE-009 accepts a valid envelope and rejects malformed pages', () => {
    const { parseOffsetPage } = contracts as typeof contracts & {
      parseOffsetPage?: (value: unknown, parseRow: (row: unknown) => unknown) => unknown;
    };
    expect(parseOffsetPage).toBeTypeOf('function');
    const data = [{ id: 'row' }];
    const page = { page: 1, pageSize: 25, totalPages: 1, totalRecords: 1 };
    const parseRow = (row: unknown) => ({ id: contracts.text(contracts.record(row).id) });
    expect(parseOffsetPage!({ data, page }, parseRow)).toEqual({ data, page });
    for (const bad of [data, { data }, { data, page: { ...page, totalRecords: -1 } }]) {
      expect(() => parseOffsetPage!(bad, parseRow)).toThrow(
        expect.objectContaining({ code: 'INVALID_RESPONSE' })
      );
    }
  });
});

describe('TEST-ADM-X-005 client workspace bootstrap', () => {
  const storageKey = 'cadence:workspace-selection:v1';

  function setup(selected = false) {
    const items = new Map<string, string>();
    if (selected) items.set(storageKey, JSON.stringify({ ...scope, userId: user.id }));
    const request = vi.fn<ApiClient['request']>(async (path, options) => {
      if (path === '/api/auth/get-session')
        return {
          user,
          session: { userId: user.id, expiresAt: new Date(Date.now() + 60_000).toISOString() },
        };
      if (path === '/api/v1/me') {
        if (options?.scope?.branchId)
          return {
            ...response,
            activeContext: {
              ...activeContext,
              selectorErrors: [
                { selector: 'branch', code: 'SCOPE_FORBIDDEN', message: 'Branch inactive' },
              ],
            },
          };
        return response;
      }
      throw new Error(`Unexpected bootstrap request ${path}`);
    });
    const client = createAuthClient(
      { request },
      {
        getItem: (key) => items.get(key) ?? null,
        setItem: (key, value) => void items.set(key, value),
        removeItem: (key) => void items.delete(key),
      }
    );
    return { client, request, items };
  }

  it('builds selectors and maps enabled modules without separate list requests', async () => {
    const { client, request } = setup();
    const session = await client.getSession();
    expect(session).toMatchObject({
      enabledModules: ['production', 'inventory'],
      subscriptionStatus: 'ACTIVE',
    });
    const choices = await client.workspaces?.();
    expect(choices).toEqual([
      expect.objectContaining({
        branchId: scope.branchId,
        departments: [expect.objectContaining({ id: scope.departmentId })],
      }),
    ]);
    expect(request.mock.calls.map(([path]) => path)).not.toContain('/api/v1/branches');
    expect(request.mock.calls.map(([path]) => path)).not.toContain('/api/v1/departments');
  });

  it('clears the saved workspace selection after a selector error from /me', async () => {
    const { client, request, items } = setup(true);
    expect(await client.getSession()).toMatchObject({ branchId: '', department: null });
    expect(
      request.mock.calls.some(
        ([path, options]) => path === '/api/v1/me' && options?.scope?.branchId === scope.branchId
      )
    ).toBe(true);
    expect(items.has(storageKey)).toBe(false);
  });
});
