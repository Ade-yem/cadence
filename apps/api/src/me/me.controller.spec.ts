import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import type { Database } from '../database/database.types.js';
import { MeController } from './me.controller.js';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  ROLE_CEILINGS,
  type PermissionKey,
} from '../access-control/permissions.js';
import { PermissionResolutionService } from '../access-control/permission-resolution.service.js';
import * as schema from '../database/schema/index.js';

function createMockDb(
  memberships: Array<Record<string, unknown>>,
  tenantRows: Array<Record<string, unknown>> = [],
) {
  const tenantLookups: unknown[] = [];
  const db = {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => {
        if (table === schema.tenants) {
          tenantLookups.push(table);
          return {
            where: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue(tenantRows),
            })),
          };
        }
        if (table === schema.tenantRoles) {
          return {
            leftJoin: vi.fn(() => ({
              where: vi.fn().mockImplementation(() => {
                const active = memberships.find((m) => m.status === 'ACTIVE');
                if (!active) return Promise.resolve([]);
                return Promise.resolve([
                  {
                    roleStatus: 'ACTIVE',
                    baseRoleKey: active.roleKey,
                    permissionsCustomized: false,
                    permissionKey: null,
                  },
                ]);
              }),
            })),
          };
        }
        return {
          where: vi.fn(() => ({
            orderBy: vi.fn().mockResolvedValue(memberships),
          })),
        };
      }),
    })),
  } as unknown as Database;
  return Object.assign(db, { tenantLookups });
}

describe('MeController', () => {
  const user = {
    id: 'user-1',
    email: 'staff@cadence.test',
    name: 'Staff User',
  };

  it('TEST-AUTH-BE-003: returns empty memberships and activeContext null for un-onboarded user', async () => {
    const db = createMockDb([]);
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result).toEqual({
      user,
      memberships: [],
      activeContext: null,
    });
  });

  it('TEST-AUTH-BE-004: intersects active membership permissions with ROLE_CEILINGS', async () => {
    const db = createMockDb([
      {
        id: 'mem-1',
        tenantId: 'tenant-1',
        authUserId: user.id,
        roleKey: 'PRODUCTION_SUPERVISOR',
        status: 'ACTIVE',
      },
    ]);
    const controller = new MeController(db, new PermissionResolutionService(db));

    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext).toMatchObject({
      tenantId: 'tenant-1',
      membershipId: 'mem-1',
      role: 'PRODUCTION_SUPERVISOR',
    });

    const ceiling = ROLE_CEILINGS.PRODUCTION_SUPERVISOR;
    for (const perm of result.activeContext!.permissions) {
      expect(ceiling.has(perm as PermissionKey)).toBe(true);
    }
    expect(result.activeContext!.permissions).not.toContain('orders:write');
    expect(result.activeContext!.permissions).not.toContain('payments:write');
  });

  it('TEST-AUTH-BE-005: returns suspended membership with activeContext null', async () => {
    const db = createMockDb([
      {
        id: 'mem-suspended',
        tenantId: 'tenant-1',
        authUserId: user.id,
        roleKey: 'MANAGER',
        status: 'SUSPENDED',
      },
    ]);
    const controller = new MeController(db, new PermissionResolutionService(db));

    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.memberships).toEqual([
      {
        id: 'mem-suspended',
        tenantId: 'tenant-1',
        role: 'MANAGER',
        status: 'SUSPENDED',
      },
    ]);
    expect(result.activeContext).toBeNull();
  });

  const ownerMembership = {
    id: 'mem-owner',
    tenantId: 'tenant-1',
    authUserId: user.id,
    roleKey: 'OWNER',
    status: 'ACTIVE',
  };

  it('TEST-ODX-API-ME-001: includes the active tenant display name', async () => {
    const db = createMockDb(
      [ownerMembership],
      [{ name: 'Grand Flourish Bakery', settings: {} }],
    );
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantName).toBe('Grand Flourish Bakery');
  });

  it('TEST-ODX-API-ME-002: returns a validated https logo URL', async () => {
    const db = createMockDb(
      [ownerMembership],
      [
        {
          name: 'Grand Flourish Bakery',
          settings: {
            branding: { logoUrl: 'https://cdn.example.com/logo.png' },
          },
        },
      ],
    );
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantLogoUrl).toBe(
      'https://cdn.example.com/logo.png',
    );
  });

  it('TEST-ODX-API-ME-003: returns null logo when none is configured', async () => {
    const db = createMockDb(
      [ownerMembership],
      [{ name: 'Grand Flourish Bakery', settings: {} }],
    );
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantLogoUrl).toBeNull();
  });

  it('TEST-ODX-API-ME-004: keeps the existing response keys (additive change)', async () => {
    const db = createMockDb(
      [ownerMembership],
      [{ name: 'Grand Flourish Bakery', settings: {} }],
    );
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(Object.keys(result).sort()).toEqual([
      'activeContext',
      'memberships',
      'user',
    ]);
    expect(Object.keys(result.activeContext!).sort()).toEqual(
      [
        'membershipId',
        'permissions',
        'role',
        'tenantId',
        'tenantLogoUrl',
        'tenantName',
      ].sort(),
    );
    expect(result.memberships).toEqual([
      {
        id: 'mem-owner',
        tenantId: 'tenant-1',
        role: 'OWNER',
        status: 'ACTIVE',
      },
    ]);
  });

  it('TEST-ODX-API-ME-005: skips the tenant lookup when there is no active membership', async () => {
    const db = createMockDb([{ ...ownerMembership, status: 'INVITED' }]);
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext).toBeNull();
    expect(db.tenantLookups).toHaveLength(0);
  });

  it('TEST-SEC-PARITY-001: reflects role_permissions edits and deliberately empty [] via PermissionResolutionService', async () => {
    const customMembership = {
      id: 'mem-custom',
      tenantId: 'tenant-1',
      authUserId: user.id,
      roleKey: 'CUSTOM_CASHIER',
      status: 'ACTIVE',
    };

    const mockResolution = {
      resolveRolePermissions: vi
        .fn()
        .mockResolvedValueOnce(new Set([PERMISSION_KEYS.ORDERS_READ]))
        .mockResolvedValueOnce(new Set()),
    } as unknown as PermissionResolutionService;

    const controller = new MeController(
      createMockDb([customMembership], [{ name: 'Bakery', settings: {} }]),
      mockResolution,
    );

    const edited = await controller.getMe({
      user,
      headers: {},
    } as unknown as Request & { user: typeof user });
    expect(edited.activeContext?.permissions).toEqual([PERMISSION_KEYS.ORDERS_READ]);

    const emptied = await controller.getMe({
      user,
      headers: {},
    } as unknown as Request & { user: typeof user });
    expect(emptied.activeContext?.permissions).toEqual([]);
  });

  it('TEST-SEC-PARITY-002: selects activeContext matching x-tenant-id and resolves INACTIVE role to []', async () => {
    const memberships = [
      {
        id: 'mem-1',
        tenantId: 'tenant-1',
        authUserId: user.id,
        roleKey: 'MANAGER',
        status: 'ACTIVE',
      },
      {
        id: 'mem-2',
        tenantId: 'tenant-2',
        authUserId: user.id,
        roleKey: 'INACTIVE_CUSTOM',
        status: 'ACTIVE',
      },
    ];

    const mockResolution = {
      resolveRolePermissions: vi
        .fn()
        .mockImplementation(async (tid: string, roleKey: string) => {
          if (tid === 'tenant-2' && roleKey === 'INACTIVE_CUSTOM') {
            return new Set();
          }
          return new Set(DEFAULT_ROLE_PERMISSIONS[roleKey] ?? []);
        }),
    } as unknown as PermissionResolutionService;

    const controller = new MeController(
      createMockDb(memberships, [{ name: 'Second Bakery', settings: {} }]),
      mockResolution,
    );

    const result = await controller.getMe({
      user,
      headers: { 'x-tenant-id': 'tenant-2' },
    } as unknown as Request & { user: typeof user });

    expect(result.activeContext?.tenantId).toBe('tenant-2');
    expect(result.activeContext?.membershipId).toBe('mem-2');
    expect(result.activeContext?.permissions).toEqual([]);
  });

  it('returns activeContext null when x-tenant-id does not match any active membership', async () => {
    const db = createMockDb([ownerMembership]);
    const controller = new MeController(db, new PermissionResolutionService(db));
    const result = await controller.getMe({
      user,
      headers: { 'x-tenant-id': 'foreign-tenant' },
    } as unknown as Request & { user: typeof user });

    expect(result.activeContext).toBeNull();
    expect(db.tenantLookups).toHaveLength(0);
  });
});
