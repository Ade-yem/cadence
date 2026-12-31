import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrosspointService } from './crosspoint.service.js';

describe('CrosspointService', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.NODE_ENV = 'test';
    process.env.CROSSPOINT_ENVIRONMENT = 'sandbox';
    delete process.env.CROSSPOINT_BASE_URL;
    process.env.CROSSPOINT_ACCESS_TOKEN = 'cxp_test_oat_secret_123';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('refuses a live token outside production (CPSUB-NF-09)', () => {
    process.env.NODE_ENV = 'development';
    process.env.CROSSPOINT_ACCESS_TOKEN = 'cxp_oat_live_secret_123';
    const service = new CrosspointService();
    expect(() => service.assertEnvironmentMode()).toThrow(/live token/i);
  });

  it('refuses a sandbox token in production (CPSUB-NF-09)', () => {
    process.env.NODE_ENV = 'production';
    process.env.CROSSPOINT_ACCESS_TOKEN = 'cxp_test_oat_secret_123';
    const service = new CrosspointService();
    expect(() => service.assertEnvironmentMode()).toThrow(/sandbox token/i);
  });

  it('initializes a naira checkout using POST /v1/naira/checkouts and top-level authorization_url', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          authorization_url: 'https://app.crosspoint.finance/checkout/cxp_cs_123',
          access_code: 'cxp_cs_123',
          reference: 'sub_ref_001',
          checkout_id: '2b1e6c0e-8f3a-4d57-9a8e-1c2d3e4f5a6b',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const service = new CrosspointService();
    const result = await service.createCheckout({
      reference: 'sub_ref_001',
      amountKobo: 1_500_000,
      currency: 'NGN',
      customerEmail: 'owner@bakery.ng',
      callbackUrl: 'https://app.cadence.test/business/subscriptions/callback',
      idempotencyKey: 'idem-001',
      description: 'Growth Plan (Monthly)',
    });

    expect(result).toEqual({
      providerRef: 'sub_ref_001',
      paymentLink: 'https://app.crosspoint.finance/checkout/cxp_cs_123',
      checkoutId: '2b1e6c0e-8f3a-4d57-9a8e-1c2d3e4f5a6b',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      'https://sandbox-api.crosspoint.finance/v1/naira/checkouts',
    );
    expect((init?.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'idem-001',
    );
    expect(JSON.parse(String(init?.body))).toMatchObject({
      email: 'owner@bakery.ng',
      amount: 1_500_000,
      reference: 'sub_ref_001',
      callback_url: 'https://app.cadence.test/business/subscriptions/callback',
    });
  });

  it('verifies a naira payment via GET /v1/naira/checkouts/verify/{reference}', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          reference: 'sub_ref_001',
          status: 'success',
          amount: 1_500_000,
          currency: 'ngn',
          checkout_id: '2b1e6c0e-8f3a-4d57-9a8e-1c2d3e4f5a6b',
          order_id: 'ord_999',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const service = new CrosspointService();
    const verified = await service.verifyPayment('sub_ref_001');
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      'https://sandbox-api.crosspoint.finance/v1/naira/checkouts/verify/sub_ref_001',
    );
    expect(verified).toEqual({
      reference: 'sub_ref_001',
      status: 'SUCCEEDED',
      amountKobo: 1_500_000,
      currency: 'NGN',
      providerTransactionId: 'ord_999',
      checkoutId: '2b1e6c0e-8f3a-4d57-9a8e-1c2d3e4f5a6b',
    });
  });

  it('maps abandoned and failed statuses to FAILED and pending to PENDING', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            reference: 'r1',
            status: 'abandoned',
            amount: 500000,
            currency: 'ngn',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            reference: 'r2',
            status: 'pending',
            amount: 500000,
            currency: 'ngn',
          }),
          { status: 200 },
        ),
      );

    const service = new CrosspointService();
    expect((await service.verifyPayment('r1')).status).toBe('FAILED');
    expect((await service.verifyPayment('r2')).status).toBe('PENDING');
  });

  it('throws a safe error when Crosspoint responds with an error status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Internal failure' }), {
        status: 502,
      }),
    );

    const service = new CrosspointService();
    await expect(service.verifyPayment('sub_ref_001')).rejects.toThrow(
      /crosspoint/i,
    );
  });
});
