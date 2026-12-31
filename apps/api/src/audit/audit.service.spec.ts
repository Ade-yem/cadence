import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../database/database.types.js';
import { AuditService } from './audit.service.js';

function createMockDb(rows: Array<Record<string, unknown>>) {
  const chain = {
    from: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn().mockResolvedValue(rows),
  };
  const db = { select: vi.fn(() => chain) } as unknown as Database;
  return { db, chain };
}

const event = {
  id: 'evt-1',
  tenantId: 'tenant-1',
  actorAuthUserId: 'auth-1',
  actorMembershipId: 'mem-1',
  action: 'role:create',
  subjectType: 'role',
  subjectId: 'role-1',
  requestId: 'req-1',
  summary: { name: 'Supervisor', code: 'SUP' },
  createdAt: new Date('2026-12-07T10:00:00.000Z'),
};

describe('AuditService.list', () => {
  it('TEST-ODX-API-AUD-002: maps joined membership display names into safe DTOs', async () => {
    const { db, chain } = createMockDb([{ event, actorName: 'Ada Owner' }]);
    const service = new AuditService(db);

    const result = await service.list('tenant-1', 10);

    expect(chain.leftJoin).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(11);
    expect(result).toEqual({
      data: [
        {
          id: 'evt-1',
          action: 'role:create',
          subjectType: 'role',
          actorName: 'Ada Owner',
          summary: { name: 'Supervisor', code: 'SUP' },
          createdAt: '2026-12-07T10:00:00.000Z',
        },
      ],
      page: { limit: 10, nextCursor: null },
    });
    expect(result.data[0]).not.toHaveProperty('requestId');
    expect(result.data[0]).not.toHaveProperty('actorAuthUserId');
    expect(result.data[0]).not.toHaveProperty('actorMembershipId');
    expect(result.data[0]).not.toHaveProperty('subjectId');
  });

  it('TEST-ODX-API-AUD-003/004: returns null actor names when no same-tenant membership matched', async () => {
    const { db } = createMockDb([{ event, actorName: null }]);
    const service = new AuditService(db);

    const {
      data: [dto],
    } = await service.list('tenant-1', 50);

    expect(dto!.actorName).toBeNull();
  });
});
