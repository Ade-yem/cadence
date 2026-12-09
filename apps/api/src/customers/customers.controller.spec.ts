import { describe, expect, it, vi } from 'vitest';
import { CustomersController } from './customers.controller.js';
import type { CustomersService } from './customers.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { DEFAULT_ROLE_PERMISSIONS } from '../access-control/permissions.js';

const customer = {
  id: 'customer-1',
  tenantId: 'tenant-a',
  displayName: 'Customer',
  phone: '+2348000000000',
  email: 'customer@example.com',
  creditCeiling: '100.0000',
  currency: 'NGN',
};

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

describe('CustomersController directory visibility', () => {
  it('delegates list to CustomersService with query and actor', async () => {
    const page = {
      data: [customer],
      page: { page: 1, pageSize: 25, totalRecords: 1, totalPages: 1 },
    };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const controller = new CustomersController(
      service as unknown as CustomersService,
    );
    const caller = actor('RECEPTIONIST');
    const query = { page: 1, pageSize: 25 };

    const result = await controller.list(caller, query);

    expect(result).toEqual(page);
    expect(service.list).toHaveBeenCalledWith('tenant-a', query, caller);
  });
});
