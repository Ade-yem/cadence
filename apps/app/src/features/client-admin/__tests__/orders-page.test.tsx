// @vitest-environment jsdom
/**
 * @file TEST-MOD-ORD-*, TEST-MOD-EXP-*: one Orders page whose rows open a full order modal, an
 * Expenses page in place of Payments, and no Sales page.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { ApiError } from '@repo/ui/api/http';
import { getClientAdminNavGroups } from '../layout/nav-config';
import { CLIENT_PERMISSIONS } from '../permissions';
import { BusinessOperationsPage } from '../operations/BusinessOperationsPage';
import { mockApi, renderAdmin } from './harness';
import fixtures from './fixtures/week-2-responses.json';

beforeAll(() =>
  Promise.all([
    import('../operations/views/OrdersView'),
    import('../operations/views/ExpensesView'),
    import('../operations/views/InventoryView'),
  ])
);
afterEach(cleanup);

const base = fixtures.order;
const at = (minutes: number) => `2026-12-21T15:${String(minutes).padStart(2, '0')}:00.000Z`;
const order = (patch: Record<string, unknown> = {}) => ({
  ...base,
  departmentName: 'Reception',
  dispatchDepartmentName: null,
  createdByName: 'Adeola',
  pushedByName: null,
  fulfilledByName: null,
  cancelledByName: null,
  ...patch,
});
const listOf = (row: object) => ({ ...fixtures.orders, data: [row] });

const permissions = ['orders:read', 'expenses:read', 'departments:read', 'items:read'];
function visit(module: string, routes: Record<string, unknown>, modules = ['orders', 'payments']) {
  const { api, calls } = mockApi({
    'GET /api/v1/orders': fixtures.orders,
    'GET /api/v1/expenses': fixtures.expenses,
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
      patch: { permissions, enabledModules: modules },
    }
  );
  return calls;
}
const detailOf = (row: ReturnType<typeof order>) => ({
  [`GET /api/v1/orders/${row.id}`]: row,
});
const open = async (number = base.number) => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View ${number}` }));
  return { user, dialog: await screen.findByRole('dialog', { name: `Order ${number}` }) };
};

it('TEST-MOD-ORD-001 one list with status, payment, total and created columns', async () => {
  visit('orders', {});
  await screen.findByRole('table', { name: 'Orders' });
  for (const heading of ['Order', 'Customer', 'Status', 'Payment', 'Total', 'Created'])
    expect(screen.getByRole('columnheader', { name: heading })).toBeTruthy();
  expect(screen.getByText('On credit')).toBeTruthy();
});

it('TEST-MOD-ORD-002 the navigation has Orders and Expenses but no Sales', () => {
  const groups = getClientAdminNavGroups({
    subscription: undefined,
    permissions: Object.values(CLIENT_PERMISSIONS),
    enabledModules: ['inventory', 'sales', 'orders', 'payments'],
  });
  const paths = groups.flatMap((group) => group.items.map((item) => item.path));
  expect(paths).toContain('/business/operations/orders');
  expect(paths).toContain('/business/operations/expenses');
  expect(paths).not.toContain('/business/operations/sales');
  expect(paths).not.toContain('/business/operations/payments');
});

it('TEST-MOD-ORD-003 /sales is not found and requests no orders', async () => {
  const calls = visit('sales', {}, ['orders', 'sales']);
  expect(await screen.findByText('Page not found')).toBeTruthy();
  expect(calls.some(({ url }) => url.pathname.endsWith('/orders'))).toBe(false);
});

it('TEST-MOD-ORD-004 clicking a row opens the order modal and loads it once', async () => {
  const calls = visit('orders', detailOf(order()));
  const user = userEvent.setup();
  const row = (await screen.findByRole('cell', { name: 'Ade Stores' })).closest('tr')!;
  await user.click(row);
  expect(await screen.findByRole('dialog', { name: `Order ${base.number}` })).toBeTruthy();
  await screen.findByText('Family Loaf');
  expect(calls.filter(({ url }) => url.pathname === `/api/v1/orders/${base.id}`)).toHaveLength(1);
});

it('TEST-MOD-ORD-005 the order number opens the same modal from the keyboard', async () => {
  visit('orders', detailOf(order()));
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: `View ${base.number}` });
  button.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('dialog', { name: `Order ${base.number}` })).toBeTruthy();
});

it('TEST-MOD-ORD-006 a pushed credit order is in Dispatch and on credit', async () => {
  const row = order({
    status: 'PUSHED',
    paymentStatus: 'CREDIT_OUTSTANDING',
    pushedAt: at(10),
    pushedByName: 'Adeola',
    dispatchDepartmentName: 'Dispatch',
    payments: [{ ...base.payments[1], amount: '3600.0000', createdAt: at(1) }],
  });
  visit('orders', { 'GET /api/v1/orders': listOf(row), ...detailOf(row) });
  const { dialog } = await open();
  const modal = within(dialog);
  expect(await modal.findByText('In Dispatch, waiting to be fulfilled')).toBeTruthy();
  expect(modal.getAllByText('On credit').length).toBeGreaterThan(0);
  expect(modal.getByText('Outstanding').nextSibling?.textContent).toBe('₦3,600.00');
  expect(modal.getByText('Pushed to Dispatch')).toBeTruthy();
});

it('TEST-MOD-ORD-007 a paid, unpushed order is at Reception with its bank reference', async () => {
  const row = order({
    status: 'PAID_PENDING_DISPATCH',
    paymentStatus: 'PAID',
    payments: [
      { ...base.payments[0], amount: '1000.0000', createdAt: at(1) },
      {
        ...base.payments[0],
        id: 't2',
        tenderType: 'TRANSFER',
        amount: '2600.0000',
        bankReference: 'FT-2210045',
        createdAt: at(1),
      },
    ],
  });
  visit('orders', { 'GET /api/v1/orders': listOf(row), ...detailOf(row) });
  const { dialog } = await open();
  const modal = within(dialog);
  expect(await modal.findByText('At Reception, paid, not yet sent to Dispatch')).toBeTruthy();
  expect(modal.getByText('Paid in full')).toBeTruthy();
  expect(modal.getByText('FT-2210045')).toBeTruthy();
});

it('TEST-MOD-ORD-008 a fulfilled order names who fulfilled it and when', async () => {
  const row = order({
    status: 'FULFILLED',
    paymentStatus: 'PAID',
    pushedAt: at(10),
    fulfilledAt: at(30),
    pushedByName: 'Adeola',
    fulfilledByName: 'Kamal',
    dispatchDepartmentName: 'Dispatch',
    payments: [{ ...base.payments[0], amount: '3600.0000', createdAt: at(1) }],
  });
  visit('orders', { 'GET /api/v1/orders': listOf(row), ...detailOf(row) });
  const { dialog } = await open();
  expect(await within(dialog).findByText(/Kamal/)).toBeTruthy();
  expect(within(dialog).getByText('Fulfilled by Dispatch')).toBeTruthy();
});

it('TEST-MOD-ORD-009 a cancelled order shows the reason, who cancelled it and the reversals', async () => {
  const cash = { ...base.payments[0], amount: '2400.0000', createdAt: at(1) };
  const row = order({
    status: 'CANCELLED',
    paymentStatus: 'UNPAID',
    totalAmount: '2400.0000',
    cancelledAt: at(20),
    cancelReason: 'Customer changed their mind',
    cancelledByName: 'Adeyinka',
    payments: [
      cash,
      { ...cash, id: 'rev', amount: '-2400.0000', reversesPaymentId: cash.id, createdAt: at(20) },
    ],
  });
  visit('orders', { 'GET /api/v1/orders': listOf(row), ...detailOf(row) });
  const { dialog } = await open();
  const modal = within(dialog);
  expect(
    await modal.findByText(/Cancelled at Reception: Customer changed their mind/)
  ).toBeTruthy();
  expect(modal.getByText(/Adeyinka/)).toBeTruthy();
  expect(modal.getByText('Cash (reversal)')).toBeTruthy();
  expect(modal.getByText('Payments reversed')).toBeTruthy();
});

it('TEST-MOD-ORD-010 lists items with unit price, line total and the order total', async () => {
  visit('orders', detailOf(order()));
  const { dialog } = await open();
  const modal = within(dialog);
  const table = await modal.findByRole('table', { name: 'Order items' });
  expect(within(table).getByText('Family Loaf')).toBeTruthy();
  expect(within(table).getAllByText('₦1,200.00')).toHaveLength(1);
  expect(modal.getByText('Order total ₦3,600.00')).toBeTruthy();
});

it('TEST-MOD-ORD-011 shows an error with Retry inside the modal, and Retry reloads', async () => {
  let fail = true;
  visit('orders', {
    [`GET /api/v1/orders/${base.id}`]: () => {
      if (fail) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Unavailable');
      return order();
    },
  });
  const { user, dialog } = await open();
  expect(await within(dialog).findByText('Could not load records')).toBeTruthy();
  fail = false;
  await user.click(within(dialog).getByRole('button', { name: /retry/i }));
  expect(await within(dialog).findByText('Family Loaf')).toBeTruthy();
});

it('TEST-MOD-ORD-012 a missing order shows an error in the modal, not a blank one', async () => {
  visit('orders', {
    [`GET /api/v1/orders/${base.id}`]: () => {
      throw new ApiError(404, 'RESOURCE_NOT_FOUND', 'Not found');
    },
  });
  const { dialog } = await open();
  expect(await within(dialog).findByText('Could not load records')).toBeTruthy();
});

it('TEST-MOD-ORD-013 Escape closes the modal and focus returns to the row button', async () => {
  visit('orders', detailOf(order()));
  const { user } = await open();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(screen.getByRole('button', { name: `View ${base.number}` }));
});

it('TEST-MOD-ORD-015 the status filter requests only that status', async () => {
  const calls = visit('orders', {});
  const user = userEvent.setup();
  await screen.findByRole('table', { name: 'Orders' });
  await user.click(screen.getByRole('button', { name: 'In Dispatch' }));
  await waitFor(() =>
    expect(
      calls.some(
        ({ url }) => url.pathname.endsWith('/orders') && url.searchParams.get('status') === 'PUSHED'
      )
    ).toBe(true)
  );
  expect(screen.getByRole('button', { name: 'In Dispatch' }).getAttribute('aria-pressed')).toBe(
    'true'
  );
});

it('TEST-MOD-ORD-016 the page and the modal have no write buttons', async () => {
  visit('orders', detailOf(order()));
  await open();
  expect(
    screen.queryByRole('button', { name: /^(create|approve|reverse|push|fulfil|cancel)\b/i })
  ).toBeNull();
});

it('TEST-MOD-ORD-017 amounts use the order currency', async () => {
  const row = order({ currency: 'USD' });
  visit('orders', { 'GET /api/v1/orders': listOf(row), ...detailOf(row) });
  const { dialog } = await open();
  expect(await within(dialog).findByText('Order total $3,600.00')).toBeTruthy();
});

it('TEST-MOD-ORD-018 without orders:read the page requests no orders', async () => {
  const { api, calls } = mockApi({ 'GET /api/v1/orders': fixtures.orders });
  renderAdmin(
    <Routes>
      <Route path="/business/operations/:moduleKey" element={<BusinessOperationsPage />} />
    </Routes>,
    {
      api,
      route: '/business/operations/orders',
      patch: { permissions: ['expenses:read'], enabledModules: ['orders'] },
    }
  );
  expect((await screen.findAllByText(/permission|access/i)).length).toBeGreaterThan(0);
  expect(calls.some(({ url }) => url.pathname.endsWith('/orders'))).toBe(false);
});

it('TEST-MOD-EXP-001 /payments content is the Expenses page', async () => {
  visit('payments', {});
  expect(await screen.findByRole('heading', { name: 'Expenses', level: 1 })).toBeTruthy();
  expect(await screen.findByRole('table', { name: 'Expenses' })).toBeTruthy();
});

it('TEST-MOD-EXP-003 clicking an expense opens who recorded it and who decided it', async () => {
  const expense = {
    ...fixtures.expenses.data[0]!,
    status: 'APPROVED',
    decidedAt: at(40),
    decisionNote: 'Receipt attached',
    createdByName: 'Adeola',
    decidedByName: 'Adeyinka',
  };
  visit('payments', { 'GET /api/v1/expenses': { ...fixtures.expenses, data: [expense] } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View ${expense.number}` }));
  const dialog = await screen.findByRole('dialog', { name: `Expense ${expense.number}` });
  expect(within(dialog).getByText(/Adeola/)).toBeTruthy();
  expect(within(dialog).getByText(/Adeyinka/)).toBeTruthy();
  expect(within(dialog).getByText('Receipt attached')).toBeTruthy();
});
