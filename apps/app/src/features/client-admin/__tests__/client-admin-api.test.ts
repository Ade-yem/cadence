/**
 * @file Unit tests for Client Admin API service contracts, tenant scoping, and error classification.
 */

import { describe, it, expect, vi } from 'vitest';
import { ApiError, type ApiClient } from '../../api/http';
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
  classifyClientAdminError,
} from '../services/client-admin-api';

function createMockApi(responder: (path: string, options?: unknown) => unknown): ApiClient {
  return {
    request: vi.fn(async (path, options) => responder(path, options)),
  };
}

describe('client-admin-api', () => {
  const tenantId = 'tenant-uuid-123';

  it('forwards tenantId on branch listing and maps backend branch records', async () => {
    const api = createMockApi(() => [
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
    ]);

    const result = await fetchBranches(api, tenantId);

    expect(api.request).toHaveBeenCalledWith('/api/v1/branches', { scope: { tenantId } });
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
    const api = createMockApi(() => [{ invalidField: true }]);
    await expect(fetchBranches(api, tenantId)).rejects.toThrow();
  });

  it('fetches, creates, and updates departments scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path === '/api/v1/departments' && !opts?.method) {
        return [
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
        ];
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

  it('fetches, creates, updates status, and removes staff scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path === '/api/v1/staff' && !opts?.method) {
        return [
          {
            membershipId: 'mem-1',
            userId: 'usr-1',
            fullName: 'Adaeze Okonkwo',
            email: 'adaeze@bakery.ng',
            roleKey: 'MANAGER',
            roleName: 'Manager',
            departmentIds: ['dept-1'],
            branchIds: ['br-1'],
            status: 'ACTIVE',
          },
        ];
      }
      if (path === '/api/v1/staff' && opts?.method === 'POST') {
        return {
          membershipId: 'mem-2',
          userId: 'usr-2',
          fullName: 'Chidi Obi',
          email: 'chidi@bakery.ng',
          roleKey: 'CASHIER',
          status: 'ACTIVE',
        };
      }
      return { ok: true };
    });

    const staff = await fetchStaff(api, tenantId);
    expect(staff[0]).toMatchObject({
      id: 'mem-1',
      fullName: 'Adaeze Okonkwo',
      roleId: 'MANAGER',
      status: 'active',
    });

    await createStaff(api, tenantId, {
      userId: 'usr-2',
      roleKey: 'CASHIER',
      branchIds: ['br-1'],
      departmentIds: ['dept-1'],
    });
    expect(api.request).toHaveBeenCalledWith('/api/v1/staff', {
      method: 'POST',
      scope: { tenantId },
      body: {
        userId: 'usr-2',
        roleKey: 'CASHIER',
        branchIds: ['br-1'],
        departmentIds: ['dept-1'],
      },
    });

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

  it('fetches and creates roles scoped to tenantId', async () => {
    const api = createMockApi((path, options) => {
      const opts = options as { method?: string } | undefined;
      if (path === '/api/v1/roles' && !opts?.method) {
        return [
          {
            id: 'role-1',
            tenantId,
            code: 'OWNER',
            name: 'Owner',
            description: 'Full access',
            isSystem: true,
            permissions: ['tenant:read', 'branches:read'],
          },
        ];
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
    const api = createMockApi(() => [
      {
        id: 'evt-1',
        action: 'role:create',
        subjectType: 'role',
        actorName: 'Adaeze',
        summary: { name: 'Supervisor', permissionCount: 3, nested: { x: 1 } },
        createdAt: '2026-03-01T10:00:00.000Z',
      },
    ]);

    const events = await fetchAuditEvents(api, tenantId, 25);
    expect(api.request).toHaveBeenCalledWith('/api/v1/audit-events?limit=25', { scope: { tenantId } });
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
    const api = createMockApi(() => [
      { id: 'evt-2', action: 'tenant:onboard', subjectType: 'tenant', actorName: null, summary: {}, createdAt: '2026-03-01T10:00:00.000Z' },
    ]);

    const [event] = await fetchAuditEvents(api, tenantId);
    expect(event.actorName).toBeNull();
  });

  it('classifies 401, 403, and 5xx errors safely', () => {
    expect(classifyClientAdminError(new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'))).toBe('unauthorized');
    expect(classifyClientAdminError(new ApiError(403, 'FORBIDDEN', 'Forbidden'))).toBe('forbidden');
    expect(classifyClientAdminError(new ApiError(500, 'INTERNAL_ERROR', 'Server error'))).toBe('error');
  });
});
