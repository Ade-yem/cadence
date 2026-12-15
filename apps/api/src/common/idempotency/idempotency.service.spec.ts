import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { IdempotencyService } from './idempotency.service.js';
import type { TenantDbService } from '../../database/tenant-db.service.js';
import { ERROR_CODES } from '@repo/shared';

describe('IdempotencyService (Unit: TEST-SEC-IDEMP-001..003)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const actorA = 'user-actor-a';
  const actorB = 'user-actor-b';

  let service: IdempotencyService;
  let mockTenantDb: {
    withTenantTransaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockTenantDb = {
      withTenantTransaction: vi.fn(),
    };
    service = new IdempotencyService(
      mockTenantDb as unknown as TenantDbService,
    );
  });

  it('TEST-SEC-IDEMP-001: rejects invalid Idempotency-Key (>255 chars or bad chars) with 400 VALIDATION_FAILED', () => {
    expect(() => service.validateKey('')).toThrow(BadRequestException);
    expect(() => service.validateKey('a'.repeat(256))).toThrow(
      BadRequestException,
    );
    expect(() => service.validateKey('bad key with spaces')).toThrow(
      BadRequestException,
    );
    expect(() => service.validateKey('bad/slash')).toThrow(BadRequestException);
    expect(() => service.validateKey('valid_Key-123:abc.xyz')).not.toThrow();
  });

  it('computes identical SHA-256 fingerprint regardless of object key order in query or body', () => {
    const fp1 = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/orders',
      query: { b: '2', a: '1' },
      body: { z: 1, nested: { d: 4, c: 3 }, a: 'hello' },
    });

    const fp2 = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/orders',
      query: { a: '1', b: '2' },
      body: { a: 'hello', nested: { c: 3, d: 4 }, z: 1 },
    });

    expect(fp1).toBe(fp2);
    expect(fp1).toHaveLength(64);
  });

  it('computes different fingerprints when query or body values differ', () => {
    const fp1 = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/orders',
      query: { page: '1' },
      body: { amount: 100 },
    });
    const fp2 = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/orders',
      query: { page: '2' },
      body: { amount: 100 },
    });
    expect(fp1).not.toBe(fp2);
  });

  it('TEST-SEC-IDEMP-003: throws 409 IDEMPOTENCY_CONFLICT on fingerprint mismatch or oversized uncached replay', async () => {
    const fingerprint = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/test',
      body: { x: 1 },
    });

    // Simulate claim returning empty (conflict), followed by SELECT returning COMPLETED row with different fingerprint
    const mockTx = {
      execute: vi
        .fn()
        .mockResolvedValueOnce({ rows: [] }) // SET LOCAL lock_timeout
        .mockResolvedValueOnce({ rows: [] }) // INSERT ... ON CONFLICT RETURNING * -> empty
        .mockResolvedValueOnce({ rows: [] }), // RESET lock_timeout
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'rec-1',
                status: 'COMPLETED',
                requestFingerprint: 'different-fingerprint',
                responseBody: { ok: true },
                responseStatus: '200',
              },
            ]),
          }),
        }),
      }),
    };

    mockTenantDb.withTenantTransaction.mockImplementation(
      async (_tid: string, fn: (tx: unknown) => Promise<unknown>) => fn(mockTx),
    );

    await expect(
      service.runInIdempotentTx(
        {
          tenantId,
          actorAuthUserId: actorA,
          idempotencyKey: 'key-1',
          operation: 'TEST_OP',
          fingerprint,
        },
        async () => ({ status: 200, body: { ok: true } }),
      ),
    ).rejects.toThrow(ConflictException);

    // Oversized replay (COMPLETED with responseBody = null) -> 409 IDEMPOTENCY_CONFLICT
    mockTx.execute = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    mockTx.select = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: 'rec-1',
              status: 'COMPLETED',
              requestFingerprint: fingerprint,
              responseBody: null,
              responseStatus: '200',
            },
          ]),
        }),
      }),
    });

    try {
      await service.runInIdempotentTx(
        {
          tenantId,
          actorAuthUserId: actorA,
          idempotencyKey: 'key-1',
          operation: 'TEST_OP',
          fingerprint,
        },
        async () => ({ status: 200, body: { ok: true } }),
      );
      expect.unreachable('Expected ConflictException');
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
      });
    }
  });

  it('TEST-SEC-IDEMP-002: omits response_body when > 64 KB', async () => {
    const fingerprint = service.computeFingerprint({
      method: 'POST',
      path: '/api/v1/test',
      body: {},
    });

    const updateSetMock = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    });

    const mockTx = {
      execute: vi
        .fn()
        .mockResolvedValueOnce({ rows: [] }) // SET LOCAL lock_timeout
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'rec-big',
              tenant_id: tenantId,
              actor_auth_user_id: actorB,
              idempotency_key: 'big-key',
              generation: 1,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }), // RESET lock_timeout
      update: vi.fn().mockReturnValue({
        set: updateSetMock,
      }),
    };

    mockTenantDb.withTenantTransaction.mockImplementation(
      async (_tid: string, fn: (tx: unknown) => Promise<unknown>) => fn(mockTx),
    );

    const largeBody = { data: 'x'.repeat(70 * 1024) };
    const result = await service.runInIdempotentTx(
      {
        tenantId,
        actorAuthUserId: actorB,
        idempotencyKey: 'big-key',
        operation: 'TEST_OP',
        fingerprint,
      },
      async () => ({ status: 200, body: largeBody }),
    );

    expect(result.replayed).toBe(false);
    expect(result.body).toEqual(largeBody);
    expect(updateSetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'COMPLETED',
        responseBody: null,
        responseStatus: '200',
      }),
    );
  });
});
