// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Route, Routes } from 'react-router';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { ApiError } from '@repo/ui/api/http';
import { BACKEND_PERMISSION_ALIASES, MODULE_VIEW_PERMISSIONS } from '../permissions';
import { BusinessOperationsPage } from '../operations/BusinessOperationsPage';
import { ReportsHistoryPage } from '../reports/ReportsHistoryPage';
import { SalesTrendCard } from '../overview/components/SalesTrendCard';
import { StockAlertsCard } from '../overview/components/StockAlertsCard';
import { mockApi, pageOf, renderAdmin, type Call, type Route as MockRoute } from './harness';
import fixtures from './fixtures/week-2-responses.json';

beforeAll(() => {
  // These suites exercise the panels after their route chunks load.
  return Promise.all([
    import('../operations/views/InventoryView'),
    import('../operations/views/ProcurementView'),
    import('../operations/views/ProductionView'),
    import('../operations/views/OrdersView'),
    import('../operations/views/SalesView'),
    import('../operations/views/PaymentsView'),
    import('../operations/views/CreditsView'),
  ]);
});
afterEach(cleanup);

const aliases = {
  inventory: ['inventory:raw:read', 'inventory:read'],
  procurement: ['procurement:read'],
  production: ['production:read'],
  orders: ['orders:read'],
  sales: ['orders:read'],
  payments: ['expenses:read', 'orders:read'],
  credits: ['customers:ledger:read'],
} as const;
type Module = keyof typeof aliases;

const permissions = [
  ...new Set(Object.values(aliases).flat()),
  'inventory:movements:read',
  'incidents:read',
  'items:read',
  'customers:read',
  'departments:read',
  'audit:read',
];
const routes = {
  'GET /api/v1/inventory/balances': fixtures.balances,
  'GET /api/v1/inventory/movements': fixtures.movements,
  'GET /api/v1/procurement/receipts': fixtures.receipts,
  'GET /api/v1/procurement/purchase-orders': fixtures.purchaseOrders,
  'GET /api/v1/production/batches': fixtures.batches,
  [`GET /api/v1/production/batches/${fixtures.batch.id}`]: fixtures.batch,
  'GET /api/v1/orders': fixtures.orders,
  [`GET /api/v1/orders/${fixtures.order.id}`]: fixtures.order,
  'GET /api/v1/expenses': fixtures.expenses,
  'GET /api/v1/customers': fixtures.customers,
  [`GET /api/v1/customers/${fixtures.customers.data[0].id}/ledger`]: fixtures.ledger,
  'GET /api/v1/items': fixtures.items,
  'GET /api/v1/departments': fixtures.departments,
};
const visit = (
  module: Module,
  overrides: Record<string, unknown> = {},
  enabledModules: string[] = [module]
) => {
  const { api, calls } = mockApi({ ...routes, ...overrides });
  renderAdmin(
    <Routes>
      <Route path="/business/operations/:moduleKey" element={<BusinessOperationsPage />} />
    </Routes>,
    { api, route: `/business/operations/${module}`, patch: { permissions, enabledModules } }
  );
  return calls;
};
const forbidden: MockRoute = () => {
  throw new ApiError(403, 'SCOPE_FORBIDDEN', 'Forbidden');
};
const failed: MockRoute = () => {
  throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Unavailable');
};

it('TEST-W2C-OPS-001 renders balances and movements', async () => {
  visit('inventory');
  expect(await screen.findByRole('table', { name: 'Stock balances' })).toBeTruthy();
  expect(await screen.findByRole('table', { name: 'Recent movements' })).toBeTruthy();
  expect(screen.getAllByText('Flour').length).toBeGreaterThan(0);
});

it('TEST-W2C-OPS-002 renders receipts and flags an overdue PO', async () => {
  visit('procurement');
  expect(await screen.findByText('W2C-RCV-1')).toBeTruthy();
  expect(await screen.findByText('Overdue')).toBeTruthy();
});

it('TEST-W2C-OPS-003 displays batch yield, waste and transfer status', async () => {
  visit('production');
  expect(await screen.findByText(/accepted with discrepancy/i)).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: 'Yield variance' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: `View ${fixtures.batch.number}` }));
  expect(await screen.findByText(/spoiled/i)).toBeTruthy();
});

it('TEST-W2C-OPS-004 shows order status, total and dispatch detail', async () => {
  visit('orders');
  expect(await screen.findByText('NGN 3,600.00')).toBeTruthy();
  expect(screen.getByText('Credit approved pending dispatch')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: `View ${fixtures.order.number}` }));
  expect(await screen.findByText('Family Loaf')).toBeTruthy();
});

it('TEST-W2C-OPS-005 requests the sales filter and displays tenders', async () => {
  const calls = visit('sales');
  expect(await screen.findByText('NGN 2,600.00')).toBeTruthy();
  expect(
    calls.find(({ url }) => url.pathname.endsWith('/orders'))?.url.searchParams.get('status')
  ).toBe('PAID_PENDING_DISPATCH,CREDIT_APPROVED_PENDING_DISPATCH,PUSHED,FULFILLED');
});

it('TEST-W2C-OPS-006 displays expense approval status and selected order tenders', async () => {
  visit('payments');
  expect(await screen.findByText('Van diesel')).toBeTruthy();
  expect(screen.getByText(/pending approval|^approved$/i)).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: `View ${fixtures.order.number}` }));
  expect(await screen.findByText('NGN 2,600.00')).toBeTruthy();
});

it('TEST-W2C-OPS-007 loads the ledger only on customer selection', async () => {
  const calls = visit('credits');
  const select = await screen.findByRole('button', { name: 'View Ade Stores' });
  expect(calls.filter(({ url }) => url.pathname.endsWith('/ledger'))).toHaveLength(0);
  fireEvent.click(select);
  expect(await screen.findByText('0–7 days')).toBeTruthy();
  expect(screen.getByText('Balance')).toBeTruthy();
  expect(calls.filter(({ url }) => url.pathname.endsWith('/ledger'))).toHaveLength(1);
});

it('TEST-W2C-OPS-008 isolates a forbidden panel', async () => {
  visit('procurement', { 'GET /api/v1/procurement/purchase-orders': forbidden });
  expect(await screen.findByText('Permission denied')).toBeTruthy();
  expect(await screen.findByText('W2C-RCV-1')).toBeTruthy();
});

it('TEST-W2C-OPS-009 sends the next offset page and movement cursor', async () => {
  const calls = visit('inventory', {
    'GET /api/v1/inventory/balances': ({ url }: Call) =>
      pageOf(fixtures.balances.data, Number(url.searchParams.get('page')), 25, 40),
    'GET /api/v1/inventory/movements': ({ url }: Call) => ({
      ...fixtures.movements,
      data: url.searchParams.has('cursor') ? [] : fixtures.movements.data,
      page: { limit: 50, nextCursor: url.searchParams.has('cursor') ? null : 'older' },
    }),
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Next page' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  await waitFor(() =>
    expect(calls.some(({ url }) => url.searchParams.get('page') === '2')).toBe(true)
  );
  expect(calls.some(({ url }) => url.searchParams.get('cursor') === 'older')).toBe(true);
});

const primary = {
  inventory: 'inventory/balances',
  procurement: 'procurement/receipts',
  production: 'production/batches',
  orders: 'orders',
  sales: 'orders',
  payments: 'expenses',
  credits: 'customers',
} as const;
const emptyTitles = {
  inventory: 'No stock balances',
  procurement: 'No receipts',
  production: 'No batches',
  orders: 'No orders',
  sales: 'No sales',
  payments: 'No expenses',
  credits: 'No customers',
} as const;
it.each(Object.keys(primary) as Module[])(
  'TEST-W2C-OPS-010 %s loads, displays empty and remains read-only',
  async (module) => {
    let resolveFirst!: (value: unknown) => void;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    visit(module, {
      [`GET /api/v1/${primary[module]}`]: () => {
        return first;
      },
    });
    expect(await screen.findByText('Loading records…')).toBeTruthy();
    resolveFirst(pageOf([]));
    expect(await screen.findByText(emptyTitles[module])).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /^(create|approve|reverse|push|fulfil)/i })
    ).toBeNull();
  }
);

it.each(Object.keys(primary) as Module[])(
  '%s handles server errors, retries and denies access',
  async (module) => {
    let requests = 0;
    visit(module, {
      [`GET /api/v1/${primary[module]}`]: (call: Call) =>
        ++requests === 1 ? failed(call) : forbidden(call),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Permission denied')).toBeTruthy();
    expect(requests).toBe(2);
  }
);

it('TEST-W2C-OPS-011 gates disabled modules before fetching', async () => {
  const calls = visit('production', {}, []);
  expect(await screen.findByText(/not included|not available/i)).toBeTruthy();
  expect(calls.some(({ url }) => url.pathname.includes('/production'))).toBe(false);
});

it('TEST-W2C-PERM-001 maps all view permissions to their API permissions', () => {
  for (const [module, expected] of Object.entries(aliases)) {
    expect(BACKEND_PERMISSION_ALIASES[MODULE_VIEW_PERMISSIONS[module as Module]]).toEqual(expected);
  }
});

const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const alerts = (days: number, zero: boolean, allowed = true) => {
  const { api, calls } = mockApi({
    ...routes,
    'GET /api/v1/incidents': pageOf(
      [{ ...fixtures.incidents.data[0], createdAt: daysAgo(days) }],
      1,
      25
    ),
    'GET /api/v1/inventory/balances': pageOf(
      fixtures.balances.data.map((row) => ({
        ...row,
        quantity: zero && row.itemName === 'Flour' ? '0.0000' : '1.0000',
      }))
    ),
  });
  renderAdmin(<StockAlertsCard />, {
    api,
    patch: {
      permissions: allowed ? permissions : permissions.filter((key) => key !== 'incidents:read'),
    },
  });
  return calls;
};

it('TEST-W2C-ALR-001 displays recent incidents and active zero stock', async () => {
  alerts(2, true);
  expect(await screen.findByText('Transfer discrepancy')).toBeTruthy();
  expect(await screen.findByText('Flour')).toBeTruthy();
});

it('TEST-W2C-ALR-002 skips old incidents and shows the all-clear', async () => {
  alerts(8, false);
  expect(await screen.findByText('No stock alerts')).toBeTruthy();
});

it('TEST-W2C-ALR-003 does not request incidents without read permission', async () => {
  const calls = alerts(2, true, false);
  await waitFor(() =>
    expect(calls.some(({ url }) => url.pathname.endsWith('/departments'))).toBe(true)
  );
  expect(calls.some(({ url }) => url.pathname.endsWith('/incidents'))).toBe(false);
  expect(screen.queryByText('Transfer discrepancy')).toBeNull();
});

it('TEST-W2C-SCH-001 shows the Week 4 copy', () => {
  renderAdmin(<SalesTrendCard />, { api: mockApi().api });
  expect(screen.getByText('Sales trend arrives with owner analytics in Week 4.')).toBeTruthy();
});

it('TEST-W2C-SCH-002 shows the Week 3 copy', async () => {
  renderAdmin(<ReportsHistoryPage />, { api: mockApi().api, patch: { permissions } });
  fireEvent.click(await screen.findByRole('button', { name: /reconciliation & exports/i }));
  expect(screen.getByText('Shift reconciliation and exports arrive in Week 3.')).toBeTruthy();
});

it('TEST-W2C-SCH-003 contains no generic backend placeholders in the source', () => {
  const root = join(process.cwd(), 'src/features/client-admin');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.tsx') && !file.includes('__tests__')
  );
  expect(
    files.filter((file) => readFileSync(join(root, file), 'utf8').includes('Awaiting Backend API'))
  ).toEqual([]);
});
