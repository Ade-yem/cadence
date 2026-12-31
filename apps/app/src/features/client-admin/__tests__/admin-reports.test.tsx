// @vitest-environment jsdom
/**
 * @file Phase 6.3 tests for Reports page (ADM-06.1..06.7, TEST-ADM-026).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { mockApi, renderAdmin } from './harness';
import { ReportsHistoryPage } from '../reports/ReportsHistoryPage';

afterEach(cleanup);

const baseReport = {
  view: 'summary',
  period: { from: '2026-12-25', to: '2026-12-31' },
  previousPeriod: { from: '2026-12-18', to: '2026-12-24' },
  totals: {
    sales: { current: '15000.0000', previous: '12000.0000' },
    expenses: { current: '3000.0000', previous: '2500.0000' },
    net: { current: '12000.0000', previous: '9500.0000' },
    cashVariance: { current: '-200.0000', handoverCount: 2 },
  },
  findings: [
    {
      kind: 'BEST_SELLER',
      title: 'Best seller: Family Loaf',
      detail: '60.0% of sales in this period.',
      link: '/business/reports?tab=sales',
    },
  ],
  salesByProduct: [
    { name: 'Family Loaf', quantity: '10', total: '9000.0000' },
    { name: 'Croissant', quantity: '5', total: '6000.0000' },
  ],
  productionByProduct: [],
  stockVariances: [],
};

describe('Reports page (ADM-06, TEST-ADM-026)', () => {
  it('renders totals, findings, and a matching data table for the chart', async () => {
    const { api } = mockApi({
      'GET /api/v1/reports/summary': baseReport,
      'GET /api/v1/reports/sales': { ...baseReport, view: 'sales' },
    });
    renderAdmin(<ReportsHistoryPage />, { api });

    expect(await screen.findByText('15000.0000')).toBeTruthy();
    expect(screen.getByText('Best seller: Family Loaf')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Sales' }));
    expect(await screen.findByRole('cell', { name: 'Family Loaf' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '9000.0000' })).toBeTruthy();
  });

  it('shows a failed state with Try again and recovers', async () => {
    let fail = true;
    const { api } = mockApi({
      'GET /api/v1/reports/summary': () => {
        if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Report unavailable');
        return baseReport;
      },
    });
    renderAdmin(<ReportsHistoryPage />, { api });

    expect(await screen.findByText('Could not load report')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('15000.0000')).toBeTruthy();
  });
});
