// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception order pages: the list, new order, and one order with
 * payment, sending to Dispatch, cancelling and history, driven through the live workspace.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline, type Call } from './harness';
import {
  RECEPTIONIST,
  availability,
  customer,
  ledger,
  order,
  paidOrder,
  payment,
  product,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const base = {
  'GET /api/v1/items': page([
    product(),
    product({ id: 'free', name: 'Unpriced', sellingPrice: null }),
  ]),
  'GET /api/v1/customers': page([customer()]),
  'GET /api/v1/customers/ade/ledger': ledger('10000.0000'),
  'GET /api/v1/inventory/availability': availability([['loaf', 'Family Loaf', '24.0000']]),
};
const without = (...permissions: string[]) => RECEPTIONIST.filter((p) => !permissions.includes(p));
const disabled = (element: HTMLElement) => (element as HTMLButtonElement).disabled;

describe('Reception orders list', () => {
  const list = async (
    orders: object[] | ((call: Call) => unknown),
    permissions = RECEPTIONIST,
    path = '/records'
  ) => {
    const view = open({
      type: 'RECEPTION',
      path,
      permissions,
      routes: { ...base, 'GET /api/v1/orders': Array.isArray(orders) ? page(orders) : orders },
    });
    await screen.findByRole('heading', { name: 'Orders' });
    const asked = () =>
      view.calls.filter((c) => c.url.pathname === '/api/v1/orders').at(-1)!.url.searchParams;
    return { ...view, asked };
  };

  it('shows each order with its customer, items, payment, status and total', async () => {
    await list([
      order({ id: 'a', number: 'ORD-000001', customerName: 'Grand Café' }),
      paidOrder({ id: 'b', number: 'ORD-000002' }),
    ]);
    const row = (await screen.findByRole('link', { name: /ORD-000001/ })).closest('tr')!;
    for (const text of ['Grand Café', '3 Family Loaf', 'Unpaid', 'Awaiting payment', '₦3,600.00'])
      expect(within(row).getByText(text)).toBeTruthy();
    const paid = screen.getByRole('link', { name: /ORD-000002/ }).closest('tr')!;
    for (const text of ['Paid', 'Ready to send', 'Walk-in customer'])
      expect(within(paid).getByText(text)).toBeTruthy();
    expect(within(paid).getByRole('link').getAttribute('href')).toBe('/workspace/dep-1/records/b');
  });

  it('asks the server for the chosen status, date and search', async () => {
    const { asked } = await list([order()]);
    await screen.findByRole('link', { name: /ORD-000001/ });
    expect(asked().getAll('status')).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Ready to send' }));
    expect(asked().getAll('status')).toEqual([
      'PAID_PENDING_DISPATCH',
      'CREDIT_APPROVED_PENDING_DISPATCH',
    ]);
    expect(screen.getByRole('button', { name: 'Ready to send' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    await userEvent.selectOptions(screen.getByLabelText('Date'), 'today');
    expect(new Date(asked().get('from')!).getHours()).toBe(0);
    await userEvent.type(screen.getByLabelText('Order number or customer'), 'grand');
    await waitFor(() => expect(asked().get('search')).toBe('grand'));
  });

  it('opens on the filters in the address, so Back returns to the same list', async () => {
    const { asked } = await list([order()], RECEPTIONIST, '/records?tab=unpaid&q=grand');
    expect(asked().getAll('status')).toEqual(['PENDING_SETTLEMENT']);
    expect(asked().get('search')).toBe('grand');
  });

  it('explains a search with no match and clears it', async () => {
    const { asked } = await list(({ url }) =>
      page(url.searchParams.get('search') ? [] : [order()])
    );
    await userEvent.type(await screen.findByLabelText('Order number or customer'), 'zzz');
    expect(await screen.findByText('No orders match “zzz”')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show all orders' }));
    expect(await screen.findByRole('link', { name: /ORD-000001/ })).toBeTruthy();
    await waitFor(() => expect(asked().get('search')).toBeNull());
  });

  it('pages through a long list', async () => {
    const { asked } = await list(({ url }) => ({
      data: [order()],
      page: {
        page: Number(url.searchParams.get('page')),
        pageSize: 25,
        totalRecords: 40,
        totalPages: 2,
      },
    }));
    expect(await screen.findByText('1 to 25 of 40')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('26 to 40 of 40')).toBeTruthy();
    expect(asked().get('page')).toBe('2');
  });

  it('offers New order only with orders:create', async () => {
    await list([order()]);
    expect(screen.getByRole('link', { name: 'New order' }).getAttribute('href')).toBe(
      '/workspace/dep-1/orders/new'
    );
    cleanup();
    await list([order()], without('orders:create'));
    expect(screen.queryByRole('link', { name: 'New order' })).toBeNull();
  });

  it('says so when the orders cannot be loaded, and tries again', async () => {
    let fail = true;
    await list(() => {
      if (fail) throw new ApiError(500, 'INTERNAL', 'Orders are unavailable.');
      return page([order()]);
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Orders are unavailable.');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /ORD-000001/ })).toBeTruthy();
  });
});

describe('Reception new order', () => {
  const created = order({ id: 'o9', number: 'ORD-000009' });
  const form = async (
    routes: Record<string, unknown> = {},
    permissions = RECEPTIONIST,
    path = '/orders/new'
  ) => {
    const view = open({
      type: 'RECEPTION',
      path,
      permissions,
      routes: {
        ...base,
        'POST /api/v1/orders': created,
        'GET /api/v1/orders/o9': created,
        'POST /api/v1/customers': customer({ id: 'new-1', displayName: 'Fresh Cafe' }),
        ...routes,
      },
    });
    await screen.findByRole('heading', { name: 'New order' });
    await screen.findByText(/24 left/).catch(() => undefined);
    return view;
  };
  const quantity = () => screen.getByLabelText<HTMLInputElement>('Quantity of Family Loaf');
  const type = (value: string) => fireEvent.change(quantity(), { target: { value } });
  const next = () => screen.getByRole('button', { name: 'Continue to payment' });
  const who = () => screen.getByRole<HTMLInputElement>('combobox', { name: /customer/i });

  it('lists only priced products with what is left, and finds them by name or code', async () => {
    await form();
    expect(screen.getByText('each, 24 left')).toBeTruthy();
    expect(screen.queryByText('Unpriced')).toBeNull();
    const search = screen.getByLabelText('Product name or code');
    await userEvent.type(search, 'zzz');
    expect(screen.getByText('No products match “zzz”')).toBeTruthy();
    await userEvent.clear(search);
    await userEvent.type(search, 'br-001');
    expect(screen.getByText('Family Loaf')).toBeTruthy();
  });

  it('takes a typed quantity and totals it', async () => {
    await form();
    expect(disabled(next())).toBe(true);
    type('12');
    expect(screen.getAllByText('₦14,400.00').length).toBeGreaterThan(0);
    expect(disabled(next())).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'One less Family Loaf' }));
    expect(quantity().value).toBe('11');
    type('');
    expect(disabled(next())).toBe(true);
  });

  it.each([
    ['25', 'Only 24 left'],
    ['2.5', 'Whole numbers only'],
    ['abc', 'Whole numbers only'],
  ])('stops a quantity of %s beside the product', async (value, message) => {
    const { posts } = await form();
    type(value);
    expect(screen.getByText(message)).toBeTruthy();
    await userEvent.click(next());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Fix the quantity for Family Loaf to continue.'
    );
    expect(posts()).toHaveLength(0);
  });

  it('will not sell what Dispatch does not have', async () => {
    await form({ 'GET /api/v1/inventory/availability': availability([]) });
    expect(await screen.findByText('Not available today')).toBeTruthy();
    expect(quantity().disabled).toBe(true);
  });

  it('still sells when the stock figures cannot be read', async () => {
    await form({
      'GET /api/v1/inventory/availability': () => {
        throw new ApiError(500, 'INTERNAL', 'Down');
      },
    });
    type('200');
    expect(disabled(next())).toBe(false);
    expect(screen.queryByText(/left$/)).toBeNull();
  });

  it('creates a walk-in order and opens it for payment', async () => {
    const { posts } = await form();
    type('3');
    await userEvent.click(next());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders');
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      lines: [{ itemId: 'loaf', quantity: '3' }],
    });
    expect(await screen.findByRole('heading', { name: 'Order ORD-000009' })).toBeTruthy();
  });

  it('finds a customer by phone, shows their credit and sends them with the order', async () => {
    const { posts } = await form();
    await userEvent.type(who(), '0142');
    await userEvent.click(await screen.findByRole('option', { name: /ade stores/i }));
    expect(who().value).toBe('Ade Stores');
    expect(
      await screen.findByText('Owes ₦10,000.00 of a ₦50,000.00 limit. ₦40,000.00 left to use.')
    ).toBeTruthy();
    type('1');
    await userEvent.click(next());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ customerId: 'ade' });
  });

  it('chooses a customer with the keyboard, and Escape closes the list', async () => {
    await form();
    await userEvent.type(who(), 'ade');
    await screen.findByRole('listbox');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(who().value).toBe('Ade Stores');
  });

  it('starts with the customer whose page it was opened from', async () => {
    await form({}, RECEPTIONIST, '/orders/new?customer=ade');
    expect(who().value).toBe('Ade Stores');
  });

  it('adds an unknown customer without leaving the order', async () => {
    const { posts } = await form();
    type('2');
    await userEvent.type(who(), 'Fresh Cafe');
    await userEvent.click(
      await screen.findByRole('option', { name: 'Add “Fresh Cafe” as a new customer' })
    );
    const drawer = await screen.findByRole('dialog', { name: 'Add customer' });
    expect(within(drawer).getByLabelText<HTMLInputElement>('Name').value).toBe('Fresh Cafe');
    await userEvent.type(within(drawer).getByLabelText(/phone/i), '0800 555 0199');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add customer' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      displayName: 'Fresh Cafe',
      phone: '0800 555 0199',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(quantity().value).toBe('2');
    await userEvent.click(next());
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.options.body).toMatchObject({ customerId: 'new-1' });
  });

  it('refuses a name that matches nobody', async () => {
    const { posts } = await form({}, without('customers:manage'));
    type('1');
    await userEvent.type(who(), 'Fresh Cafe');
    expect(screen.queryByRole('option')).toBeNull();
    await userEvent.click(next());
    expect(
      await screen.findByText('Choose a customer from the list, or clear this for a walk-in')
    ).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('shows the server refusal and keeps the order', async () => {
    await form({
      'POST /api/v1/orders': () => {
        throw new ApiError(422, 'VALIDATION_FAILED', 'That product is no longer sold.');
      },
    });
    type('2');
    await userEvent.click(next());
    expect(await screen.findByText('That product is no longer sold.')).toBeTruthy();
    expect(quantity().value).toBe('2');
  });

  it('waits while offline and keeps the order on this device', async () => {
    await form();
    type('2');
    setOnline(false);
    await waitFor(() => expect(disabled(next())).toBe(true));
    expect(screen.getByText('You are offline')).toBeTruthy();
    cleanup();
    setOnline(true);
    await form();
    expect(quantity().value).toBe('2');
  });
});

describe('Reception order detail', () => {
  const detail = async (
    record: object | (() => unknown),
    routes: Record<string, unknown> = {},
    permissions = RECEPTIONIST
  ) => {
    const view = open({
      type: 'RECEPTION',
      path: '/records/o1',
      permissions,
      routes: {
        ...base,
        'GET /api/v1/orders/o1': record,
        'GET /api/v1/orders/dispatch-departments': [{ id: 'd1', name: 'Bay A' }],
        'POST /api/v1/orders/o1/payments': paidOrder(),
        'POST /api/v1/orders/o1/push': order({
          status: 'PUSHED',
          pushedAt: new Date().toISOString(),
        }),
        'POST /api/v1/orders/o1/cancel': order({ status: 'CANCELLED' }),
        ...routes,
      },
    });
    await screen.findByRole('heading', { name: 'Order ORD-000001' });
    return view;
  };
  const ade = { customerId: 'ade', customerName: 'Ade Stores' };
  const region = (name: string) => within(screen.getByRole('region', { name }));
  const factIn = (scope: ReturnType<typeof within>, label: string) =>
    scope.getByText(label, { selector: 'dt' }).nextSibling!.textContent;
  const payForm = () => within(screen.getByRole('form', { name: 'Payment for ORD-000001' }));
  const set = (label: string, value: string) =>
    fireEvent.change(payForm().getByLabelText(label), { target: { value } });
  const save = () => userEvent.click(payForm().getByRole('button', { name: /^Save/ }));

  it('shows the items, the total and what is still to pay', async () => {
    await detail(
      order({ ...ade, paidAmount: '1000.0000', payments: [payment({ amount: '1000.0000' })] })
    );
    expect(screen.getByText(/^Ade Stores, taken by Adeola, /)).toBeTruthy();
    const items = region('Items');
    expect(items.getByText('Family Loaf')).toBeTruthy();
    expect(items.getByText('₦1,200.00')).toBeTruthy();
    expect(items.getByRole('row', { name: /^Total/ }).textContent).toContain('₦3,600.00');
    const pay = region('Take payment');
    expect(factIn(pay, 'Received')).toBe('₦1,000.00');
    expect(factIn(pay, 'Balance due')).toBe('₦2,600.00');
  });

  it('fills in the full amount in cash, so the usual sale is one press', async () => {
    const { posts } = await detail(order());
    expect(payForm().getByLabelText<HTMLInputElement>('Cash amount').value).toBe('3600');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/payments');
    expect(posts()[0]!.options.body).toEqual({ tenders: [{ tenderType: 'CASH', amount: '3600' }] });
    expect((await savedToast()).textContent).toContain('Payment saved');
  });

  it('splits a payment, starting the second amount with what is left', async () => {
    const { posts } = await detail(order());
    set('Cash amount', '1000');
    await userEvent.click(payForm().getByLabelText('Bank transfer'));
    expect(payForm().getByLabelText<HTMLInputElement>('Bank transfer amount').value).toBe('2600');
    set('Transfer reference', 'TRF-9');
    expect(factIn(payForm(), 'Still to record')).toBe('₦0.00');
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      tenders: [
        { tenderType: 'CASH', amount: '1000' },
        { tenderType: 'TRANSFER', amount: '2600', bankReference: 'TRF-9' },
      ],
    });
  });

  it('names a smaller amount a part payment', async () => {
    await detail(order());
    set('Cash amount', '500');
    expect(payForm().getByRole('button', { name: 'Save part payment' })).toBeTruthy();
    expect(factIn(payForm(), 'Still to record')).toBe('₦3,100.00');
  });

  it.each([
    ['', 'Enter an amount above zero, without commas'],
    ['12,5', 'Enter an amount above zero, without commas'],
    ['0', 'Enter an amount above zero, without commas'],
    ['3600.01', 'This is ₦0.01 more than is left to pay.'],
  ])('refuses an amount of "%s"', async (amount, message) => {
    const { posts } = await detail(order());
    set('Cash amount', amount);
    await save();
    expect(payForm().getByText(message)).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('requires the reference of a bank transfer', async () => {
    const { posts } = await detail(order());
    await userEvent.click(payForm().getByLabelText('Cash'));
    await userEvent.click(payForm().getByLabelText('Bank transfer'));
    await save();
    expect(payForm().getByText('Enter the reference from the bank alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('offers credit only to a named customer, with what they have left', async () => {
    const { posts } = await detail(order(ade));
    expect(await payForm().findByText('₦40,000.00 left of their limit')).toBeTruthy();
    await userEvent.click(payForm().getByLabelText('Cash'));
    await userEvent.click(payForm().getByLabelText('On credit'));
    await save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ tenders: [{ tenderType: 'DEBT', amount: '3600' }] });
    cleanup();
    await detail(order());
    expect(payForm().queryByLabelText('On credit')).toBeNull();
  });

  it('shows a refused credit limit beside the credit amount', async () => {
    await detail(order(ade), {
      'POST /api/v1/orders/o1/payments': () => {
        throw new ApiError(422, 'CREDIT_CEILING_EXCEEDED', 'Over the credit limit.');
      },
    });
    await userEvent.click(payForm().getByLabelText('Cash'));
    await userEvent.click(payForm().getByLabelText('On credit'));
    await save();
    const field = payForm().getByLabelText('On credit amount');
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(field.getAttribute('aria-describedby')!)!.textContent).toBe(
      'Over the credit limit.'
    );
  });

  it('takes no payment without permission or once the order is settled', async () => {
    await detail(order(), {}, without('payments:create'));
    expect(screen.queryByRole('form')).toBeNull();
    cleanup();
    await detail(paidOrder());
    expect(screen.queryByRole('form')).toBeNull();
    expect(factIn(region('Payment'), 'Balance due')).toBe('₦0.00');
  });

  it('sends a paid order to the only Dispatch department', async () => {
    const { posts } = await detail(paidOrder());
    await waitFor(() => expect(screen.getByText(/can’t be changed or cancelled/)).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Send to Dispatch' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/push');
    expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd1' });
    expect((await savedToast()).textContent).toContain('ORD-000001 sent to Dispatch');
  });

  it('asks which Dispatch department when there are two', async () => {
    const { posts } = await detail(paidOrder(), {
      'GET /api/v1/orders/dispatch-departments': [
        { id: 'd1', name: 'Bay A' },
        { id: 'd2', name: 'Bay B' },
      ],
    });
    const choice = await screen.findByLabelText('Send to');
    await userEvent.click(screen.getByRole('button', { name: 'Send to Dispatch' }));
    expect(
      await screen.findByText('Choose which Dispatch department gets this order.')
    ).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await userEvent.selectOptions(choice, 'd2');
    await userEvent.click(screen.getByRole('button', { name: 'Send to Dispatch' }));
    await waitFor(() => expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd2' }));
  });

  it('warns when there is no Dispatch department', async () => {
    const { posts } = await detail(paidOrder(), {
      'GET /api/v1/orders/dispatch-departments': [],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Send to Dispatch' }));
    await waitFor(() => expect(screen.getByText(/no active Dispatch department/)).toBeTruthy());
    expect(posts()).toHaveLength(0);
  });

  it('sends an unpaid order of a named customer within their limit', async () => {
    const { posts } = await detail(order(ade));
    expect(
      await screen.findByText('Uses ₦3,600.00 of the ₦40,000.00 credit they have left.')
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Send now, take payment later' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/push');
  });

  it('will not send an unpaid order over the limit, or for a walk-in', async () => {
    await detail(order(ade), { 'GET /api/v1/customers/ade/ledger': ledger('48000.0000') });
    expect(
      await screen.findByText('They have ₦2,000.00 of credit left and ₦3,600.00 is still to pay.')
    ).toBeTruthy();
    const later = () => screen.getByRole('button', { name: 'Send now, take payment later' });
    expect(disabled(later())).toBe(true);
    cleanup();
    await detail(order());
    expect(screen.getByText('Walk-in customers pay before the order is sent.')).toBeTruthy();
    expect(disabled(later())).toBe(true);
  });

  it('shows the refusal when the server will not send the order', async () => {
    await detail(order(ade), {
      'POST /api/v1/orders/o1/push': () => {
        throw new ApiError(422, 'CREDIT_CEILING_EXCEEDED', 'Another order used that credit.');
      },
    });
    await screen.findByText(/^Uses/);
    await userEvent.click(screen.getByRole('button', { name: 'Send now, take payment later' }));
    expect(await screen.findByText('Another order used that credit.')).toBeTruthy();
  });

  it('still takes payment for an order sent before it was paid', async () => {
    await detail(order({ ...ade, status: 'PUSHED' }));
    expect(screen.getByText('This order was sent before it was paid')).toBeTruthy();
    expect(payForm().getByRole('button', { name: 'Save payment' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /send|cancel/i })).toBeNull();
  });

  it('cancels only with a reason', async () => {
    const { posts } = await detail(order());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Cancel ORD-000001?' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel order' }));
    expect(dialog.getByText('Say why it is being cancelled')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await userEvent.type(dialog.getByLabelText('Reason'), 'Customer left');
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ reason: 'Customer left' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the order when the cancel dialog is closed', async () => {
    const { posts } = await detail(order());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Keep order' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts()).toHaveLength(0);
  });

  it.each(['PUSHED', 'FULFILLED', 'CANCELLED'] as const)(
    'offers no send or cancel on a %s order',
    async (status) => {
      await detail(paidOrder({ status, cancelReason: 'Customer left' }));
      expect(screen.queryByRole('button', { name: /cancel order|send/i })).toBeNull();
      expect(screen.queryByRole('form')).toBeNull();
      if (status === 'CANCELLED') expect(screen.getByText('Customer left')).toBeTruthy();
    }
  );

  it('gates sending and cancelling on permissions', async () => {
    await detail(paidOrder(), {}, without('orders:push', 'orders:cancel'));
    expect(screen.queryByRole('button', { name: /send|cancel order/i })).toBeNull();
  });

  it('keeps the history, newest first', async () => {
    await detail(
      order({
        status: 'PUSHED',
        createdAt: '2026-12-22T07:00:00.000Z',
        paidAmount: '3600.0000',
        payments: [payment({ amount: '3600.0000', createdAt: '2026-12-22T07:05:00.000Z' })],
        pushedAt: '2026-12-22T07:10:00.000Z',
        pushedByName: 'Adeola',
        dispatchDepartmentName: 'Bay A',
      })
    );
    const rows = region('History').getAllByRole('listitem');
    expect(rows[0]!.textContent).toContain('Sent to Bay A by Adeola');
    expect(rows[1]!.textContent).toContain('Cash payment of ₦3,600.00 taken');
    expect(rows[2]!.textContent).toContain('Order taken by Adeola');
  });

  it('reports an order that cannot be loaded and tries again', async () => {
    let fail = true;
    open({
      type: 'RECEPTION',
      path: '/records/o1',
      permissions: RECEPTIONIST,
      routes: {
        ...base,
        'GET /api/v1/orders/o1': () => {
          if (fail) throw new ApiError(404, 'NOT_FOUND', 'That order was not found.');
          return order();
        },
      },
    });
    expect(await screen.findByText('That order was not found.')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Order ORD-000001' })).toBeTruthy();
  });
});
