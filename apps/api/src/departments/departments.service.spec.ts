import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DepartmentsService } from './departments.service.js';
import type { Database } from '../database/database.types.js';
import { ConflictException, NotFoundException } from '@nestjs/common';

describe('DepartmentsService - Dynamic Factory Department Management', () => {
  let departmentsService: DepartmentsService;
  let mockDb: Database;

  const tenantA = 'tenant-aaa-111';
  const branchA = 'branch-aaa-111';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('TEST-DFDR-DEPT-001: creates department with custom factory category and code', async () => {
    let selectCallCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => {
              selectCallCount++;
              if (selectCallCount === 1) {
                // Branch verification
                return Promise.resolve([{ id: branchA, tenantId: tenantA }]);
              }
              // Duplicate checks (name & code)
              return Promise.resolve([]);
            }),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([
            {
              id: 'dept-custom-1',
              tenantId: tenantA,
              branchId: branchA,
              name: 'Oven Bay 1',
              code: 'OB-01',
              type: 'PRODUCTION',
              description: 'Primary continuous tunnel oven zone',
              status: 'ACTIVE',
            },
          ]),
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);
    const result = await departmentsService.create(tenantA, {
      branchId: branchA,
      name: 'Oven Bay 1',
      code: 'OB-01',
      type: 'PRODUCTION',
      description: 'Primary continuous tunnel oven zone',
    });

    expect(result.id).toBe('dept-custom-1');
    expect(result.type).toBe('PRODUCTION');
    expect(result.code).toBe('OB-01');
    expect(result.status).toBe('ACTIVE');
  });

  it('TEST-DFDR-DEPT-002: rejects duplicate department code in same branch', async () => {
    let selectCallCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => {
              selectCallCount++;
              if (selectCallCount === 1) {
                return Promise.resolve([{ id: branchA, tenantId: tenantA }]);
              }
              // Existing department with same code or name
              return Promise.resolve([
                {
                  id: 'dept-existing',
                  code: 'OB-01',
                  name: 'Other Name',
                  branchId: branchA,
                  tenantId: tenantA,
                },
              ]);
            }),
          }),
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);

    await expect(
      departmentsService.create(tenantA, {
        branchId: branchA,
        name: 'Oven Bay 2',
        code: 'OB-01',
        type: 'PRODUCTION',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('TEST-DFDR-DEPT-003: rejects department creation if branch belongs to another tenant', async () => {
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);

    await expect(
      departmentsService.create(tenantA, {
        branchId: 'foreign-branch-id',
        name: 'Quality Lab',
        code: 'QA-01',
        type: 'STORE',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('TEST-DFDR-DEPT-004: updates department metadata, type, and deactivates status', async () => {
    let selectCallCount = 0;
    const existingDept = {
      id: 'dept-1',
      tenantId: tenantA,
      branchId: branchA,
      name: 'Packaging Old',
      code: 'PKG-01',
      type: 'PACKAGING',
      status: 'ACTIVE',
    };

    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => {
              selectCallCount++;
              if (selectCallCount === 1) {
                return Promise.resolve([existingDept]);
              }
              // Duplicate checks
              return Promise.resolve([]);
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([
              {
                ...existingDept,
                name: 'Packaging Line A',
                code: 'PKG-A',
                type: 'DISPATCH',
                status: 'INACTIVE',
              },
            ]),
          }),
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);

    const result = await departmentsService.update(tenantA, 'dept-1', {
      name: 'Packaging Line A',
      code: 'PKG-A',
      type: 'DISPATCH',
      status: 'INACTIVE',
    });

    expect(result.name).toBe('Packaging Line A');
    expect(result.code).toBe('PKG-A');
    expect(result.type).toBe('DISPATCH');
    expect(result.status).toBe('INACTIVE');
  });

  it('lists departments strictly scoped to tenantId', async () => {
    const tenantDepts = [
      {
        id: 'dept-1',
        tenantId: tenantA,
        name: 'Reception',
        code: 'REC',
        status: 'ACTIVE',
      },
      {
        id: 'dept-2',
        tenantId: tenantA,
        name: 'Production',
        code: 'PROD',
        status: 'ACTIVE',
      },
    ];

    let callCount = 0;
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
              return {
                orderBy: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    offset: vi.fn().mockResolvedValue(tenantDepts),
                  }),
                }),
              };
            }
            return Promise.resolve([{ value: tenantDepts.length }]);
          }),
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);
    const result = await departmentsService.list(tenantA);

    expect(result.data).toHaveLength(2);
    expect(result.page.totalRecords).toBe(2);
    expect(result.data[0]!.name).toBe('Reception');
    expect(result.data[0]!.code).toBe('REC');
  });

  it('TEST-DOF-API-004: allows creating multiple PRODUCTION departments in the same branch with distinct name and code, and rejects missing type', async () => {
    let selectCallCount = 0;
    const insertedValues: Array<Record<string, unknown>> = [];
    mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => {
              selectCallCount++;
              // Odd calls are branch verification, even calls are duplicate checks
              if (selectCallCount % 2 === 1) {
                return Promise.resolve([{ id: branchA, tenantId: tenantA }]);
              }
              return Promise.resolve([]);
            }),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockImplementation((vals: Record<string, unknown>) => {
          insertedValues.push(vals);
          return {
            returning: vi.fn().mockResolvedValue([
              {
                id: `dept-${insertedValues.length}`,
                ...vals,
              },
            ]),
          };
        }),
      }),
    } as unknown as Database;

    departmentsService = new DepartmentsService(mockDb);

    const breadKitchen = await departmentsService.create(tenantA, {
      branchId: branchA,
      name: 'Bread Kitchen',
      code: 'BREAD',
      type: 'PRODUCTION',
    });
    const pastryKitchen = await departmentsService.create(tenantA, {
      branchId: branchA,
      name: 'Pastry Kitchen',
      code: 'PASTRY',
      type: 'PRODUCTION',
    });

    expect(breadKitchen.id).not.toBe(pastryKitchen.id);
    expect(breadKitchen.type).toBe('PRODUCTION');
    expect(pastryKitchen.type).toBe('PRODUCTION');

    await expect(
      departmentsService.create(tenantA, {
        branchId: branchA,
        name: 'Missing Type Dept',
        code: 'MISS',
      } as never),
    ).rejects.toThrow();
  });
});
