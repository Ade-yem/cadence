// @vitest-environment jsdom
/**
 * @file TEST-MOD-PRC/PRD/CRD/INV/DET: row-detail modals on Procurement, Production, Credits and
 * Inventory, all through the one RecordModal flow.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { ApiError } from '@repo/ui/api/http';
import { BusinessOperationsPage } from '../operations/BusinessOperationsPage';
import { mockApi, renderAdmin } from './harness';
import fixtures from './fixtures/week-2-responses.json';

beforeAll(() =>
  Promise.all([
    import('../operations/views/ProcurementView'),
    import('../operations/views/ProductionView'),
    import('../operations/views/CreditsView'),
    import('../operations/views/InventoryView'),
  ])
);
afterEach(cleanup);

const permissions = [
  'procurement:read',
  'production:read',
  'customers:ledger:read',
  'customers:read',
  'orders:read',
  'inventory:raw:read',
  'inventory:read',
  'inventory:movements:read',
  'items:read',
  'departments:read',
];
const customer = fixtures.customers.data[0]!;
const receipt = fixtures.receipts.data[0]!;
const po = fixtures.purchaseOrders.data[0]!;
const batch = fixtures.batch;
const balance = fixtures.balances.data[0]!;

function visit(module: string, routes: Record<string, unknown> = {}) {
  const { api, calls } = mockApi({
    'GET /api/v1/inventory/balances': fixtures.balances,
    'GET /api/v1/inventory/movements': fixtures.movements,
    'GET /api/v1/procurement/receipts': fixtures.receipts,
    'GET /api/v1/procurement/purchase-orders': fixtures.purchaseOrders,
    'GET /api/v1/production/batches': fixtures.batches,
    'GET /api/v1/customers': fixtures.customers,
    'GET /api/v1/items': fixtures.items,
    'GET /api/v1/departments': fixtures.departments,
    ...routes,
  });
  renderAdmin(
    <Routes>
      <Route path="/business/operations/:moduleKey" element={<BusinessOperationsPage />} />
    </Routes>,
    {
      api,
      route: `/business/operations/${module}`,
      patch: { permissions, enabledModules: [module] },
    }
  );
  return calls;
}

it('TEST-MOD-PRC-001 a purchase order opens its lines and receipts', async () => {
  visit('procurement', {
    [`GET /api/v1/procurement/purchase-orders/${po.id}`]: {
      ...po,
      receipts: [
        {
          id: 'r1',
          number: 'RCV-000009',
          receivedOn: '2026-12-11',
          status: 'POSTED',
          totalAmount: '8500.0000',
          currency: 'NGN',
        },
      ],
    },
  });
  await userEvent.setup().click(await screen.findByRole('button', { name: `View ${po.number}` }));
  const dialog = await screen.findByRole('dialog', { name: `Purchase order ${po.number}` });
  expect(await within(dialog).findByRole('table', { name: 'Purchase order lines' })).toBeTruthy();
  expect(within(dialog).getByText('RCV-000009')).toBeTruthy();
});

it('TEST-MOD-PRC-002 a reversed receipt shows its reason', async () => {
  visit('procurement', {
    [`GET /api/v1/procurement/receipts/${receipt.id}`]: {
      ...receipt,
      status: 'REVERSED',
      reversalReason: 'Wrong branch',
    },
  });
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: `View ${receipt.number}` }));
  const dialog = await screen.findByRole('dialog', { name: `Receipt ${receipt.number}` });
  expect(await within(dialog).findByText(/Reversed: Wrong branch/)).toBeTruthy();
  expect(within(dialog).getByRole('table', { name: 'Receipt lines' })).toBeTruthy();
});

it('TEST-MOD-PRD-001 a batch shows materials, output with variance, and waste', async () => {
  visit('production', { [`GET /api/v1/production/batches/${batch.id}`]: batch });
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: `View ${batch.number}` }));
  const dialog = await screen.findByRole('dialog', { name: `Batch ${batch.number}` });
  expect(await within(dialog).findByRole('table', { name: 'Batch materials' })).toBeTruthy();
  expect(within(dialog).getByRole('table', { name: 'Batch output' })).toBeTruthy();
  expect(within(dialog).getByRole('columnheader', { name: 'Variance' })).toBeTruthy();
  expect(within(dialog).getByText(/spoiled/i)).toBeTruthy();
});

const ledgerRoute = { [`GET /api/v1/customers/${customer.id}/ledger`]: fixtures.ledger };
const orderRoute = {
  [`GET /api/v1/orders/${fixtures.order.id}`]: { ...fixtures.order, createdByName: 'Adeola' },
};

it('TEST-MOD-CRD-001 a ledger entry opens, and its order opens above it', async () => {
  visit('credits', { ...ledgerRoute, ...orderRoute });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View ${customer.displayName}` }));
  const ledger = await screen.findByRole('dialog', { name: `Ledger for ${customer.displayName}` });
  await user.click(await within(ledger).findByRole('button', { name: /View entry/ }));
  const entry = await screen.findByRole('dialog', { name: /Ledger entry/ });
  await user.click(within(entry).getByRole('button', { name: 'View order' }));
  expect(await screen.findByRole('dialog', { name: 'Order' })).toBeTruthy();
  expect(await screen.findByText('Family Loaf')).toBeTruthy();
  expect(screen.getAllByRole('dialog')).toHaveLength(3);
});

it('TEST-MOD-CRD-002 closing the top modal leaves the one below open', async () => {
  visit('credits', { ...ledgerRoute, ...orderRoute });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View ${customer.displayName}` }));
  const ledger = await screen.findByRole('dialog', { name: /Ledger for/ });
  await user.click(await within(ledger).findByRole('button', { name: /View entry/ }));
  await screen.findByRole('dialog', { name: /Ledger entry/ });
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
  expect(screen.getByRole('dialog', { name: /Ledger for/ })).toBeTruthy();
});

it('TEST-MOD-CRD-003 the ledger loads only on selection, once', async () => {
  const calls = visit('credits', ledgerRoute);
  await screen.findByRole('button', { name: `View ${customer.displayName}` });
  expect(calls.filter(({ url }) => url.pathname.endsWith('/ledger'))).toHaveLength(0);
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: `View ${customer.displayName}` }));
  expect(await screen.findByText('0–7 days')).toBeTruthy();
  expect(calls.filter(({ url }) => url.pathname.endsWith('/ledger'))).toHaveLength(1);
});

it("TEST-MOD-INV-001 a stock row opens that item's movements for the department", async () => {
  const calls = visit('inventory');
  await userEvent.setup().click(
    await screen.findByRole('button', {
      name: `View ${balance.itemName} in ${balance.departmentName}`,
    })
  );
  const dialog = await screen.findByRole('dialog', {
    name: `${balance.itemName} · ${balance.departmentName}`,
  });
  expect(await within(dialog).findByRole('table', { name: 'Item movements' })).toBeTruthy();
  const request = calls.find(
    ({ url }) =>
      url.pathname.endsWith('/inventory/movements') &&
      url.searchParams.get('itemId') === balance.itemId
  );
  expect(request?.url.searchParams.get('departmentId')).toBe(balance.departmentId);
});

it('TEST-MOD-DET-001 a failed detail shows an error and Retry inside the modal', async () => {
  let fail = true;
  visit('production', {
    [`GET /api/v1/production/batches/${batch.id}`]: () => {
      if (fail) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Unavailable');
      return batch;
    },
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View ${batch.number}` }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText('Could not load records')).toBeTruthy();
  fail = false;
  await user.click(within(dialog).getByRole('button', { name: /retry/i }));
  expect(await within(dialog).findByRole('table', { name: 'Batch output' })).toBeTruthy();
});

it('TEST-MOD-DET-002 clicking an inner button does not also open the row twice', async () => {
  const calls = visit('production', { [`GET /api/v1/production/batches/${batch.id}`]: batch });
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: `View ${batch.number}` }));
  await screen.findByRole('dialog');
  expect(
    calls.filter(({ url }) => url.pathname === `/api/v1/production/batches/${batch.id}`)
  ).toHaveLength(1);
});
