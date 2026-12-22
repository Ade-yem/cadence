// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubscriptionsPage } from '../subscriptions/SubscriptionsPage';
import { SubscriptionCallbackPage } from '../subscriptions/SubscriptionCallbackPage';
import { mockApi, renderAdmin, TENANT_ID } from './harness';
import type { Call } from './harness';

afterEach(cleanup);

const growth = {
  id: 'growth-monthly',
  code: 'GROWTH_MONTHLY',
  name: 'Growth Monthly',
  tier: 'GROWTH',
  priceAmount: '35000.00',
  currency: 'NGN',
  interval: 'MONTHLY',
  maxStaff: 20,
  maxBranches: 3,
  maxDepartments: 15,
  enabledModules: ['inventory', 'production'],
  active: true,
};
const yearly = { ...growth, id: 'growth-yearly', name: 'Growth Yearly', interval: 'YEARLY' };
const custom = {
  ...growth,
  id: 'operations-demo',
  name: 'Operations demo',
  tier: 'ENTERPRISE',
  active: false,
  priceAmount: '0.00',
  maxStaff: 30,
  enabledModules: ['procurement', 'production'],
};
const current = {
  plan: custom,
  planId: custom.id,
  status: 'ACTIVE',
  currentPeriodEnd: '2027-01-30T00:00:00Z',
  entitlements: { ...custom, maxDepartments: 20, isMultiBranchSupported: true },
};

describe('Business subscriptions', () => {
  it('shows an assigned private plan and its perks alongside a filterable public catalog', async () => {
    const { api } = mockApi({
      'GET /api/v1/subscriptions/current': current,
      'GET /api/v1/subscriptions/plans': [growth, yearly, custom],
    });
    renderAdmin(<SubscriptionsPage />, { api });

    const assigned = await screen.findByRole('region', { name: 'Current plan' });
    expect(within(assigned).getByText('Operations demo')).toBeTruthy();
    expect(within(assigned).getByText('30')).toBeTruthy();
    expect(within(assigned).getByText('20')).toBeTruthy();
    expect(within(assigned).getByText('Procurement')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose Operations demo' })).toBeNull();

    expect(screen.getByRole('heading', { name: 'Growth Monthly' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(screen.getByRole('heading', { name: 'Growth Yearly' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Growth Monthly' })).toBeNull();
  });

  it('reuses the checkout idempotency key and reads the server status for a recovered payment', async () => {
    const checkout = vi
      .fn<(call: Call) => unknown>()
      .mockRejectedValueOnce(new Error('Connection interrupted'))
      .mockResolvedValueOnce({ paymentLink: '', txRef: 'SUB-previous', invoiceId: 'invoice-1' });
    const { api, calls } = mockApi({
      'GET /api/v1/subscriptions/current': current,
      'GET /api/v1/subscriptions/plans': [growth],
      'POST /api/v1/subscriptions/checkout': checkout,
      'GET /api/v1/subscriptions/checkout/status': { status: 'PAID' },
    });
    renderAdmin(
      <Routes>
        <Route path="/business/subscriptions" element={<SubscriptionsPage />} />
        <Route path="/business/subscriptions/callback" element={<SubscriptionCallbackPage />} />
      </Routes>,
      { api, route: '/business/subscriptions' }
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Choose Growth Monthly' }));
    const confirm = screen.getByRole('button', { name: 'Continue to checkout' });
    fireEvent.click(confirm);
    await screen.findByText('Connection interrupted');
    fireEvent.click(confirm);
    await screen.findByText('Payment confirmed. Your subscription has been updated.');
    const posts = calls.filter((call) => call.options.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0]?.options).toMatchObject({
      body: { planId: growth.id, interval: 'MONTHLY' },
      scope: { tenantId: TENANT_ID },
      idempotencyKey: expect.any(String),
    });
    expect(posts[1]?.options.idempotencyKey).toBe(posts[0]?.options.idempotencyKey);
    expect(calls.some((call) => call.url.searchParams.get('tx_ref') === 'SUB-previous')).toBe(true);
  });

  it('does not treat a successful browser redirect as a confirmed payment', async () => {
    const { api } = mockApi({ 'GET /api/v1/subscriptions/checkout/status': { status: 'PENDING' } });
    renderAdmin(<SubscriptionCallbackPage />, {
      api,
      route: '/business/subscriptions/callback?status=successful&tx_ref=SUB-unpaid',
    });
    expect(
      await screen.findByText('Waiting for Flutterwave to confirm your payment.')
    ).toBeTruthy();
    expect(screen.queryByText(/Payment confirmed/)).toBeNull();
  });

  it('shows when checkout closes without a confirmed payment', async () => {
    const { api } = mockApi({ 'GET /api/v1/subscriptions/checkout/status': { status: 'PENDING' } });
    renderAdmin(<SubscriptionCallbackPage />, {
      api,
      route: '/business/subscriptions/callback?status=failed&tx_ref=SUB-closed',
    });
    expect(await screen.findByText('Checkout closed before payment was confirmed.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to subscriptions' })).toBeTruthy();
  });

  it('restricts the subscriptions page to actors with billing read permission', async () => {
    const { api, calls } = mockApi({});
    renderAdmin(<SubscriptionsPage />, { api, patch: { permissions: ['tenant:read'] } });
    await waitFor(() => expect(screen.getByText('Permission Denied')).toBeTruthy());
    expect(calls.some((call) => call.url.pathname.endsWith('/subscriptions/plans'))).toBe(false);
  });
});
