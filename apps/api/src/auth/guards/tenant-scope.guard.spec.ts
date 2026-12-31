import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AccessContextResolver } from '../../access-control/access-context.resolver.js';
import { PERMISSION_KEYS } from '../../access-control/permissions.js';
import { FALLBACK_ENTITLEMENTS } from '../../subscriptions/entitlements.js';
import { TenantScopeGuard } from './tenant-scope.guard.js';

function createContext(
  headers: Record<string, string>,
  options: { userId?: string; method?: string; path?: string } = {},
) {
  const request: Record<string, unknown> = {
    headers,
    user: options.userId ? { id: options.userId } : undefined,
    id: 'req-1',
    method: options.method ?? 'GET',
    path: options.path ?? '/api/v1/items',
  };
  return {
    request,
    context: {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext,
  };
}

describe('TenantScopeGuard', () => {
  it('throws UnauthorizedException when user is missing', async () => {
    const resolver = {
      resolve: vi.fn(),
    } as unknown as AccessContextResolver;
    const guard = new TenantScopeGuard(resolver);
    const { context } = createContext({});

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws ACTIVE_TENANT_REQUIRED when no activeContext is resolved', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [],
        activeContext: null,
      }),
    } as unknown as AccessContextResolver;
    const guard = new TenantScopeGuard(resolver);
    const { context } = createContext(
      { 'x-tenant-id': 'tenant-1' },
      { userId: 'user-1' },
    );

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('blocks mutating non-subscription requests when tenant is SUSPENDED', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [],
        activeContext: {
          tenantId: 'tenant-1',
          tenantName: 'Bakery',
          tenantLogoUrl: null,
          tenantStatus: 'SUSPENDED',
          membershipId: 'mem-1',
          roleCode: 'OWNER',
          baseRoleKey: 'OWNER',
          roleName: 'Owner',
          isSystem: true,
          permissions: new Set([PERMISSION_KEYS.ITEMS_MANAGE]),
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
    const guard = new TenantScopeGuard(resolver);

    const mutating = createContext({}, { userId: 'user-1', method: 'POST' });
    await expect(guard.canActivate(mutating.context)).rejects.toThrow(
      ForbiddenException,
    );

    const sub = createContext(
      {},
      {
        userId: 'user-1',
        method: 'POST',
        path: '/api/v1/subscriptions/cancel',
      },
    );
    await expect(guard.canActivate(sub.context)).resolves.toBe(true);
  });

  it('throws SCOPE_FORBIDDEN when resolver reports selectorErrors', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [],
        activeContext: {
          tenantId: 'tenant-1',
          tenantName: 'Bakery',
          tenantLogoUrl: null,
          tenantStatus: 'ACTIVE',
          membershipId: 'mem-1',
          roleCode: 'MANAGER',
          baseRoleKey: 'MANAGER',
          roleName: 'Manager',
          isSystem: true,
          permissions: new Set([PERMISSION_KEYS.ITEMS_READ]),
          branches: [],
          departments: [],
          branchIds: [],
          departmentIds: [],
          activeBranchId: null,
          activeDepartmentId: null,
          selectorErrors: [
            {
              selector: 'department',
              code: 'SCOPE_FORBIDDEN',
              message: 'Inactive departments cannot be selected',
            },
          ],
          entitlements: FALLBACK_ENTITLEMENTS.STARTER,
        },
      }),
    } as unknown as AccessContextResolver;
    const guard = new TenantScopeGuard(resolver);
    const { context } = createContext(
      { 'x-department-id': 'dept-inactive' },
      { userId: 'user-1' },
    );

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('attaches ActorContext from resolved AccessContextResolver output', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        memberships: [],
        activeContext: {
          tenantId: 'tenant-1',
          tenantName: 'Bakery',
          tenantLogoUrl: null,
          tenantStatus: 'ACTIVE',
          membershipId: 'mem-1',
          roleCode: 'NIGHT_BAKER',
          baseRoleKey: 'PRODUCTION_SUPERVISOR',
          roleName: 'Night Baker',
          isSystem: false,
          permissions: new Set([PERMISSION_KEYS.PRODUCTION_READ]),
          branches: [],
          departments: [],
          branchIds: ['b-1'],
          departmentIds: ['d-1'],
          activeBranchId: 'b-1',
          activeDepartmentId: 'd-1',
          selectorErrors: [],
          entitlements: FALLBACK_ENTITLEMENTS.GROWTH,
        },
      }),
    } as unknown as AccessContextResolver;
    const guard = new TenantScopeGuard(resolver);
    const { context, request } = createContext(
      { 'x-branch-id': 'b-1', 'x-department-id': 'd-1' },
      { userId: 'user-1' },
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.actorContext).toMatchObject({
      authUserId: 'user-1',
      membershipId: 'mem-1',
      tenantId: 'tenant-1',
      role: 'NIGHT_BAKER',
      roleCode: 'NIGHT_BAKER',
      baseRoleKey: 'PRODUCTION_SUPERVISOR',
      roleName: 'Night Baker',
      branchIds: ['b-1'],
      departmentIds: ['d-1'],
      activeBranchId: 'b-1',
      activeDepartmentId: 'd-1',
    });
  });
});
