import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { AuditController } from './audit.controller.js';
import type { AuditService } from './audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { REQUIRE_PERMISSION_KEY } from '../auth/decorators/require-permission.decorator.js';

const actor = { tenantId: 'tenant-1' } as ActorContext;

function createController() {
  const service = { list: vi.fn().mockResolvedValue([]) };
  return {
    service,
    controller: new AuditController(service as unknown as AuditService),
  };
}

describe('AuditController', () => {
  it('TEST-ODX-API-AUD-009: clamps the limit to 1..100 and defaults to 50', async () => {
    const { controller, service } = createController();

    await controller.list(actor, '0');
    await controller.list(actor, '500');
    await controller.list(actor, 'abc');
    await controller.list(actor, undefined);
    await controller.list(actor, '25');

    expect(service.list.mock.calls.map((c) => c[1])).toEqual([
      1, 100, 50, 50, 25,
    ]);
    expect(service.list.mock.calls.every((c) => c[0] === 'tenant-1')).toBe(
      true,
    );
  });

  it('TEST-ODX-API-AUD-010: keeps session, tenant scope, permission guards and audit:read', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      AuditController,
    ) as unknown[];
    expect(guards).toEqual([SessionGuard, TenantScopeGuard, PermissionGuard]);

    const handler = Object.getOwnPropertyDescriptor(
      AuditController.prototype,
      'list',
    )?.value as () => unknown;
    const permission = new Reflector().get<string>(
      REQUIRE_PERMISSION_KEY,
      handler,
    );
    expect(permission).toBe(PERMISSION_KEYS.AUDIT_READ);
  });
});
