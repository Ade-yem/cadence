import { describe, expect, it, vi } from 'vitest';
import { CatalogController } from './catalog.controller.js';
import type { CatalogService } from './catalog.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { DEFAULT_ROLE_PERMISSIONS } from '../access-control/permissions.js';

const items = ['RAW_MATERIAL', 'FINISHED_GOOD', 'PACKAGING'].map(
  (itemType) => ({
    id: itemType,
    tenantId: 'tenant-a',
    itemType,
    name: itemType,
    sellingPrice: '12.5000',
    currency: 'USD',
  }),
);

function actor(role: string): ActorContext {
  return {
    requestId: 'request-1',
    authUserId: 'user-1',
    membershipId: 'membership-1',
    tenantId: 'tenant-a',
    role,
    roleCode: role,
    baseRoleKey: role as ActorContext['baseRoleKey'],
    roleName: role,
    branchIds: [],
    departmentIds: [],
    permissions: new Set(DEFAULT_ROLE_PERMISSIONS[role]),
  };
}

describe('CatalogController directory visibility', () => {
  it('delegates list to CatalogService with query and actor', async () => {
    const page = {
      data: items,
      page: { page: 1, pageSize: 25, totalRecords: 3, totalPages: 1 },
    };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const controller = new CatalogController(
      service as unknown as CatalogService,
    );
    const caller = actor('MANAGER');
    const query = { page: 1, pageSize: 25 };

    const result = await controller.list(caller, query);

    expect(result).toEqual(page);
    expect(service.list).toHaveBeenCalledWith('tenant-a', query, caller);
  });
});
