// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-012 and error copy: gating from `/me` modules and plain-language errors.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { mockApi, pageOf, renderAdmin } from './harness';
import { getClientAdminNavGroups } from '../layout/nav-config';
import { BusinessOperationsPage } from '../operations/BusinessOperationsPage';
import { createApiClient } from '@repo/ui/api/http';

afterEach(cleanup);

const permissions = [
  'procurement:read',
  'production:read',
  'orders:read',
  'inventory:raw:read',
  'payments:create',
  'customers:credit:manage',
  'reconciliation:read',
];
const paths = (enabledModules: string[] | undefined) =>
  getClientAdminNavGroups({ subscription: undefined, permissions, enabledModules }).flatMap((g) =>
    g.items.map((i) => i.path)
  );

describe('TEST-OPW-CA-012 module gating', () => {
  it('hides modules that /me does not enable', () => {
    const result = paths(['orders']);
    expect(result).toContain('/business/operations/orders');
    expect(result).not.toContain('/business/operations/procurement');
    expect(result).not.toContain('/business/operations/production');
  });

  it('hides every operation when no module is enabled', () => {
    expect(paths([]).some((p) => p.startsWith('/business/operations/'))).toBe(false);
  });

  const visit = (module: string, enabledModules: string[]) => {
    const { api } = mockApi({ 'GET /api/v1/orders': pageOf([]) });
    renderAdmin(
      <Routes>
        <Route path="/business/operations/:moduleKey" element={<BusinessOperationsPage />} />
      </Routes>,
      {
        api,
        route: `/business/operations/${module}`,
        patch: { enabledModules, permissions: ['orders:read', 'production:read'] },
      }
    );
  };

  it('blocks a disabled module route even without subscription:read', async () => {
    visit('production', ['orders']);
    expect(
      (await screen.findAllByText(/upgrade|not included|not available/i)).length
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/awaiting backend/i)).toBeNull();
  });

  it('renders an enabled module route', async () => {
    visit('orders', ['orders']);
    expect(await screen.findByText('No orders')).toBeTruthy();
  });
});

describe('plain-language error copy', () => {
  it.each([
    ['PLAN_LIMIT_REACHED', 403, /plan limit/i],
    ['STALE_SETTINGS', 409, /changed by someone else/i],
    ['STALE_RECORD', 409, /changed by someone else/i],
    ['INVITATION_UNAVAILABLE', 410, /no longer available/i],
    ['ALREADY_MEMBER', 409, /already a member/i],
    ['RATE_LIMITED', 429, /wait/i],
    ['STOCK_INSUFFICIENT', 409, /not enough stock/i],
    ['LOCATION_INVALID', 422, /department/i],
    ['TENDER_EXCEEDS_TOTAL', 422, /more than the order total/i],
    ['CREDIT_CEILING_EXCEEDED', 422, /credit limit/i],
    ['REPAYMENT_EXCEEDS_BALANCE', 422, /owes/i],
  ])('maps %s', async (code, status, message) => {
    const api = createApiClient({
      fetcher: vi.fn(
        async () => new Response(JSON.stringify({ code, message: 'db details' }), { status })
      ) as never,
    });
    await expect(api.request('/api/v1/x')).rejects.toMatchObject({
      code,
      message: expect.stringMatching(message),
    });
  });

  it('sends the idempotency key header and rejects an unsafe key', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    const api = createApiClient({ fetcher: fetcher as never });
    await api.request('/api/v1/x', { method: 'POST', idempotencyKey: 'abc-1' });
    expect((fetcher.mock.calls[0] as never)[1]['headers']['Idempotency-Key']).toBe('abc-1');
    await expect(
      api.request('/api/v1/x', { method: 'POST', idempotencyKey: 'a\nb' })
    ).rejects.toThrow(/idempotency/i);
  });
});
