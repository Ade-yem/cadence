import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../database/database.types.js';
import { BranchesService } from './branches.service.js';

function branchService(existing: object[] = []) {
  const limit = vi.fn().mockResolvedValue(existing);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const record = { id: 'new-branch-id' };
  const values = vi
    .fn()
    .mockReturnValue({ returning: vi.fn().mockResolvedValue([record]) });
  const insert = vi.fn().mockReturnValue({ values });
  const db = {
    select: vi.fn().mockReturnValue({ from }),
    insert,
  } as unknown as Database;
  return { service: new BranchesService(db), insert, values, record };
}

describe('BranchesService.create', () => {
  it.each([
    [undefined, 'UTC'],
    ['Africa/Lagos', 'Africa/Lagos'],
  ])(
    'persists a new active branch with timezone %s',
    async (timezone, expected) => {
      const { service, values, record } = branchService();
      const input = {
        name: 'Secondary branch',
        code: 'SECOND',
        ...(timezone ? { timezone } : {}),
      };
      expect(await service.create('tenant-a', input)).toBe(record);
      expect(values).toHaveBeenCalledOnce();
      expect(values).toHaveBeenCalledWith({
        ...input,
        tenantId: 'tenant-a',
        timezone: expected,
        status: 'ACTIVE',
      });
    },
  );

  it('rejects a duplicate code before writing', async () => {
    const { service, insert } = branchService([{ id: 'existing-branch' }]);
    await expect(
      service.create('tenant-a', { name: 'Secondary branch', code: 'MAIN' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(insert).not.toHaveBeenCalled();
  });
});
