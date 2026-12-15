import { ConflictException, HttpException } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq, sql } from 'drizzle-orm';
import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import * as schema from '../src/database/schema/index.js';
import { TenantDbService } from '../src/database/tenant-db.service.js';
import { IdempotencyService } from '../src/common/idempotency/idempotency.service.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';
import {
  FlutterwaveApiError,
  type FlutterwaveService,
} from '../src/subscriptions/flutterwave.service.js';
import type { ActorContext } from '../src/auth/actor-context.js';
import type { Database } from '../src/database/database.types.js';
import { PERMISSION_KEYS } from '../src/access-control/permissions.js';

describe('Real-DB Idempotency & Mode B Concurrency (TEST-SEC-IDEMP-002..006)', () => {
  const dbUrl =
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:password@localhost:5432/bakery';

  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  let tenantDb: TenantDbService;
  let idempotencyService: IdempotencyService;

  const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const planId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const actorA: ActorContext = {
    requestId: 'req-a',
    authUserId: 'idemp-user-a',
    membershipId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    tenantId,
    role: 'OWNER',
    branchIds: [],
    departmentIds: [],
    permissions: new Set(Object.values(PERMISSION_KEYS)),
  };
  const actorB: ActorContext = {
    ...actorA,
    requestId: 'req-b',
    authUserId: 'idemp-user-b',
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: dbUrl });
    db = drizzle({ client: pool });
    tenantDb = new TenantDbService(db as unknown as Database);
    idempotencyService = new IdempotencyService(tenantDb);

    await db
      .insert(schema.tenants)
      .values({
        id: tenantId,
        name: 'Idempotency Test Bakery',
        status: 'ACTIVE',
        subscriptionTier: 'STANDARD',
        subscriptionStatus: 'ACTIVE',
        defaultCurrency: 'NGN',
        settings: {},
      })
      .onConflictDoNothing();

    await db
      .insert(schema.subscriptionPlans)
      .values({
        id: planId,
        code: 'IDEMP_STARTER',
        name: 'Starter',
        tier: 'STARTER',
        priceAmount: '15000.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 1,
        maxStaff: 10,
        active: true,
      })
      .onConflictDoNothing();
  });

  beforeEach(async () => {
    await db
      .delete(schema.subscriptionInvoices)
      .where(eq(schema.subscriptionInvoices.tenantId, tenantId));
    await db
      .delete(schema.idempotencyRecords)
      .where(eq(schema.idempotencyRecords.tenantId, tenantId));
  });

  afterAll(async () => {
    await db
      .delete(schema.subscriptionInvoices)
      .where(eq(schema.subscriptionInvoices.tenantId, tenantId));
    await db
      .delete(schema.idempotencyRecords)
      .where(eq(schema.idempotencyRecords.tenantId, tenantId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    await db
      .delete(schema.subscriptionPlans)
      .where(eq(schema.subscriptionPlans.id, planId));
    await pool.end();
  });

  it('TEST-SEC-IDEMP-002 & 003: Mode A resets lock_timeout after claim, replays same actor, and isolates different actors', async () => {
    const fp = idempotencyService.computeFingerprint({
      method: 'POST',
      path: '/api/v1/test',
      body: { count: 1 },
    });

    let execCount = 0;
    const first = await idempotencyService.runInIdempotentTx(
      {
        tenantId,
        actorAuthUserId: actorA.authUserId,
        idempotencyKey: 'mode-a-key-1',
        operation: 'TEST_MODE_A',
        fingerprint: fp,
      },
      async (tx) => {
        execCount++;
        const timeoutRes = await tx.execute(sql`SHOW lock_timeout`);
        expect(timeoutRes.rows[0]?.lock_timeout).toBe('0');
        return { status: 201, body: { created: true, n: execCount } };
      },
    );

    expect(first.replayed).toBe(false);
    expect(first.body).toEqual({ created: true, n: 1 });

    // Same actor replay
    const replay = await idempotencyService.runInIdempotentTx(
      {
        tenantId,
        actorAuthUserId: actorA.authUserId,
        idempotencyKey: 'mode-a-key-1',
        operation: 'TEST_MODE_A',
        fingerprint: fp,
      },
      async () => {
        execCount++;
        return { status: 201, body: { created: true, n: execCount } };
      },
    );

    expect(replay.replayed).toBe(true);
    expect(replay.body).toEqual({ created: true, n: 1 });
    expect(execCount).toBe(1);

    // Different actor with same key executes independently
    const otherActor = await idempotencyService.runInIdempotentTx(
      {
        tenantId,
        actorAuthUserId: actorB.authUserId,
        idempotencyKey: 'mode-a-key-1',
        operation: 'TEST_MODE_A',
        fingerprint: fp,
      },
      async () => {
        execCount++;
        return { status: 201, body: { created: true, n: execCount } };
      },
    );

    expect(otherActor.replayed).toBe(false);
    expect(otherActor.body).toEqual({ created: true, n: 2 });
  });

  it('TEST-SEC-IDEMP-004: Mode A concurrent Promise.all serializes wait-then-replay without duplicate execution', async () => {
    const fp = idempotencyService.computeFingerprint({
      method: 'POST',
      path: '/api/v1/concurrent',
      body: {},
    });

    let execCount = 0;
    const run = () =>
      idempotencyService.runInIdempotentTx(
        {
          tenantId,
          actorAuthUserId: actorA.authUserId,
          idempotencyKey: 'concurrent-a',
          operation: 'TEST_CONCURRENT',
          fingerprint: fp,
        },
        async () => {
          execCount++;
          await new Promise((r) => setTimeout(r, 150));
          return { status: 200, body: { ok: true, execCount } };
        },
      );

    const [r1, r2] = await Promise.all([run(), run()]);
    expect(execCount).toBe(1);
    expect(
      [r1.replayed, r2.replayed].sort((a, b) => Number(a) - Number(b)),
    ).toEqual([false, true]);
    expect(r1.body).toEqual({ ok: true, execCount: 1 });
    expect(r2.body).toEqual({ ok: true, execCount: 1 });
  });

  it('TEST-SEC-IDEMP-005: Mode B concurrent request during 60s lease returns 409 IDEMPOTENCY_IN_PROGRESS; 4xx deletes STARTED and marks invoice FAILED; 5xx retains STARTED', async () => {
    const mockFlw: Partial<FlutterwaveService> = {
      createPaymentSession: vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 200));
        return { link: 'https://checkout.flutterwave.com/pay/1' };
      }),
      verifyTransactionByReference: vi.fn().mockResolvedValue(null),
    };

    const subsService = new SubscriptionsService(
      db as unknown as Database,
      mockFlw as FlutterwaveService,
      undefined,
      idempotencyService,
    );

    const [p1, p2] = await Promise.allSettled([
      subsService.initiateCheckout(actorA, { planId }, 'mode-b-concurrent'),
      new Promise((r) => setTimeout(r, 40)).then(() =>
        subsService.initiateCheckout(actorA, { planId }, 'mode-b-concurrent'),
      ),
    ]);

    expect(p1.status).toBe('fulfilled');
    expect(p2.status).toBe('rejected');
    if (p2.status === 'rejected') {
      expect(p2.reason).toBeInstanceOf(ConflictException);
    }

    // Deterministic 4xx deletes STARTED and marks PENDING invoice FAILED
    mockFlw.createPaymentSession = vi
      .fn()
      .mockRejectedValue(new FlutterwaveApiError('Invalid payload', 400));

    await expect(
      subsService.initiateCheckout(actorA, { planId }, 'mode-b-4xx'),
    ).rejects.toThrow(HttpException);

    const [rec4xx] = await db
      .select()
      .from(schema.idempotencyRecords)
      .where(
        and(
          eq(schema.idempotencyRecords.tenantId, tenantId),
          eq(schema.idempotencyRecords.idempotencyKey, 'mode-b-4xx'),
        ),
      );
    expect(rec4xx).toBeUndefined();

    const [inv4xx] = await db
      .select()
      .from(schema.subscriptionInvoices)
      .where(eq(schema.subscriptionInvoices.tenantId, tenantId))
      .orderBy(sql`created_at DESC`)
      .limit(1);
    expect(inv4xx?.status).toBe('FAILED');

    // 5xx/timeout retains STARTED until lease expiry
    mockFlw.createPaymentSession = vi
      .fn()
      .mockRejectedValue(new FlutterwaveApiError('Gateway timeout', 504));

    await expect(
      subsService.initiateCheckout(actorA, { planId }, 'mode-b-5xx'),
    ).rejects.toThrow(HttpException);

    const [rec5xx] = await db
      .select()
      .from(schema.idempotencyRecords)
      .where(
        and(
          eq(schema.idempotencyRecords.tenantId, tenantId),
          eq(schema.idempotencyRecords.idempotencyKey, 'mode-b-5xx'),
        ),
      );
    expect(rec5xx?.status).toBe('STARTED');
  });

  it('TEST-SEC-IDEMP-006: Mode B reclaim checks verifyTransactionByReference for expired STARTED and starts new generation for expired COMPLETED', async () => {
    const verifyMock = vi.fn().mockResolvedValue(null);
    const createMock = vi.fn().mockResolvedValue({
      link: 'https://checkout.flutterwave.com/pay/gen2',
    });

    const subsService = new SubscriptionsService(
      db as unknown as Database,
      {
        createPaymentSession: createMock,
        verifyTransactionByReference: verifyMock,
      } as unknown as FlutterwaveService,
      undefined,
      idempotencyService,
    );

    // Seed an expired STARTED row (generation 1) + its PENDING invoice
    const keyStarted = 'reclaim-started-key';
    const prevTxRef = idempotencyService.deriveTxRef(
      tenantId,
      actorA.authUserId,
      keyStarted,
      1,
    );
    const fp = idempotencyService.computeFingerprint({
      method: 'POST',
      path: '/api/v1/subscriptions/checkout',
      body: { planId },
    });

    await db.insert(schema.idempotencyRecords).values({
      tenantId,
      actorAuthUserId: actorA.authUserId,
      idempotencyKey: keyStarted,
      operation: 'SUBSCRIPTION_CHECKOUT',
      requestFingerprint: fp,
      status: 'STARTED',
      generation: 1,
      expiresAt: new Date(Date.now() - 10_000),
    });
    await db.insert(schema.subscriptionInvoices).values({
      tenantId,
      planId,
      invoiceNumber: 'INV-OLD-1',
      amount: '15000.00',
      currency: 'NGN',
      status: 'PENDING',
      txRef: prevTxRef,
    });

    const res = await subsService.initiateCheckout(
      actorA,
      { planId },
      keyStarted,
    );

    expect(verifyMock).toHaveBeenCalledWith(prevTxRef);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(res.txRef).not.toBe(prevTxRef);
    expect(res.txRef).toBe(
      idempotencyService.deriveTxRef(
        tenantId,
        actorA.authUserId,
        keyStarted,
        2,
      ),
    );

    // (b) Expired COMPLETED row (>24h) -> skips verifyTransactionByReference, starts gen 2 with new txRef
    verifyMock.mockClear();
    createMock.mockClear();

    const keyCompleted = 'reclaim-completed-key';
    const completedTxRef = idempotencyService.deriveTxRef(
      tenantId,
      actorA.authUserId,
      keyCompleted,
      1,
    );
    await db.insert(schema.idempotencyRecords).values({
      tenantId,
      actorAuthUserId: actorA.authUserId,
      idempotencyKey: keyCompleted,
      operation: 'SUBSCRIPTION_CHECKOUT',
      requestFingerprint: fp,
      status: 'COMPLETED',
      generation: 1,
      responseStatus: '200',
      responseBody: {
        paymentLink: 'https://old',
        txRef: completedTxRef,
        invoiceId: 'old-inv',
      },
      expiresAt: new Date(Date.now() - 10_000),
    });
    await db.insert(schema.subscriptionInvoices).values({
      tenantId,
      planId,
      invoiceNumber: 'INV-OLD-2',
      amount: '15000.00',
      currency: 'NGN',
      status: 'PENDING',
      txRef: completedTxRef,
    });

    const res2 = await subsService.initiateCheckout(
      actorA,
      { planId, interval: 'MONTHLY' },
      keyCompleted,
    );
    expect(verifyMock).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(res2.txRef).toBe(
      idempotencyService.deriveTxRef(
        tenantId,
        actorA.authUserId,
        keyCompleted,
        2,
      ),
    );
  });
});
