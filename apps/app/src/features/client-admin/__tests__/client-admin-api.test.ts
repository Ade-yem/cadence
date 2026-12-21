/**
 * @file Unit tests for Client Admin API service contracts, tenant scoping, and error classification.
 */

import { describe, it, expect, vi } from 'vitest';
import fixtures from '../../../test-fixtures/api-responses.json';
import { ApiError, type ApiClient } from '@repo/ui/api/http';
import {
  fetchBranches,
  createBranch,
  fetchDepartments,
  createDepartment,
  updateDepartment,
  fetchStaff,
  createStaff,
  updateStaffStatus,
  removeStaff,
  fetchRoles,
  createRole,
  fetchSubscription,
  fetchAuditEvents,
  fetchAuditEventsPage,
  fetchBranchesPage,
  fetchDepartmentsPage,
  fetchStaffPage,
  fetchRolesPage,
  classifyClientAdminError,
} from '../services/client-admin-api';

function createMockApi(responder: (path: string, options?: unknown) => unknown): ApiClient {
  return {
    request: vi.fn(async (path, options) => responder(path, options)),
  };
}

function pageOf(data: unknown[], n = 1, totalPages = 1) {
  return { data, page: { page: n, pageSize: 100, totalRecords: data.length, totalPages } };
}

describe('client-admin-api', () => {
  const tenantId = 'tenant-uuid-123';

  it('forwards tenantId on branch listing and maps backend branch records', async () => {
    const api = createMockApi(() =>
      pageOf([
        {
          id: 'br-1',
          tenantId,
          name: 'Main Bakery',
          code: 'MAIN',
          timezone: 'Africa/Lagos',
          status: 'ACTIVE',
          createdAt: '2026-01-10T00:00:00.000Z',
          updatedAt: '2026-01-10T00:00:00.000Z',
        },
      ])
    );

    const result = await fetchBranches(api, tenantId);

    expect(api.request).toHaveBeenCalledWith('/api/v1/branches?page=1&pageSize=100', {
      scope: { tenantId },
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'br-1',
      businessId: tenantId,
      name: 'Main Bakery',
      code: 'MAIN',
      status: 'active',
    });
  });

  it('sends POST /api/v1/branches with validated create payload', async () => {
    const api = createMockApi(() => ({
      id: 'br-2',
      tenantId,
      name: 'Ikeja Hub',
      code: 'IKJ1',
      timezone: 'Africa/Lagos',
      status: 'ACTIVE',
      createdAt: '2026-02-01T00:00:00.000Z',
    }));

    const created = await createBranch(api, tenantId, {
      name: 'Ikeja Hub',
      code: 'IKJ1',
      timezone: 'Africa/Lagos',
    });

    expect(api.request).toHaveBeenCalledWith('/api/v1/branches', {
      method: 'POST',
      scope: { tenantId },
      body: { name: 'Ikeja Hub', code: 'IKJ1', timezone: 'Africa/Lagos' },
    });
    expect(created.code).toBe('IKJ1');
  });

  it('throws on malformed branch payload instead of returning fallback data', async () => {
    const api = createMockApi(() => pageOf([{ invalidField: true }]));
    await expect(fetchBranches(api, tenantId)).rejects.toThrow();
  });

  it('fetches, creates, and updates departments scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path.startsWith('/api/v1/departments?') && !opts?.method) {
        return pageOf([
          {
            id: 'dept-1',
            tenantId,
            branchId: 'br-1',
            name: 'Production',
            code: 'PROD',
            type: 'PRODUCTION',
            description: 'Baking floor',
            status: 'ACTIVE',
          },
        ]);
      }
      if (path === '/api/v1/departments' && opts?.method === 'POST') {
        return {
          id: 'dept-2',
          tenantId,
          branchId: 'br-1',
          name: 'Dispatch',
          code: 'DISP',
          type: 'DISPATCH',
          status: 'ACTIVE',
        };
      }
      return {
        id: 'dept-1',
        tenantId,
        branchId: 'br-1',
        name: 'Production Floor',
        code: 'PROD',
        type: 'PRODUCTION',
        status: 'INACTIVE',
      };
    });

    const list = await fetchDepartments(api, tenantId);
    expect(list[0].name).toBe('Production');

    const created = await createDepartment(api, tenantId, {
      branchId: 'br-1',
      name: 'Dispatch',
      code: 'DISP',
      type: 'DISPATCH',
    });
    expect(created.id).toBe('dept-2');

    const updated = await updateDepartment(api, tenantId, 'dept-1', {
      name: 'Production Floor',
      status: 'INACTIVE',
    });
    expect(updated.status).toBe('inactive');
  });

  it('fetches, invites, updates status, and removes staff scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path.startsWith('/api/v1/staff?') && !opts?.method) return fixtures.staff;
      if (path === '/api/v1/staff' && opts?.method === 'POST') return fixtures.invitations.data[0];
      return { ok: true };
    });

    const staff = await fetchStaff(api, fixtures.staff.data[0]!.tenantId);
    expect(staff[0]).toMatchObject({
      id: fixtures.staff.data[0]!.id,
      fullName: 'Readiness Tester',
      roleId: 'OWNER',
      status: 'active',
      branchId: fixtures.staff.data[0]!.branchIds[0],
    });

    await createStaff(
      api,
      tenantId,
      {
        email: '  Chidi@Bakery.NG ',
        displayName: ' Chidi Obi ',
        roleKey: 'RECEPTIONIST',
        branchIds: ['br-1'],
        departmentIds: ['dept-1'],
      },
      'key-1'
    );
    expect(api.request).toHaveBeenCalledWith('/api/v1/staff', {
      method: 'POST',
      scope: { tenantId },
      idempotencyKey: 'key-1',
      body: {
        email: 'chidi@bakery.ng',
        displayName: 'Chidi Obi',
        roleKey: 'RECEPTIONIST',
        branchIds: ['br-1'],
        departmentIds: ['dept-1'],
      },
    });
    const body = (api.request as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1].body;
    expect(Object.keys(body)).not.toContain('userId');
    expect(Object.keys(body)).not.toContain('authUserId');

    await updateStaffStatus(api, tenantId, 'mem-1', 'INACTIVE');
    expect(api.request).toHaveBeenCalledWith('/api/v1/staff/mem-1/status', {
      method: 'PATCH',
      scope: { tenantId },
      body: { status: 'INACTIVE' },
    });

    await removeStaff(api, tenantId, 'mem-1');
    expect(api.request).toHaveBeenCalledWith('/api/v1/staff/mem-1', {
      method: 'DELETE',
      scope: { tenantId },
    });
  });

  it('maps branch and department scopes from staff rows', async () => {
    const api = createMockApi(() =>
      pageOf([{ ...fixtures.staff.data[0], branchIds: ['br-9'], departmentIds: ['dep-9'] }])
    );
    const [member] = await fetchStaff(api, tenantId);
    expect(member).toMatchObject({ branchId: 'br-9', departmentId: 'dep-9' });
  });

  it('rejects a bare array for every list, which the API no longer returns', async () => {
    const api = createMockApi(() => []);
    for (const fetcher of [fetchBranches, fetchDepartments, fetchStaff, fetchRoles]) {
      await expect(fetcher(api, tenantId)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    }
    await expect(fetchAuditEvents(api, tenantId)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('fetches and creates roles scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path.startsWith('/api/v1/roles?') && !opts?.method) {
        return pageOf([
          {
            id: 'role-1',
            tenantId,
            code: 'OWNER',
            name: 'Owner',
            description: 'Full access',
            isSystem: true,
            permissions: ['tenant:read', 'branches:read'],
          },
        ]);
      }
      return {
        id: 'role-2',
        tenantId,
        code: 'LEAD_BAKER',
        name: 'Lead Baker',
        description: 'Supervises ovens',
        isSystem: false,
        permissions: ['departments:read'],
      };
    });

    const roles = await fetchRoles(api, tenantId);
    expect(roles[0]).toMatchObject({ id: 'role-1', code: 'OWNER', isSystem: true });

    const created = await createRole(api, tenantId, {
      code: 'LEAD_BAKER',
      name: 'Lead Baker',
      baseRoleKey: 'PRODUCTION_SUPERVISOR',
      description: 'Supervises ovens',
      permissions: ['departments:read'],
    });
    expect(created.code).toBe('LEAD_BAKER');
  });

  it('fetches current subscription and returns null on 404 without throwing', async () => {
    const api = createMockApi(() => {
      throw new ApiError(404, 'NOT_FOUND', 'No active subscription found.');
    });

    const sub = await fetchSubscription(api, tenantId);
    expect(sub).toBeNull();
  });

  it('propagates 401/403 errors when fetching subscription', async () => {
    const api = createMockApi(() => {
      throw new ApiError(403, 'FORBIDDEN', 'Missing subscription:read permission.');
    });

    await expect(fetchSubscription(api, tenantId)).rejects.toThrow(ApiError);
  });

  it('TEST-ODX-CLI-API-001: parses the safe audit DTO into activity records', async () => {
    const api = createMockApi(() => ({
      page: { limit: 25, nextCursor: null },
      data: [
        {
          id: 'evt-1',
          action: 'role:create',
          subjectType: 'role',
          actorName: 'Adaeze',
          summary: { name: 'Supervisor', permissionCount: 3, nested: { x: 1 } },
          createdAt: '2026-03-01T10:00:00.000Z',
        },
      ],
    }));

    const events = await fetchAuditEvents(api, tenantId, 25);
    expect(api.request).toHaveBeenCalledWith('/api/v1/audit-events?limit=25', {
      scope: { tenantId },
    });
    expect(events).toEqual([
      {
        id: 'evt-1',
        businessId: tenantId,
        action: 'role:create',
        subjectType: 'role',
        actorName: 'Adaeze',
        summary: { name: 'Supervisor', permissionCount: 3 },
        timestamp: '2026-03-01T10:00:00.000Z',
      },
    ]);
  });

  it('TEST-ODX-CLI-API-002: keeps a missing actor as null instead of inventing one', async () => {
    const api = createMockApi(() => ({
      page: { limit: 50, nextCursor: null },
      data: [
        {
          id: 'evt-2',
          action: 'tenant:onboard',
          subjectType: 'tenant',
          actorName: null,
          summary: {},
          createdAt: '2026-03-01T10:00:00.000Z',
        },
      ],
    }));

    const [event] = await fetchAuditEvents(api, tenantId);
    expect(event.actorName).toBeNull();
  });

  it('classifies 401, 403, and 5xx errors safely', () => {
    expect(classifyClientAdminError(new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'))).toBe(
      'unauthorized'
    );
    expect(classifyClientAdminError(new ApiError(403, 'FORBIDDEN', 'Forbidden'))).toBe('forbidden');
    expect(classifyClientAdminError(new ApiError(500, 'INTERNAL_ERROR', 'Server error'))).toBe(
      'error'
    );
  });
});

describe('TEST-OPW-CA-001/003 server-driven list queries', () => {
  const tenantId = 'tenant-uuid-123';
  const empty = { data: [], page: { page: 2, pageSize: 10, totalRecords: 25, totalPages: 3 } };

  it.each([
    ['branches', fetchBranchesPage],
    ['departments', fetchDepartmentsPage],
    ['staff', fetchStaffPage],
    ['roles', fetchRolesPage],
  ] as const)(
    'sends page, size, search and status for %s and returns server totals',
    async (name, fetcher) => {
      const api = createMockApi(() => empty);
      const result = await fetcher(api, tenantId, {
        page: 2,
        pageSize: 10,
        search: ' oven & co ',
        status: 'ACTIVE',
      });
      expect(api.request).toHaveBeenCalledWith(
        `/api/v1/${name}?page=2&pageSize=10&search=oven+%26+co&status=ACTIVE`,
        { scope: { tenantId } }
      );
      expect(result.page).toEqual(empty.page);
    }
  );

  it('omits empty search and status', async () => {
    const api = createMockApi(() => empty);
    await fetchBranchesPage(api, tenantId, {
      page: 1,
      pageSize: 10,
      search: '   ',
      status: undefined,
    });
    expect(api.request).toHaveBeenCalledWith('/api/v1/branches?page=1&pageSize=10', {
      scope: { tenantId },
    });
  });

  it('truncates search to the 100 characters the API accepts', async () => {
    const api = createMockApi(() => empty);
    await fetchBranchesPage(api, tenantId, { page: 1, pageSize: 10, search: 'a'.repeat(140) });
    const path = (api.request as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(new URLSearchParams(path.split('?')[1]).get('search')).toHaveLength(100);
  });

  it('sends the role type filter', async () => {
    const api = createMockApi(() => empty);
    await fetchRolesPage(api, tenantId, { page: 1, pageSize: 10, type: 'custom' });
    expect(api.request).toHaveBeenCalledWith('/api/v1/roles?page=1&pageSize=10&type=custom', {
      scope: { tenantId },
    });
  });

  it('requests the next audit page with the opaque cursor', async () => {
    const api = createMockApi(() => fixtures.auditEvents);
    const result = await fetchAuditEventsPage(api, tenantId, { limit: 2, cursor: 'a+b/=' });
    expect(api.request).toHaveBeenCalledWith('/api/v1/audit-events?limit=2&cursor=a%2Bb%2F%3D', {
      scope: { tenantId },
    });
    expect(result.nextCursor).toBe(fixtures.auditEvents.page.nextCursor);
  });
});

describe('TEST-OPW-CA-005 subscription', () => {
  const tenantId = 'tenant-uuid-123';
  const base = fixtures.subscription;
  const snapshot = async (patch: Record<string, unknown>) =>
    fetchSubscription(
      createMockApi(() => ({ ...base, ...patch })),
      tenantId
    );

  it('reads limits, modules and usage from the server', async () => {
    const result = await snapshot({});
    expect(result).toMatchObject({
      tier: 'ENTERPRISE',
      status: 'active',
      maxBranches: 100,
      maxDepartments: 100,
      maxStaff: 100,
      enabledModules: fixtures.subscription.entitlements.enabledModules,
      isMultiBranchSupported: true,
      usage: fixtures.subscription.usage,
    });
  });

  it.each([
    ['TRIALING', 'trialing'],
    ['ACTIVE', 'active'],
    ['PAST_DUE', 'past_due'],
    ['SUSPENDED', 'suspended'],
    ['CANCELED', 'canceled'],
    ['CANCELLED', 'canceled'],
    ['FOO', 'unknown'],
    ['', 'unknown'],
  ])('maps status %s to %s', async (raw, mapped) => {
    expect((await snapshot({ status: raw }))?.status).toBe(mapped);
  });

  it('does not invent limits or modules when the server sends no entitlements', async () => {
    const result = await snapshot({ entitlements: undefined, usage: undefined });
    expect(result).toMatchObject({
      maxBranches: null,
      maxDepartments: null,
      maxStaff: null,
      enabledModules: null,
      isMultiBranchSupported: null,
      usage: undefined,
    });
  });

  it('keeps zero limits and an empty module list as real values', async () => {
    const result = await snapshot({
      entitlements: { ...base.entitlements, maxBranches: 0, enabledModules: [] },
    });
    expect(result?.maxBranches).toBe(0);
    expect(result?.enabledModules).toEqual([]);
  });

  it.each([
    ['unknown module keys', { ...base.entitlements, enabledModules: ['nope'] }],
    ['a negative limit', { ...base.entitlements, maxStaff: -1 }],
    ['a string limit', { ...base.entitlements, maxStaff: '5' }],
  ])('rejects %s', async (_n, entitlements) => {
    await expect(snapshot({ entitlements })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});
