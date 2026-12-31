// @vitest-environment jsdom
/**
 * @file Reception sending orders to Dispatch, and seeing what Dispatch has in stock.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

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
  const detail = async (
    orderPatch: object,
    departments: object[],
    routes: Record<string, unknown> = {}
  ) => {
    const view = open({
      type: 'RECEPTION',
      path: '/records/o1',
      permissions: CASHIER,
      routes: {
        'GET /api/v1/orders/o1': order(orderPatch),
        'GET /api/v1/orders/dispatch-departments': departments,
        'POST /api/v1/orders/o1/push': order({ status: 'PUSHED' }),
        ...routes,
      },
    });
    await screen.findByText('Order ORD-000001');
    return view;
  };
  const one = [{ id: 'd1', name: 'Bay A' }];
  const two = [...one, { id: 'd2', name: 'Bay B' }];

  const send = () => screen.getByRole('button', { name: 'Send to Dispatch' });

  it('sends straight to the only Dispatch department, after saying it is final', async () => {
    const { posts } = await detail({}, one);
    expect(screen.getByText('Once sent, the order can’t be changed or cancelled.')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await waitFor(() => expect((send() as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(send());
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd1' }));
  });

  it('makes the cashier choose between two', async () => {
    const { posts } = await detail({}, two);
    const choice = await screen.findByLabelText('Send to');
    await userEvent.click(send());
    expect(posts()).toHaveLength(0);
    fireEvent.change(choice, { target: { value: 'd2' } });
    await userEvent.click(send());
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd2' }));
  });

  it.each([['PUSHED'], ['FULFILLED'], ['CANCELLED']])(
    'offers no send for a %s order',
    async (status) => {
      await detail({ status }, one);
      expect(screen.queryByRole('button', { name: /send/i })).toBeNull();
    }
  );

  it('will not send an unpaid walk-in order', async () => {
    await detail({ status: 'PENDING_SETTLEMENT', customerId: null }, one);
    expect(screen.queryByRole('button', { name: 'Send to Dispatch' })).toBeNull();
    const later = screen.getByRole('button', { name: 'Send now, take payment later' });
    expect((later as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Reception stock availability', () => {
  it('warns when an order asks for more than Dispatch has on hand', async () => {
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
              quantity: '2.0000',
            },
            {
              departmentId: 'd2',
              itemId: 'loaf',
              name: 'Family Loaf',
              uom: 'EACH',
              quantity: '1.0000',
            },
          ],
        },
      },
    });
    expect(await screen.findByText('each, 3 left')).toBeTruthy();
    const quantity = screen.getByLabelText('Quantity of Family Loaf');
    fireEvent.change(quantity, { target: { value: '3' } });
    expect(screen.queryByText('Only 3 left')).toBeNull();
    fireEvent.change(quantity, { target: { value: '4' } });
    expect(screen.getByText('Only 3 left')).toBeTruthy();
  });
});
