// @vitest-environment jsdom
/**
 * @file TEST-OPW-UI-004 (fulfilment board), stock counts and Reception's push and availability.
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

const queued = (patch: object = {}) => ({
  id: 'o1',
  number: 'ORD-000001',
  status: 'PUSHED',
  customerName: 'Ade Stores',
  dispatchDepartmentId: 'dep-1',
  pushedAt: '2026-12-10T10:00:00.000Z',
  fulfilledAt: null,
  items: [{ itemId: 'loaf', name: 'Family Loaf', uom: 'EACH', quantity: '3.0000' }],
  ...patch,
});
const DISPATCH = [
  'fulfillment:read',
  'fulfillment:complete',
  'inventory:read',
  'inventory:count',
  'items:read',
];

describe('TEST-OPW-UI-004 fulfilment board', () => {
  const board = async (routes: Record<string, unknown> = {}, permissions = DISPATCH) => {
    const view = open({
      type: 'DISPATCH',
      path: '/fulfilment',
      permissions,
      routes: {
        'GET /api/v1/fulfillment/queue': page([queued()]),
        'POST /api/v1/orders/o1/fulfill': queued({
          status: 'FULFILLED',
          fulfilledAt: '2026-12-10T11:00:00.000Z',
        }),
        ...routes,
      },
    });
    await screen.findByText('ORD-000001');
    return view;
  };
  const start = () =>
    userEvent.click(screen.getByRole('button', { name: 'Mark ORD-000001 fulfilled' }));
  const confirm = () =>
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^confirm$/i }));

  it('lists what to pack, with no money', async () => {
    await board();
    expect(screen.getByText('Ade Stores')).toBeTruthy();
    expect(screen.getByText(/3 Family Loaf/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NGN|₦|price|paid|total/i);
  });

  it('asks for confirmation before taking stock', async () => {
    const { posts, calls } = await board();
    await start();
    expect(posts()).toHaveLength(0);
    await confirm();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.idempotencyKey).toBeTruthy();
    expect((await screen.findByRole('status', { name: /saved/i })).textContent).toMatch(
      /ORD-000001 fulfilled/
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.url.pathname.endsWith('/queue')).length).toBeGreaterThan(1)
    );
  });

  it('can be backed out of', async () => {
    const { posts } = await board();
    await start();
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /cancel/i })
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it('shows a shortage inline and keeps the order', async () => {
    await board({
      'POST /api/v1/orders/o1/fulfill': () => {
        throw new ApiError(
          409,
          'STOCK_INSUFFICIENT',
          'There is not enough stock to complete this.'
        );
      },
    });
    await start();
    await confirm();
    expect((await screen.findByRole('alert')).textContent).toMatch(/not enough stock/i);
    expect(screen.getByText('ORD-000001')).toBeTruthy();
  });

  it('cannot fulfil without permission or while offline', async () => {
    await board({}, ['fulfillment:read']);
    expect(screen.queryByRole('button', { name: /fulfilled/i })).toBeNull();
    cleanup();
    await board();
    act(() => setOnline(false));
    expect((screen.getByRole('button', { name: /mark ORD/i }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });
});

describe('stock counts', () => {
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
      sellingPrice: null,
    },
  ]);
  const counted = {
    id: 'c1',
    number: 'CNT-000001',
    departmentId: 'dep-1',
    note: null,
    shiftId: null,
    createdByMembershipId: 'm',
    createdAt: '2026-12-10T10:00:00.000Z',
    lines: [
      {
        itemId: 'loaf',
        countedQuantity: '45.0000',
        expectedQuantity: '47.0000',
        varianceQuantity: '-2.0000',
      },
    ],
  };
  const count = async (routes: Record<string, unknown> = {}) => {
    const view = open({
      type: 'DISPATCH',
      path: '/counts',
      permissions: DISPATCH,
      routes: { 'GET /api/v1/items': items, 'POST /api/v1/inventory/counts': counted, ...routes },
    });
    await screen.findByLabelText(/family loaf/i);
    return view;
  };

  it('records counted quantities and reports the difference afterwards', async () => {
    const { posts } = await count();
    expect(document.body.textContent).not.toContain('47');
    fireEvent.change(screen.getByLabelText(/family loaf/i), { target: { value: '45' } });
    await userEvent.click(screen.getByRole('button', { name: /record count/i }));
    await waitFor(() =>
      expect(posts()[0]!.options.body).toEqual({
        departmentId: 'dep-1',
        lines: [{ itemId: 'loaf', countedQuantity: '45' }],
      })
    );
    const saved = await screen.findByRole('status', { name: /saved/i });
    expect(saved.textContent).toMatch(/CNT-000001.*Family Loaf -2/);
  });

  it.each([['-1'], ['1.5'], ['x']])('blocks a count of "%s"', async (value) => {
    const { posts } = await count();
    fireEvent.change(screen.getByLabelText(/family loaf/i), { target: { value } });
    await userEvent.click(screen.getByRole('button', { name: /record count/i }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('needs at least one counted item', async () => {
    const { posts } = await count();
    await userEvent.click(screen.getByRole('button', { name: /record count/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/at least one/i);
    expect(posts()).toHaveLength(0);
  });
});

const order = (patch: object = {}) => ({
  id: 'o1',
  number: 'ORD-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  customerId: null,
  customerName: null,
  status: 'PAID_PENDING_DISPATCH',
  paymentStatus: 'PAID',
  currency: 'NGN',
  totalAmount: '3600.0000',
  paidAmount: '3600.0000',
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
  'orders:push',
  'inventory:availability:read',
];

describe('Reception push to Dispatch', () => {
  const list = async (
    orders: object[],
    departments: object[],
    routes: Record<string, unknown> = {}
  ) => {
    const view = open({
      type: 'RECEPTION',
      path: '/records',
      permissions: CASHIER,
      routes: {
        'GET /api/v1/orders': page(orders),
        'GET /api/v1/orders/dispatch-departments': departments,
        'POST /api/v1/orders/o1/push': order({ status: 'PUSHED' }),
        ...routes,
      },
    });
    await screen.findByText('ORD-000001');
    return view;
  };
  const one = [{ id: 'd1', name: 'Bay A' }];
  const two = [...one, { id: 'd2', name: 'Bay B' }];

  it('confirms before pushing to the only dispatch department', async () => {
    const { posts } = await list([order()], one);
    await userEvent.click(screen.getByRole('button', { name: 'Push ORD-000001 to Dispatch' }));
    expect(posts()).toHaveLength(0);
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /push to dispatch/i })
    );
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd1' }));
  });

  it('makes the cashier choose between two', async () => {
    const { posts } = await list([order()], two);
    await userEvent.click(screen.getByRole('button', { name: 'Push ORD-000001 to Dispatch' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /push to dispatch/i }));
    expect(posts()).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText(/dispatch department/i), {
      target: { value: 'd2' },
    });
    await userEvent.click(within(dialog).getByRole('button', { name: /push to dispatch/i }));
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd2' }));
  });

  it.each([['PENDING_SETTLEMENT'], ['PUSHED'], ['FULFILLED'], ['CANCELLED']])(
    'offers no push for a %s order',
    async (status) => {
      await list([order({ status })], one);
      expect(screen.queryByRole('button', { name: /push/i })).toBeNull();
    }
  );
});

describe('Reception stock availability', () => {
  it('shows what Dispatch has on hand beside each product', async () => {
    open({
      type: 'RECEPTION',
      path: '/orders/new',
      permissions: CASHIER,
      routes: {
        'GET /api/v1/items': page([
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
        ]),
        'GET /api/v1/inventory/availability': {
          departments: [
            { id: 'd1', name: 'Bay A' },
            { id: 'd2', name: 'Bay B' },
          ],
          items: [
            {
              departmentId: 'd1',
              itemId: 'loaf',
              name: 'Family Loaf',
              uom: 'EACH',
              quantity: '40.0000',
            },
            {
              departmentId: 'd2',
              itemId: 'loaf',
              name: 'Family Loaf',
              uom: 'EACH',
              quantity: '4.0000',
            },
          ],
        },
      },
    });
    await screen.findByLabelText('Product 1');
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'loaf' } });
    expect(await screen.findByText(/44 available in Dispatch/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/quantity 1/i), { target: { value: '45' } });
    expect(screen.getByText(/more than is available/i)).toBeTruthy();
  });
});
