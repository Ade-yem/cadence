import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TenantScopeGuard } from './tenant-scope.guard.js';
import type { Database } from '../../database/database.types.js';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS } from '../../access-control/permissions.js';
import { PermissionResolutionService } from '../../access-control/permission-resolution.service.js';

describe('TenantScopeGuard - Department Scope & Inactive Department Check', () => {
  let guard: TenantScopeGuard;
  let mockDb: any;

  const tenantId = 'tenant-111';
  const userId = 'user-111';
  const activeDeptId = 'dept-active-1';
  const inactiveDeptId = 'dept-inactive-2';

  const createMockContext = (
    headers: Record<string, string>,
  ): ExecutionContext => {
    const request = {
      headers,
      user: { id: userId },
      id: 'req-1',
    };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Test Coverage: blocks active operations when x-department-id points to an INACTIVE department', async () => {
    const mockMembership = {
      id: 'membership-1',
      tenantId,
      authUserId: userId,
      roleKey: 'MANAGER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) {
              // Membership query
              return { orderBy: () => Promise.resolve([mockMembership]) };
            }
            if (queryCount === 2) {
              // Tenant status query
              return Promise.resolve([{ id: tenantId, status: 'ACTIVE' }]);
            }
            if (queryCount === 3) {
              // Branch rows
              return Promise.resolve([{ branchId: 'branch-1' }]);
            }
            if (queryCount === 4) {
              // Department rows (membership has inactiveDeptId assigned previously)
              return Promise.resolve([{ departmentId: inactiveDeptId }]);
            }
            if (queryCount === 5) {
              // Department record lookup: status is INACTIVE
              return Promise.resolve([
                {
                  id: inactiveDeptId,
                  tenantId,
                  status: 'INACTIVE',
                  name: 'Closed Store',
                },
              ]);
            }
            // Role permissions
            return Promise.resolve([]);
          }),
        }),
      }),
    } as unknown as Database;

    guard = new TenantScopeGuard(mockDb, new PermissionResolutionService(mockDb));
    const context = createMockContext({
      'x-tenant-id': tenantId,
      'x-department-id': inactiveDeptId,
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('AC-4: blocks x-department-id if department belongs to a different tenant', async () => {
    const mockMembership = {
      id: 'membership-1',
      tenantId,
      authUserId: userId,
      roleKey: 'OWNER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) {
              return { orderBy: () => Promise.resolve([mockMembership]) };
            }
            if (queryCount === 2) {
              return Promise.resolve([{ id: tenantId, status: 'ACTIVE' }]);
            }
            if (queryCount === 3) {
              return Promise.resolve([{ branchId: 'branch-1' }]);
            }
            if (queryCount === 4) {
              return Promise.resolve([]);
            }
            if (queryCount === 5) {
              // Department lookup for tenantId returns empty (belongs to another tenant)
              return Promise.resolve([]);
            }
            return Promise.resolve([]);
          }),
        }),
      }),
    } as unknown as Database;

    guard = new TenantScopeGuard(mockDb, new PermissionResolutionService(mockDb));
    const context = createMockContext({
      'x-tenant-id': tenantId,
      'x-department-id': 'foreign-dept-id',
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('AC-3: allows active operation when x-department-id points to an ACTIVE department in scope', async () => {
    const mockMembership = {
      id: 'membership-1',
      tenantId,
      authUserId: userId,
      roleKey: 'OWNER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) {
              return { orderBy: () => Promise.resolve([mockMembership]) };
            }
            if (queryCount === 2) {
              return Promise.resolve([{ id: tenantId, status: 'ACTIVE' }]);
            }
            if (queryCount === 3) {
              return Promise.resolve([{ branchId: 'branch-1' }]);
            }
            if (queryCount === 4) {
              return Promise.resolve([{ departmentId: activeDeptId }]);
            }
            if (queryCount === 5) {
              // Department lookup: ACTIVE
              return Promise.resolve([
                {
                  id: activeDeptId,
                  tenantId,
                  status: 'ACTIVE',
                  name: 'Reception',
                },
              ]);
            }
            return Promise.resolve([]);
          }),
        }),
      }),
    } as unknown as Database;

    const mockResolution = {
      resolveRolePermissions: vi
        .fn()
        .mockResolvedValue(new Set(DEFAULT_ROLE_PERMISSIONS.MANAGER)),
    } as unknown as PermissionResolutionService;

    guard = new TenantScopeGuard(mockDb, mockResolution);
    const context = createMockContext({
      'x-tenant-id': tenantId,
      'x-department-id': activeDeptId,
    });

    const canActivate = await guard.canActivate(context);
    expect(canActivate).toBe(true);

    const req = context.switchToHttp().getRequest() as any;
    expect(req.actorContext.activeDepartmentId).toBe(activeDeptId);
  });

  it('TEST-SUB-E2E-006: blocks mutating operational requests when tenant status is SUSPENDED', async () => {
    const mockMembership = {
      id: 'membership-1',
      tenantId,
      authUserId: userId,
      roleKey: 'OWNER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) {
              return { orderBy: () => Promise.resolve([mockMembership]) };
            }
            if (queryCount === 2) {
              // Tenant is SUSPENDED!
              return Promise.resolve([{ id: tenantId, status: 'SUSPENDED' }]);
            }
            return Promise.resolve([]);
          }),
        }),
      }),
    } as unknown as Database;

    const mockResolution = {
      resolveRolePermissions: vi
        .fn()
        .mockResolvedValue(new Set(DEFAULT_ROLE_PERMISSIONS.OWNER)),
    } as unknown as PermissionResolutionService;

    guard = new TenantScopeGuard(mockDb, mockResolution);

    // 1. Mutating operational request (e.g. POST /items) -> must throw
    const mutatingContext = {
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-tenant-id': tenantId },
          user: { id: userId },
          method: 'POST',
          url: '/items',
          id: 'req-1',
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(mutatingContext)).rejects.toThrow(
      ForbiddenException,
    );

    // 2. Subscription recovery request (e.g. POST /subscriptions/checkout) -> must be allowed
    queryCount = 0;
    const recoveryContext = {
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-tenant-id': tenantId },
          user: { id: userId },
          method: 'POST',
          url: '/subscriptions/checkout',
          id: 'req-2',
        }),
      }),
    } as unknown as ExecutionContext;

    const allowed = await guard.canActivate(recoveryContext);
    expect(allowed).toBe(true);
  });

  it('TEST-DOF-SEC-004: rejects x-department-id pointing to an INACTIVE department with 403 SCOPE_FORBIDDEN', async () => {
    const mockMembership = {
      id: 'membership-1',
      tenantId,
      authUserId: userId,
      roleKey: 'MANAGER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) return { orderBy: () => Promise.resolve([mockMembership]) };
            if (queryCount === 2) return Promise.resolve([{ id: tenantId, status: 'ACTIVE' }]);
            if (queryCount === 3) return Promise.resolve([{ branchId: 'branch-1' }]);
            if (queryCount === 4) return Promise.resolve([{ departmentId: inactiveDeptId }]);
            if (queryCount === 5) {
              return Promise.resolve([
                { id: inactiveDeptId, tenantId, status: 'INACTIVE', name: 'Old Bakery' },
              ]);
            }
            return Promise.resolve([]);
          }),
        }),
      }),
    } as unknown as Database;

    guard = new TenantScopeGuard(mockDb, new PermissionResolutionService(mockDb));
    const context = createMockContext({
      'x-tenant-id': tenantId,
      'x-department-id': inactiveDeptId,
    });

    try {
      await guard.canActivate(context);
      expect.unreachable('Expected ForbiddenException');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'SCOPE_FORBIDDEN',
      });
    }
  });

  it('TEST-SEC-ROLE-008: resolves custom/cloned role permissions via PermissionResolutionService and attaches them to actorContext', async () => {
    const customMembership = {
      id: 'membership-custom',
      tenantId,
      authUserId: userId,
      roleKey: 'LEAD_BAKER',
      status: 'ACTIVE',
    };

    let queryCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            queryCount++;
            if (queryCount === 1) return { orderBy: () => Promise.resolve([customMembership]) };
            if (queryCount === 2) return Promise.resolve([{ id: tenantId, status: 'ACTIVE' }]);
            if (queryCount === 3) return Promise.resolve([{ branchId: 'branch-1' }]);
            return Promise.resolve([{ departmentId: activeDeptId }]);
          }),
        }),
      }),
    } as unknown as Database;

    const mockResolution = {
      resolveRolePermissions: vi
        .fn()
        .mockResolvedValue(
          new Set([
            PERMISSION_KEYS.PRODUCTION_READ,
            PERMISSION_KEYS.PRODUCTION_CREATE,
          ]),
        ),
    } as unknown as PermissionResolutionService;

    guard = new TenantScopeGuard(mockDb, mockResolution);
    const context = createMockContext({ 'x-tenant-id': tenantId });

    const allowed = await guard.canActivate(context);
    expect(allowed).toBe(true);
    const req = context.switchToHttp().getRequest<{ actorContext?: { permissions: Set<string> } }>();
    expect(Array.from(req.actorContext!.permissions)).toEqual([
      PERMISSION_KEYS.PRODUCTION_READ,
      PERMISSION_KEYS.PRODUCTION_CREATE,
    ]);
    expect(mockResolution.resolveRolePermissions).toHaveBeenCalledWith(
      tenantId,
      'LEAD_BAKER',
    );
  });
});
