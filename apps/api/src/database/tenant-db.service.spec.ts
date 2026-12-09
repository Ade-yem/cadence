import { InternalServerErrorException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TenantDbService } from './tenant-db.service.js';
import type { Database } from './database.types.js';

describe('TenantDbService', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';

  let mockDb: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let service: TenantDbService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          execute: vi.fn().mockResolvedValue({ rows: [] }),
          __txId: Math.random(),
        };
        return cb(tx);
      }),
    };
    service = new TenantDbService(mockDb as unknown as Database);
  });

  it('rejects non-UUID tenantId', async () => {
    await expect(
      service.withTenantTransaction('not-a-uuid', async () => 'ok'),
    ).rejects.toThrow(InternalServerErrorException);
    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it('sets app.current_tenant_id via set_config and exposes tx via getCurrentTx', async () => {
    let seenTx: unknown;
    const result = await service.withTenantTransaction(tenantA, async (tx) => {
      seenTx = service.getCurrentTx();
      expect(seenTx).toBe(tx);
      return 'done';
    });

    expect(result).toBe('done');
    expect(service.getCurrentTx()).toBeUndefined();
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    const createdTx = seenTx as { execute: ReturnType<typeof vi.fn> };
    expect(createdTx.execute).toHaveBeenCalledTimes(1);
  });

  it('reuses the active transaction when nested with the same tenantId', async () => {
    await service.withTenantTransaction(tenantA, async (outerTx) => {
      await service.withTenantTransaction(tenantA, async (innerTx) => {
        expect(innerTx).toBe(outerTx);
      });
    });

    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
  });

  it('throws InternalServerErrorException when nested with a mismatched tenantId', async () => {
    await expect(
      service.withTenantTransaction(tenantA, async () => {
        await service.withTenantTransaction(tenantB, async () => 'bad');
      }),
    ).rejects.toThrow(InternalServerErrorException);
  });

  it('opens an independent transaction when options.requiresNew is true', async () => {
    await service.withTenantTransaction(tenantA, async (outerTx) => {
      await service.withTenantTransaction(
        tenantA,
        async (independentTx) => {
          expect(independentTx).not.toBe(outerTx);
        },
        { requiresNew: true },
      );
      expect(service.getCurrentTx()).toBe(outerTx);
    });

    expect(mockDb.transaction).toHaveBeenCalledTimes(2);
  });
});
