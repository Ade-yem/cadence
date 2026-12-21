// @vitest-environment jsdom
/**
 * @file TEST-OPW-UI-005: Reception orders, tenders, credit and repayments.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const items = page([
  {
    id: 'loaf',
    tenantId: 'ten-1',
    itemType: 'FINISHED_GOOD',
    name: 'Family Loaf',
    sku: 'L',
    uom: 'EACH',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: '1200.0000',
  },
  {
    id: 'free',
    tenantId: 'ten-1',
    itemType: 'FINISHED_GOOD',
    name: 'Unpriced',
    sku: 'U',
    uom: 'EACH',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: null,
  },
]);
const customers = page([
  {
    id: 'ade',
    tenantId: 'ten-1',
    displayName: 'Ade Stores',
    status: 'ACTIVE',
    creditCeiling: '5000.0000',
    currency: 'NGN',
    phone: null,
    email: null,
  },
]);
const order = (patch: object = {}) => ({
  id: 'o1',
  number: 'ORD-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  customerId: null,
  customerName: null,
  status: 'PENDING_SETTLEMENT',
  paymentStatus: 'UNPAID',
  currency: 'NGN',
  totalAmount: '3600.0000',
  paidAmount: '0.0000',
  items: [
    {
      itemId: 'loaf',
      name: 'Family Loaf',
      quantity: '3.0000',
      unitPrice: '1200.0000',
      lineTotal: '3600.0000',
    },
  ],
  payments: [],
  dispatchDepartmentId: null,
  pushedAt: null,
  fulfilledAt: null,
  cancelledAt: null,
  cancelReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-10T10:00:00.000Z',
  ...patch,
});
const CASHIER = [
  'items:read',
  'items:price:read',
  'customers:read',
  'orders:read',
  'orders:create',
  'payments:create',
  'orders:cancel',
  'repayments:create',
  'customers:ledger:read',
];
const base = { 'GET /api/v1/items': items, 'GET /api/v1/customers': customers };
const set = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('TEST-OPW-UI-005 new order', () => {
  const form = async (routes: Record<string, unknown> = {}, permissions = CASHIER) => {
    const view = open({
      type: 'RECEPTION',
      path: '/orders/new',
      permissions,
      routes: {
        ...base,
        'POST /api/v1/orders': order({
          status: 'PAID_PENDING_DISPATCH',
          paymentStatus: 'PAID',
          paidAmount: '3600.0000',
        }),
        ...routes,
      },
    });
    await screen.findByLabelText('Product 1');
    return view;
  };
  const fill = () => {
    set('Product 1', 'loaf');
    set(/quantity 1/i, '3');
  };
  const submit = () => userEvent.click(screen.getByRole('button', { name: /create order/i }));

  it('sends products and tenders, never prices, and shows the server total', async () => {
    const { posts } = await form();
    fill();
    set('Cash received', '1000');
    set('Bank transfer', '2600');
    set('Transfer reference', 'FT-1');
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      lines: [{ itemId: 'loaf', quantity: '3' }],
      tenders: [
        { tenderType: 'CASH', amount: '1000' },
        { tenderType: 'TRANSFER', amount: '2600', bankReference: 'FT-1' },
      ],
    });
    const saved = await screen.findByRole('status', { name: /saved/i });
    expect(saved.textContent).toMatch(/ORD-000001.*NGN 3,600\.00.*paid/i);
  });

  it('can create an unpaid order', async () => {
    const { posts } = await form({ 'POST /api/v1/orders': order() });
    fill();
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).not.toHaveProperty('tenders');
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /not yet paid/i
    );
  });

  it('shows the estimated total with exact decimal arithmetic', async () => {
    await form();
    fill();
    expect(screen.getByText(/estimated total: NGN 3,600\.00/i)).toBeTruthy();
  });

  it('only offers priced products', async () => {
    await form();
    expect(within(screen.getByLabelText('Product 1')).queryByText(/unpriced/i)).toBeNull();
  });

  it.each([
    ['a transfer without a reference', () => set('Bank transfer', '100'), /reference/i],
    ['credit without a customer', () => set('On credit', '100'), /customer/i],
    ['a malformed amount', () => set('Cash received', '1,000'), /amount/i],
    ['tenders above the total', () => set('Cash received', '3600.01'), /more than/i],
  ])('blocks %s', async (_n, enter, message) => {
    const { posts } = await form();
    fill();
    enter();
    await submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(posts()).toHaveLength(0);
  });

  it.each([['0'], ['1.5'], ['']])('blocks a quantity of "%s"', async (quantity) => {
    const { posts } = await form();
    set('Product 1', 'loaf');
    set(/quantity 1/i, quantity);
    await submit();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('shows a credit-limit refusal inline and keeps the order', async () => {
    await form({
      'POST /api/v1/orders': () => {
        throw new ApiError(
          422,
          'CREDIT_CEILING_EXCEEDED',
          'This would take the customer over their credit limit.'
        );
      },
    });
    fill();
    set('Customer', 'ade');
    set('On credit', '3600');
    await submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/credit limit/i);
    expect((screen.getByLabelText('On credit') as HTMLInputElement).value).toBe('3600');
  });

  it('hides payment fields without payments:create', async () => {
    await form(
      {},
      CASHIER.filter((p) => p !== 'payments:create')
    );
    expect(screen.queryByLabelText('Cash received')).toBeNull();
  });

  it('is disabled offline', async () => {
    await form();
    act(() => setOnline(false));
    expect(
      (screen.getByRole('button', { name: /create order/i }) as HTMLButtonElement).disabled
    ).toBe(true);
  });
});

describe('TEST-OPW-UI-005 orders list', () => {
  const list = async (
    orders: object[],
    routes: Record<string, unknown> = {},
    permissions = CASHIER
  ) => {
    const view = open({
      type: 'RECEPTION',
      path: '/records',
      permissions,
      routes: { ...base, 'GET /api/v1/orders': page(orders), ...routes },
    });
    await screen.findByText('ORD-000001');
    return view;
  };

  it('takes a further payment for the outstanding amount', async () => {
    const { posts } = await list(
      [order({ paidAmount: '1000.0000', paymentStatus: 'PARTIALLY_PAID' })],
      {
        'POST /api/v1/orders/o1/payments': order({
          status: 'PAID_PENDING_DISPATCH',
          paymentStatus: 'PAID',
          paidAmount: '3600.0000',
        }),
      }
    );
    expect(screen.getByText(/NGN 2,600\.00 outstanding/i)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Take payment for ORD-000001' }));
    set('Cash received', '2600.01');
    await userEvent.click(screen.getByRole('button', { name: /record payment/i }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    set('Cash received', '2600');
    await userEvent.click(screen.getByRole('button', { name: /record payment/i }));
    await waitFor(() =>
      expect(posts()[0]!.options.body).toEqual({
        tenders: [{ tenderType: 'CASH', amount: '2600' }],
      })
    );
  });

  it('cancels with a reason', async () => {
    const { posts } = await list([order()], {
      'POST /api/v1/orders/o1/cancel': order({ status: 'CANCELLED' }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel ORD-000001' }));
    await userEvent.type(screen.getByLabelText('Reason'), 'Wrong items');
    await userEvent.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ reason: 'Wrong items' }));
  });

  it.each([['PUSHED'], ['FULFILLED'], ['CANCELLED']])(
    'offers no payment or cancel on a %s order',
    async (status) => {
      await list([order({ status })]);
      expect(screen.queryByRole('button', { name: /take payment|cancel ORD/i })).toBeNull();
    }
  );
});

describe('TEST-OPW-UI-005 customer credit', () => {
  const view = {
    balance: '3000.0000',
    aging: {
      days0to7: '2000.0000',
      days8to14: '1000.0000',
      days15to30: '0.0000',
      over30: '0.0000',
    },
    data: [
      {
        id: 'e1',
        entryType: 'DEBT_CHARGE',
        amount: '3000.0000',
        currency: 'NGN',
        orderId: 'o1',
        paymentId: 'p1',
        runningBalance: '3000.0000',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    page: { limit: 50, nextCursor: null },
  };
  const credit = async (routes: Record<string, unknown> = {}) => {
    const opened = open({
      type: 'RECEPTION',
      path: '/credits',
      permissions: CASHIER,
      routes: { ...base, 'GET /api/v1/customers/ade/ledger': view, ...routes },
    });
    await screen.findByLabelText('Customer');
    set('Customer', 'ade');
    await screen.findByText(/owes NGN 3,000\.00/i);
    return opened;
  };

  it('shows the balance, aging and history', async () => {
    await credit();
    expect(screen.getByText(/0–7 days/)).toBeTruthy();
    expect(screen.getByText('NGN 2,000.00')).toBeTruthy();
    expect(screen.getByText(/credit sale/i)).toBeTruthy();
  });

  it('records a repayment and reloads', async () => {
    const { posts, calls } = await credit({
      'POST /api/v1/customers/ade/repayments': {
        paymentId: 'p',
        customerId: 'ade',
        amount: '1000.0000',
        tenderType: 'TRANSFER',
        balance: '2000.0000',
      },
    });
    set('Amount received', '1000');
    set('Received as', 'TRANSFER');
    set('Transfer reference', 'FT-2');
    await userEvent.click(screen.getByRole('button', { name: /record repayment/i }));
    await waitFor(() =>
      expect(posts()[0]!.options.body).toEqual({
        departmentId: 'dep-1',
        amount: '1000',
        tenderType: 'TRANSFER',
        bankReference: 'FT-2',
      })
    );
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /NGN 2,000\.00/
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.url.pathname.endsWith('/ledger')).length).toBeGreaterThan(1)
    );
  });

  it.each([
    ['more than is owed', '3000.01', 'CASH'],
    ['zero', '0', 'CASH'],
    ['a transfer without a reference', '10', 'TRANSFER'],
  ])('blocks %s', async (_n, amount, type) => {
    const { posts } = await credit();
    set('Amount received', amount);
    set('Received as', type);
    await userEvent.click(screen.getByRole('button', { name: /record repayment/i }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });
});
