import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import type { Database } from '../database/database.types.js';
import { MeController } from './me.controller.js';
import { ROLE_CEILINGS } from '../access-control/permissions.js';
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
        return { where: vi.fn().mockResolvedValue(memberships) };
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
    const controller = new MeController(createMockDb([]));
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
    const controller = new MeController(
      createMockDb([
        {
          id: 'mem-1',
          tenantId: 'tenant-1',
          authUserId: user.id,
          roleKey: 'PRODUCTION_SUPERVISOR',
          status: 'ACTIVE',
        },
      ]),
    );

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
      expect(ceiling.has(perm)).toBe(true);
    }
    expect(result.activeContext!.permissions).not.toContain('orders:write');
    expect(result.activeContext!.permissions).not.toContain('payments:write');
  });

  it('TEST-AUTH-BE-005: returns suspended membership with activeContext null', async () => {
    const controller = new MeController(
      createMockDb([
        {
          id: 'mem-suspended',
          tenantId: 'tenant-1',
          authUserId: user.id,
          roleKey: 'MANAGER',
          status: 'SUSPENDED',
        },
      ]),
    );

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
    const controller = new MeController(
      createMockDb(
        [ownerMembership],
        [{ name: 'Grand Flourish Bakery', settings: {} }],
      ),
    );
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantName).toBe('Grand Flourish Bakery');
  });

  it('TEST-ODX-API-ME-002: returns a validated https logo URL', async () => {
    const controller = new MeController(
      createMockDb(
        [ownerMembership],
        [
          {
            name: 'Grand Flourish Bakery',
            settings: {
              branding: { logoUrl: 'https://cdn.example.com/logo.png' },
            },
          },
        ],
      ),
    );
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantLogoUrl).toBe(
      'https://cdn.example.com/logo.png',
    );
  });

  it('TEST-ODX-API-ME-003: returns null logo when none is configured', async () => {
    const controller = new MeController(
      createMockDb(
        [ownerMembership],
        [{ name: 'Grand Flourish Bakery', settings: {} }],
      ),
    );
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext?.tenantLogoUrl).toBeNull();
  });

  it('TEST-ODX-API-ME-004: keeps the existing response keys (additive change)', async () => {
    const controller = new MeController(
      createMockDb(
        [ownerMembership],
        [{ name: 'Grand Flourish Bakery', settings: {} }],
      ),
    );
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
    const controller = new MeController(db);
    const result = await controller.getMe({ user } as Request & {
      user: typeof user;
    });

    expect(result.activeContext).toBeNull();
    expect(db.tenantLookups).toHaveLength(0);
  });
});
