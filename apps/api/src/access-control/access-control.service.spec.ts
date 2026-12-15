import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AccessControlService } from './access-control.service.js';
import type { Database } from '../database/database.types.js';
import { AuditService } from '../audit/audit.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PERMISSION_KEYS, ROLE_CEILINGS } from './permissions.js';
import type { ActorContext } from '../auth/actor-context.js';

describe('AccessControlService - Dynamic Factory Role & Department Catalog', () => {
  let service: AccessControlService;
  let mockDb: Database;
  let mockAuditService: Pick<AuditService, 'log' | 'logDeniedAttempt'>;

  const tenantA = 'tenant-aaa-111';

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuditService = {
      log: vi.fn().mockResolvedValue(undefined),
      logDeniedAttempt: vi.fn().mockResolvedValue(undefined),
    };
  });

  it('TEST-DFDR-ROLE-001: creates custom factory role with metadata, permissions, and department mappings', async () => {
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => {
              // Check collision for role code -> none
              return Promise.resolve([]);
            }),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([
            {
              id: 'role-qa-1',
              tenantId: tenantA,
              code: 'QUALITY_INSPECTOR',
              name: 'Quality Assurance Lead',
              description: 'Inspects mixing batches and oven outputs',
              isSystem: false,
              status: 'ACTIVE',
            },
          ]),
        }),
      }),
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          insert: vi.fn().mockReturnValue({
            values: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([
                {
                  id: 'role-qa-1',
                  tenantId: tenantA,
                  code: 'QUALITY_INSPECTOR',
                  name: 'Quality Assurance Lead',
                  description: 'Inspects mixing batches and oven outputs',
                  isSystem: false,
                  status: 'ACTIVE',
                },
              ]),
            }),
          }),
        };
        return cb(tx);
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    const result = await service.createRole(tenantA, {
      code: 'QUALITY_INSPECTOR',
      baseRoleKey: 'PRODUCTION_SUPERVISOR',
      name: 'Quality Assurance Lead',
      description: 'Inspects mixing batches and oven outputs',
      permissions: [
        PERMISSION_KEYS.ITEMS_READ,
        PERMISSION_KEYS.DEPARTMENTS_READ,
      ],
      departmentIds: ['dept-mixing-1', 'dept-oven-1'],
    });

    expect(result.id).toBe('role-qa-1');
    expect(result.code).toBe('QUALITY_INSPECTOR');
    expect(result.permissions).toContain(PERMISSION_KEYS.ITEMS_READ);
    expect(result.departmentIds).toContain('dept-mixing-1');
  });

  it('TEST-DFDR-ROLE-002: rejects custom role creation with unknown permission keys', async () => {
    mockDb = {} as unknown as Database;
    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(
      service.createRole(tenantA, {
        code: 'HACKER_ROLE',
        baseRoleKey: 'RECEPTIONIST',
        name: 'Hacker',
        permissions: ['unauthorized:destroy:world' as never],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('TEST-DFDR-ROLE-003: rejects duplicate role code in same tenant', async () => {
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi
              .fn()
              .mockResolvedValue([{ id: 'existing-role', code: 'MANAGER' }]),
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(
      service.createRole(tenantA, {
        code: 'MANAGER',
        baseRoleKey: 'MANAGER',
        name: 'Duplicate Manager',
        permissions: [PERMISSION_KEYS.BRANCHES_READ],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('TEST-DFDR-ROLE-004: protects system OWNER role from deletion or deactivation', async () => {
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'role-owner',
                code: 'OWNER',
                isSystem: true,
                tenantId: tenantA,
              },
            ]),
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(service.deleteRole(tenantA, 'role-owner')).rejects.toThrow(
      ForbiddenException,
    );

    await expect(
      service.updateRole(tenantA, 'role-owner', {
        status: 'INACTIVE',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('TEST-DFDR-SCOPE-001: associates role with departments and retrieves assigned departments', async () => {
    const roleId = 'role-123';
    mockDb = {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          delete: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue(undefined),
          }),
          insert: vi.fn().mockReturnValue({
            values: vi.fn().mockResolvedValue(undefined),
          }),
        };
        return cb(tx);
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );
    const assigned = await service.assignRoleDepartments(tenantA, roleId, [
      'dept-1',
      'dept-2',
    ]);

    expect(assigned).toEqual(['dept-1', 'dept-2']);
  });

  it('lists dynamic roles with metadata, permissions, and department assignments', async () => {
    const rolesFromDb = [
      {
        id: 'role-1',
        tenantId: tenantA,
        code: 'OPERATOR',
        name: 'Oven Operator',
        description: 'Bakehouse operator',
        isSystem: false,
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const permsFromDb = [
      { roleKey: 'OPERATOR', permissionKey: PERMISSION_KEYS.ITEMS_READ },
    ];

    const deptsFromDb = [{ roleId: 'role-1', departmentId: 'dept-baking-1' }];

    let selectCallCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            selectCallCount++;
            if (selectCallCount === 1) {
              return {
                orderBy: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    offset: vi.fn().mockResolvedValue(rolesFromDb),
                  }),
                }),
              };
            }
            if (selectCallCount === 2) {
              return Promise.resolve([{ value: 1 }]);
            }
            if (selectCallCount === 3) return Promise.resolve(permsFromDb);
            return Promise.resolve(deptsFromDb);
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );
    const result = await service.listRoles(tenantA);

    expect(result.data).toHaveLength(1);
    expect(result.page.totalRecords).toBe(1);
    expect(result.data[0]!.code).toBe('OPERATOR');
    expect(result.data[0]!.permissions).toEqual([PERMISSION_KEYS.ITEMS_READ]);
    expect(result.data[0]!.departmentIds).toEqual(['dept-baking-1']);
  });

  it('TEST-SEC-ROLE-003: createRole requires baseRoleKey, rejects OWNER (403), and rejects permissions outside actor.permissions (403)', async () => {
    service = new AccessControlService(
      {} as unknown as Database,
      mockAuditService as AuditService,
    );

    const managerActor: ActorContext = {
      requestId: 'req-1',
      authUserId: 'user-mgr',
      membershipId: 'mem-mgr',
      tenantId: tenantA,
      role: 'MANAGER',
      roleCode: 'MANAGER',
      baseRoleKey: 'MANAGER',
      roleName: 'Manager',
      branchIds: [],
      departmentIds: [],
      permissions: new Set([
        PERMISSION_KEYS.ROLES_MANAGE,
        PERMISSION_KEYS.ITEMS_READ,
      ]),
    };

    // Missing baseRoleKey -> 400
    await expect(
      service.createRole(
        tenantA,
        {
          code: 'NO_BASE',
          baseRoleKey: '',
          name: 'No Base',
          permissions: [],
        },
        managerActor.authUserId,
        managerActor.membershipId,
        managerActor,
      ),
    ).rejects.toThrow(BadRequestException);

    // OWNER baseRoleKey -> 403
    await expect(
      service.createRole(
        tenantA,
        {
          code: 'FAKE_OWNER',
          baseRoleKey: 'OWNER',
          name: 'Fake Owner',
          permissions: [PERMISSION_KEYS.ITEMS_READ],
        },
        managerActor.authUserId,
        managerActor.membershipId,
        managerActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    // Permission outside actor.permissions (even if within MANAGER ceiling) -> 403
    await expect(
      service.createRole(
        tenantA,
        {
          code: 'ESCALATED',
          baseRoleKey: 'MANAGER',
          name: 'Escalated',
          permissions: [PERMISSION_KEYS.ORDERS_READ],
        },
        managerActor.authUserId,
        managerActor.membershipId,
        managerActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('TEST-SEC-ROLE-004: cloneRole rejects OWNER/OWNER-derived roles and enforces actor.permissions', async () => {
    const ownerDerivedRole = {
      id: 'role-owner-derived',
      tenantId: tenantA,
      code: 'SUPER_CLONE',
      baseRoleKey: 'OWNER',
      isSystem: false,
      status: 'ACTIVE',
    };

    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([ownerDerivedRole]),
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    const ownerActor: ActorContext = {
      requestId: 'req-1',
      authUserId: 'user-owner',
      membershipId: 'mem-owner',
      tenantId: tenantA,
      role: 'OWNER',
      roleCode: 'OWNER',
      baseRoleKey: 'OWNER',
      roleName: 'Owner',
      branchIds: [],
      departmentIds: [],
      permissions: new Set(ROLE_CEILINGS.OWNER),
    };

    // Built-in OWNER -> 403
    await expect(
      service.cloneRole(
        tenantA,
        {
          sourceRoleKey: 'OWNER',
          newRoleKey: 'OWNER_CLONE',
          newRoleName: 'Owner Clone',
        },
        ownerActor.authUserId,
        ownerActor.membershipId,
        ownerActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    // OWNER-derived custom role -> 403
    await expect(
      service.cloneRole(
        tenantA,
        {
          sourceRoleKey: 'SUPER_CLONE',
          newRoleKey: 'ANOTHER_CLONE',
          newRoleName: 'Another Clone',
        },
        ownerActor.authUserId,
        ownerActor.membershipId,
        ownerActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('TEST-SEC-ROLE-005: updateRole / resetToDefaults enforce actor.permissions and preserve empty []', async () => {
    const existingRole = {
      id: 'role-rec',
      tenantId: tenantA,
      code: 'CUSTOM_REC',
      baseRoleKey: 'RECEPTIONIST',
      isSystem: false,
      permissionsCustomized: true,
      status: 'ACTIVE',
    };

    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([existingRole]),
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    const limitedActor: ActorContext = {
      requestId: 'req-1',
      authUserId: 'user-ltd',
      membershipId: 'mem-ltd',
      tenantId: tenantA,
      role: 'MANAGER',
      roleCode: 'MANAGER',
      baseRoleKey: 'MANAGER',
      roleName: 'Manager',
      branchIds: [],
      departmentIds: [],
      permissions: new Set([PERMISSION_KEYS.ROLES_MANAGE]), // Does not hold RECEPTIONIST defaults
    };

    // resetToDefaults restores defaults actor does not hold -> 403
    await expect(
      service.updateRole(
        tenantA,
        'role-rec',
        { resetToDefaults: true } as never,
        limitedActor.authUserId,
        limitedActor.membershipId,
        limitedActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('TEST-SEC-ROLE-006: deleteRole soft-deletes (status = INACTIVE) and logs role:deactivate', async () => {
    const existingRole = {
      id: 'role-custom',
      tenantId: tenantA,
      code: 'CUSTOM_BAKER',
      baseRoleKey: 'PRODUCTION_SUPERVISOR',
      isSystem: false,
      status: 'ACTIVE',
    };

    const setMock = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    });

    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([existingRole]),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: setMock,
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    const res = await service.deleteRole(
      tenantA,
      'role-custom',
      'user-1',
      'mem-1',
    );
    expect(res).toEqual({ success: true });
    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'INACTIVE' }),
    );
    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'role:deactivate',
        subjectId: 'role-custom',
      }),
    );
  });

  it('prevents OWNER lockout via updateRolePermissions or updateRole, and rejects missing role row with 404', async () => {
    // 1. Missing role row -> 404
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    } as unknown as Database;
    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(
      service.updateRolePermissions(tenantA, 'RECEPTIONIST', []),
    ).rejects.toThrow(NotFoundException);

    // 2. OWNER role -> 403 even when actor is OWNER and permissions is []
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'role-owner',
                code: 'OWNER',
                baseRoleKey: 'OWNER',
                isSystem: true,
              },
            ]),
          }),
        }),
      }),
    } as unknown as Database;
    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(
      service.updateRolePermissions(tenantA, 'OWNER', []),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.updateRole(tenantA, 'role-owner', { permissions: [] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('updateRole reactivation checks actor.permissions against existing role permissions', async () => {
    const inactiveRole = {
      id: 'role-inactive',
      tenantId: tenantA,
      code: 'CUSTOM_MGR',
      baseRoleKey: 'MANAGER',
      isSystem: false,
      permissionsCustomized: true,
      status: 'INACTIVE',
    };

    let selectCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            selectCount++;
            if (selectCount === 1) {
              return { limit: () => Promise.resolve([inactiveRole]) };
            }
            return Promise.resolve([
              { permissionKey: PERMISSION_KEYS.ORDERS_READ },
            ]);
          }),
        }),
      }),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );
    const limitedActor: ActorContext = {
      requestId: 'req-1',
      authUserId: 'user-ltd',
      membershipId: 'mem-ltd',
      tenantId: tenantA,
      role: 'MANAGER',
      roleCode: 'MANAGER',
      baseRoleKey: 'MANAGER',
      roleName: 'Manager',
      branchIds: [],
      departmentIds: [],
      permissions: new Set([PERMISSION_KEYS.ROLES_MANAGE]),
    };

    await expect(
      service.updateRole(
        tenantA,
        'role-inactive',
        { status: 'ACTIVE' },
        limitedActor.authUserId,
        limitedActor.membershipId,
        limitedActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('cloneRole copies source custom permissions, returns resolved baseRoleKey, and rejects inactive source', async () => {
    // 1. Inactive source role -> 403
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([
              {
                code: 'OLD_CUSTOM',
                baseRoleKey: 'RECEPTIONIST',
                status: 'INACTIVE',
                permissionsCustomized: true,
              },
            ]),
          }),
        }),
      }),
    } as unknown as Database;
    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );

    await expect(
      service.cloneRole(tenantA, {
        sourceRoleKey: 'OLD_CUSTOM',
        newRoleKey: 'CLONED_OLD',
      }),
    ).rejects.toThrow(ForbiddenException);

    // 2. Active customized source role -> copies its own permissions & returns baseRoleKey = 'RECEPTIONIST'
    let selectCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            selectCount++;
            if (selectCount === 1) {
              return {
                limit: () =>
                  Promise.resolve([
                    {
                      code: 'HEAD_CASHIER',
                      baseRoleKey: 'RECEPTIONIST',
                      status: 'ACTIVE',
                      permissionsCustomized: true,
                    },
                  ]),
              };
            }
            if (selectCount === 2) {
              return Promise.resolve([
                { permissionKey: PERMISSION_KEYS.ORDERS_READ },
              ]);
            }
            return { limit: () => Promise.resolve([]) };
          }),
        }),
      }),
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          insert: vi.fn().mockReturnValue({
            values: vi.fn().mockResolvedValue(undefined),
          }),
        }),
      ),
    } as unknown as Database;

    service = new AccessControlService(
      mockDb,
      mockAuditService as AuditService,
    );
    const cloned = await service.cloneRole(tenantA, {
      sourceRoleKey: 'HEAD_CASHIER',
      newRoleKey: 'JUNIOR_CASHIER',
    });

    expect(cloned.baseRoleKey).toBe('RECEPTIONIST');
    expect(cloned.permissions).toEqual([PERMISSION_KEYS.ORDERS_READ]);
  });
});
