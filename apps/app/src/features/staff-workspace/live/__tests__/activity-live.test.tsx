// @vitest-environment jsdom
/**
 * @file TEST-MWP-ACT-005: Department activity page grouping by day and type filter.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { open, page } from './harness';

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

const STORE = ['items:read', 'suppliers:read', 'procurement:read', 'expenses:read'];

describe('TEST-MWP-ACT-005', () => {
  it('groups items by day and sends types[] query param when filtering', async () => {
    const { calls } = open({
      type: 'STORE',
      path: '/history',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': page([]),
        'GET /api/v1/suppliers': page([]),
        'GET /api/v1/activity': {
          data: [
            {
              id: 'rc-1',
              type: 'RECEIPT_POSTED',
              occurredAt: '2026-12-16T10:00:00.000Z',
              title: 'Delivery RCV-000001',
              actorName: 'Sam Staff',
              amount: '10000.0000',
              currency: 'NGN',
              status: 'POSTED',
              target: { kind: 'receipt', id: 'rc-1' },
            },
            {
              id: 'ex-1',
              type: 'CASH_APPROVED',
              occurredAt: '2026-12-15T14:00:00.000Z',
              title: 'Cash EXP-000001',
              actorName: 'Sam Staff',
              amount: '1500.0000',
              currency: 'NGN',
              status: 'APPROVED',
              target: { kind: 'expense', id: 'ex-1' },
            },
          ],
          page: { limit: 50, nextCursor: null },
        },
      },
    });

    await screen.findByText('Delivery RCV-000001');
    expect(screen.getByRole('heading', { name: '2026-12-16' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '2026-12-15' })).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Deliveries' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.url.pathname === '/api/v1/activity' &&
            c.url.searchParams.getAll('types').includes('RECEIPT_POSTED')
        )
      ).toBe(true)
    );
  });
});
