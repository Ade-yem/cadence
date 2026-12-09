import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PermissionResolutionService } from './permission-resolution.service.js';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS } from './permissions.js';
import type { Database } from '../database/database.types.js';

function createMockDb(rows: Array<{
  roleStatus: string;
  baseRoleKey: string;
  permissionsCustomized: boolean;
  permissionKey: string | null;
}>) {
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
    const perms = await service.resolveRolePermissions(tenantId, 'MISSING_ROLE');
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

    const perms = await service.resolveRolePermissions(tenantId, 'CUSTOM_DISPATCH');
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

    const perms = await service.resolveRolePermissions(tenantId, 'PRODUCTION_SUPERVISOR');
    expect(perms).toEqual(new Set(DEFAULT_ROLE_PERMISSIONS.PRODUCTION_SUPERVISOR));
  });
});
