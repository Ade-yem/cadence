import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PermissionResolutionService } from './permission-resolution.service.js';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS } from './permissions.js';
import type { Database } from '../database/database.types.js';

function createMockDb(
  rows: Array<{
    roleStatus: string;
    baseRoleKey: string;
    permissionsCustomized: boolean;
    permissionKey: string | null;
  }>,
) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue(rows),
        }),
      }),
    }),
  } as unknown as Database;
}

describe('PermissionResolutionService (TEST-SEC-ROLE-002 & TEST-SEC-ROLE-006)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns empty Set when role does not exist', async () => {
    const service = new PermissionResolutionService(createMockDb([]));
    const perms = await service.resolveRolePermissions(
      tenantId,
      'MISSING_ROLE',
    );
    expect(perms.size).toBe(0);
  });

  it('TEST-SEC-ROLE-006: returns empty Set when role status is INACTIVE', async () => {
    const service = new PermissionResolutionService(
      createMockDb([
        {
          roleStatus: 'INACTIVE',
          baseRoleKey: 'MANAGER',
          permissionsCustomized: true,
          permissionKey: PERMISSION_KEYS.ORDERS_READ,
        },
      ]),
    );
    const perms = await service.resolveRolePermissions(tenantId, 'OLD_ROLE');
    expect(perms.size).toBe(0);
  });

  it('TEST-SEC-ROLE-002: resolves custom role via baseRoleKey ceiling and strips tampered out-of-ceiling rows', async () => {
    const service = new PermissionResolutionService(
      createMockDb([
        {
          roleStatus: 'ACTIVE',
          baseRoleKey: 'DISPATCH_OFFICER',
          permissionsCustomized: true,
          permissionKey: PERMISSION_KEYS.FULFILLMENT_READ,
        },
        {
          roleStatus: 'ACTIVE',
          baseRoleKey: 'DISPATCH_OFFICER',
          permissionsCustomized: true,
          permissionKey: PERMISSION_KEYS.TENANT_UPDATE, // Tampered: exceeds DISPATCH_OFFICER ceiling
        },
        {
          roleStatus: 'ACTIVE',
          baseRoleKey: 'DISPATCH_OFFICER',
          permissionsCustomized: true,
          permissionKey: 'unknown:perm', // Invalid permission key
        },
      ]),
    );

    const perms = await service.resolveRolePermissions(
      tenantId,
      'CUSTOM_DISPATCH',
    );
    expect(Array.from(perms)).toEqual([PERMISSION_KEYS.FULFILLMENT_READ]);
  });

  it('preserves deliberately empty [] when permissionsCustomized is true', async () => {
    const service = new PermissionResolutionService(
      createMockDb([
        {
          roleStatus: 'ACTIVE',
          baseRoleKey: 'RECEPTIONIST',
          permissionsCustomized: true,
          permissionKey: null,
        },
      ]),
    );

    const perms = await service.resolveRolePermissions(tenantId, 'LOCKED_ROLE');
    expect(perms.size).toBe(0);
  });

  it('falls back to DEFAULT_ROLE_PERMISSIONS[baseRoleKey] when permissionsCustomized is false', async () => {
    const service = new PermissionResolutionService(
      createMockDb([
        {
          roleStatus: 'ACTIVE',
          baseRoleKey: 'PRODUCTION_SUPERVISOR',
          permissionsCustomized: false,
          permissionKey: null,
        },
      ]),
    );

    const perms = await service.resolveRolePermissions(
      tenantId,
      'PRODUCTION_SUPERVISOR',
    );
    expect(perms).toEqual(
      new Set(DEFAULT_ROLE_PERMISSIONS.PRODUCTION_SUPERVISOR),
    );
  });
});

it('TEST-ADM-ROLE-007 rereads the role on every request and uses the supplied transaction', async () => {
  const db = createMockDb([]);
  const roleRow = {
    roleStatus: 'ACTIVE',
    baseRoleKey: 'MANAGER',
    permissionsCustomized: true,
    permissionKey: PERMISSION_KEYS.ITEMS_READ,
  };
  const currentRows = [roleRow];
  const tx = createMockDb(currentRows);
  const transactionSelect = vi.spyOn(tx, 'select');
  const baseSelect = vi.spyOn(db, 'select');
  const service = new PermissionResolutionService(db);
  const tenantId = '22222222-2222-4222-8222-222222222222';
  const read = () =>
    service.resolveRolePermissions(tenantId, 'EDITABLE_ROLE', tx);

  expect(await read()).toEqual(new Set([PERMISSION_KEYS.ITEMS_READ]));
  roleRow.roleStatus = 'INACTIVE';
  expect(await read()).toEqual(new Set());
  roleRow.roleStatus = 'ACTIVE';
  roleRow.permissionsCustomized = false;
  expect(await read()).toEqual(new Set(DEFAULT_ROLE_PERMISSIONS.MANAGER));
  expect(transactionSelect).toHaveBeenCalledTimes(3);
  expect(baseSelect).not.toHaveBeenCalled();
});
