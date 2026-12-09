import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { MeController } from './me.controller.js';
import type { AccessContextResolver } from '../access-control/access-context.resolver.js';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { FALLBACK_ENTITLEMENTS } from '../subscriptions/entitlements.js';

describe('MeController', () => {
  const user = {
    id: 'user-1',
    email: 'staff@cadence.test',
    name: 'Staff User',
  };

  it('TEST-AUTH-BE-003: returns empty memberships and activeContext null for un-onboarded user', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [],
        activeContext: null,
      }),
    } as unknown as AccessContextResolver;
    const controller = new MeController(resolver);

    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result).toEqual({
      user,
      memberships: [],
      activeContext: null,
    });
  });

  it('TEST-ADM-ME-001: serializes AccessContextResolver output into MeActiveContextDto', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [
          {
            id: 'mem-1',
            tenantId: 'tenant-1',
            tenantName: 'Grand Flourish Bakery',
            roleKey: 'MANAGER',
            status: 'ACTIVE',
          },
        ],
        activeContext: {
          tenantId: 'tenant-1',
          tenantName: 'Grand Flourish Bakery',
          tenantLogoUrl: 'https://cdn.example.com/logo.png',
          tenantStatus: 'ACTIVE',
          membershipId: 'mem-1',
          roleCode: 'MANAGER',
          baseRoleKey: 'MANAGER',
          roleName: 'Shift / Branch Manager',
          isSystem: true,
          permissions: new Set([
            PERMISSION_KEYS.STAFF_READ,
            PERMISSION_KEYS.BRANCHES_READ,
          ]),
          branches: [],
          departments: [],
          branchIds: [],
          departmentIds: [],
          activeBranchId: null,
          activeDepartmentId: null,
          selectorErrors: [],
          entitlements: FALLBACK_ENTITLEMENTS.STARTER,
        },
      }),
    } as unknown as AccessContextResolver;
    const controller = new MeController(resolver);

    const result = await controller.getMe({
      user,
      headers: {
        'x-tenant-id': 'tenant-1',
        'x-branch-id': 'branch-1',
        'x-department-id': 'dept-1',
      },
    } as unknown as Request & { user: typeof user });

    expect(resolver.resolve).toHaveBeenCalledWith('user-1', {
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      departmentId: 'dept-1',
    });
    expect(result.activeContext).toEqual({
      tenantId: 'tenant-1',
      tenantName: 'Grand Flourish Bakery',
      tenantLogoUrl: 'https://cdn.example.com/logo.png',
      tenantStatus: 'ACTIVE',
      membershipId: 'mem-1',
      role: 'MANAGER',
      roleDetails: {
        code: 'MANAGER',
        name: 'Shift / Branch Manager',
        baseRoleKey: 'MANAGER',
        isSystem: true,
      },
      permissions: [PERMISSION_KEYS.BRANCHES_READ, PERMISSION_KEYS.STAFF_READ],
      branches: [],
      departments: [],
      activeBranchId: null,
      activeDepartmentId: null,
      selectorErrors: [],
      entitlements: FALLBACK_ENTITLEMENTS.STARTER,
    });
  });
});
