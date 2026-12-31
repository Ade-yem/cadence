// @vitest-environment jsdom
/**
 * @file Phase 5.3 tests for Business Overview and Business Logs pages.
 * Covers ADM-02.1..02.5, ADM-05.4..05.6 (TEST-ADM-010).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { mockApi, renderAdmin } from './harness';
import { BusinessOverviewPage } from '../overview/BusinessOverviewPage';
import { BusinessLogsPage } from '../logs/BusinessLogsPage';

afterEach(cleanup);

describe('Business Overview & Logs (ADM-02, ADM-05)', () => {
  it('TEST-ADM-010: shows the four set-up steps when a business has no products, materials or staff', async () => {
    const { api } = mockApi({
      'GET /api/v1/reports/overview': {
        date: '2026-12-31',
        isToday: true,
        needsSetup: true,
        setup: { hasProducts: false, hasMaterials: false, hasStaff: false },
        money: {
          orderPayments: '0.0000',
          repayments: '0.0000',
          otherIncome: '0.0000',
          paidOut: '0.0000',
          net: '0.0000',
        },
        attention: [],
        onDuty: [],
        handovers: [],
        ordersByStatus: [],
        production: { actual: '0.0000', expected: '0.0000' },
      },
    });
    renderAdmin(<BusinessOverviewPage />, { api });

    expect(await screen.findByText('Finish setting up your business')).toBeTruthy();
    expect(screen.getByText('Add your products')).toBeTruthy();
    expect(screen.getByText('Add your materials')).toBeTruthy();
    expect(screen.getByText('Invite your staff')).toBeTruthy();
    expect(screen.getByText('Review departments and branches')).toBeTruthy();
  });

  it('TEST-ADM-010: hides live lists when viewing an earlier day', async () => {
    const { api } = mockApi({
      'GET /api/v1/reports/overview': {
        date: '2026-12-20',
        isToday: false,
        needsSetup: false,
        setup: { hasProducts: true, hasMaterials: true, hasStaff: true },
        money: {
          orderPayments: '10000.0000',
          repayments: '2000.0000',
          otherIncome: '500.0000',
          paidOut: '1000.0000',
          net: '11500.0000',
        },
        attention: [],
        onDuty: [],
        handovers: [],
        ordersByStatus: [{ status: 'FULFILLED', count: 3 }],
        production: { actual: '50.0000', expected: '50.0000' },
      },
    });
    renderAdmin(<BusinessOverviewPage />, { api });

    expect(await screen.findByText('11500.0000')).toBeTruthy();
    expect(screen.queryByText('Needs attention')).toBeNull();
    expect(screen.queryByText('On duty now')).toBeNull();
  });

  it('ADM-05.4..05.5: renders read-only logs with Download CSV button', async () => {
    const { api } = mockApi({
      'GET /api/v1/activity': {
        data: [
          {
            id: 'act-1',
            type: 'ORDER_TAKEN',
            occurredAt: '2026-12-31T08:00:00.000Z',
            title: 'ORD-001 taken',
            actorName: 'Adeola',
            departmentName: 'Reception',
            detail: 'Walk-in customer',
            amount: '1200.0000',
            currency: 'NGN',
            status: 'RECORDED',
            targetKind: 'order',
            targetId: 'ord-1',
          },
        ],
        page: { limit: 50, nextCursor: null },
      },
    });
    renderAdmin(<BusinessLogsPage />, { api });

    expect(await screen.findByText('ORD-001 taken')).toBeTruthy();
    expect(screen.getByRole('button', { name: /download csv/i })).toBeTruthy();
  });
});
