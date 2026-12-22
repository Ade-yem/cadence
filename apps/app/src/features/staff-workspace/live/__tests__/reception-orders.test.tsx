// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception order pages: the list, new order, and order detail
 * with payments, push to Dispatch, cancellation and logs, driven through the live workspace.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline } from './harness';
import { RECEPTIONIST, customer, order, paidOrder, payment, product } from './reception-fixtures';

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
};

describe('Reception orders list', () => {
  const today = new Date().toISOString();
  const list = async (orders: object[], permissions = RECEPTIONIST) => {
    const view = open({
      type: 'RECEPTION',
      path: '/records',
      permissions,
      routes: { ...base, 'GET /api/v1/orders': page(orders) },
    });
    await screen.findByRole('heading', { name: 'Orders' });
    return view;
  };

  it('shows each order with its customer, payment, progress and total', async () => {
    await list([
      order({ id: 'a', number: 'ORD-000001', customerName: 'Grand Café', createdAt: today }),
      paidOrder({ id: 'b', number: 'ORD-000002', createdAt: today }),
    ]);
    const row = (await screen.findByRole('link', { name: 'ORD-000001' })).closest('tr')!;
    expect(within(row).getByText('Grand Café')).toBeTruthy();
    expect(within(row).getByText('Unpaid')).toBeTruthy();
    expect(within(row).getByText('Awaiting payment')).toBeTruthy();
    expect(within(row).getByText('₦3,600.00 due')).toBeTruthy();
    const paid = screen.getByRole('link', { name: 'ORD-000002' }).closest('tr')!;
    expect(within(paid).getByText('Paid')).toBeTruthy();
    expect(within(paid).getByText('At Reception')).toBeTruthy();
    expect(within(paid).getByText('Walk-in customer')).toBeTruthy();
  });

  it('links each row to its order', async () => {
    await list([order({ createdAt: today })]);
    expect(
      (await screen.findByRole('link', { name: 'Open ORD-000001' })).getAttribute('href')
    ).toBe('/workspace/dep-1/records/o1');
  });

  it('announces orders ready for Dispatch and filters to them', async () => {
    await list([
      paidOrder({ id: 'b', number: 'ORD-000002', createdAt: today }),
      order({ id: 'a', number: 'ORD-000001', createdAt: today }),
    ]);
    expect(await screen.findByText('1 order ready to send to Dispatch')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /view orders/i }));
    expect(
      screen.getByRole('button', { name: 'Awaiting dispatch' }).getAttribute('aria-pressed')
    ).toBe('true');
    expect(screen.queryByRole('link', { name: 'ORD-000001' })).toBeNull();
    expect(screen.getByRole('link', { name: 'ORD-000002' })).toBeTruthy();
  });

  it('filters by stage and searches by order number or customer', async () => {
    await list([
      order({ id: 'a', number: 'ORD-000001', customerName: 'Grand Café', createdAt: today }),
      order({
        id: 'c',
        number: 'ORD-000003',
        status: 'PUSHED',
        customerName: 'Maple Kitchen',
        createdAt: today,
      }),
      order({ id: 'd', number: 'ORD-000004', status: 'FULFILLED', createdAt: today }),
    ]);
    await userEvent.click(await screen.findByRole('button', { name: 'In dispatch' }));
    expect(screen.getAllByRole('link', { name: /^ORD-/ }).map((l) => l.textContent)).toEqual([
      'ORD-000003',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'All orders' }));
    await userEvent.type(screen.getByLabelText('Search orders'), 'grand cafe');
    expect(screen.getAllByRole('link', { name: /^ORD-/ }).map((l) => l.textContent)).toEqual([
      'ORD-000001',
    ]);
    await userEvent.clear(screen.getByLabelText('Search orders'));
    await userEvent.type(screen.getByLabelText('Search orders'), 'zzz');
    expect(screen.getByText('No orders match this view.')).toBeTruthy();
  });

  it('keeps earlier orders that Reception must still handle but hides finished ones', async () => {
    const earlier = '2026-12-01T10:00:00.000Z';
    await list([
      order({ id: 'a', number: 'ORD-000001', createdAt: earlier }),
      order({ id: 'b', number: 'ORD-000002', status: 'FULFILLED', createdAt: earlier }),
    ]);
    expect(await screen.findByRole('link', { name: 'ORD-000001' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'ORD-000002' })).toBeNull();
  });

  it('offers New order only with orders:create', async () => {
    const { unmount } = await list([order({ createdAt: today })]);
    expect(screen.getByRole('link', { name: /new order/i }).getAttribute('href')).toBe(
      '/workspace/dep-1/orders/new'
    );
    unmount();
    cleanup();
    await list(
      [order({ createdAt: today })],
      RECEPTIONIST.filter((p) => p !== 'orders:create')
    );
    expect(screen.queryByRole('link', { name: /new order/i })).toBeNull();
  });

  it('says so when the orders cannot be loaded', async () => {
    open({
      type: 'RECEPTION',
      path: '/records',
      permissions: RECEPTIONIST,
      routes: {
        ...base,
        'GET /api/v1/orders': () => {
          throw new ApiError(500, 'INTERNAL', 'Orders are unavailable.');
        },
      },
    });
    expect(await screen.findByText('Orders are unavailable.')).toBeTruthy();
  });
});

describe('Reception new order', () => {
  const created = order({ id: 'o9', number: 'ORD-000009' });
  const form = async (routes: Record<string, unknown> = {}, permissions = RECEPTIONIST) => {
    const view = open({
      type: 'RECEPTION',
      path: '/orders/new',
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
    return view;
  };
  const addLoaf = (times = 1) =>
    (async () => {
      for (let i = 0; i < times; i += 1)
        await userEvent.click(await screen.findByRole('button', { name: 'Add Family Loaf' }));
    })();
  const continueButton = () => screen.getByRole('button', { name: /continue to payment/i });

  it('lists only priced products and filters them by name or SKU', async () => {
    await form();
    expect(screen.getByText('Family Loaf')).toBeTruthy();
    expect(screen.queryByText('Unpriced')).toBeNull();
    await userEvent.type(screen.getByLabelText('Search products'), 'zzz');
    expect(screen.getByText('No products found.')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Search products'));
    await userEvent.type(screen.getByLabelText('Search products'), 'br-001');
    expect(screen.getByText('Family Loaf')).toBeTruthy();
  });

  it('keeps Continue disabled until a product is chosen, then totals with steppers', async () => {
    await form();
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true);
    await addLoaf(3);
    expect(screen.getAllByText('₦3,600.00').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Remove one Family Loaf' }));
    expect(screen.getByLabelText('Family Loaf quantity').textContent).toBe('2');
    await userEvent.click(screen.getByRole('button', { name: 'Remove one Family Loaf' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove one Family Loaf' }));
    expect(screen.getByText('Select a product to start the order.')).toBeTruthy();
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it('creates a walk-in order with products only and opens it for payment', async () => {
    const { posts } = await form();
    await addLoaf(3);
    await userEvent.click(continueButton());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders');
    expect(posts()[0]!.options.body).toEqual({
      departmentId: 'dep-1',
      lines: [{ itemId: 'loaf', quantity: '3' }],
    });
    expect(await screen.findByRole('heading', { name: 'Order ORD-000009' })).toBeTruthy();
  });

  it('suggests existing customers as the cashier types and sends the chosen one', async () => {
    const { posts } = await form();
    await userEvent.type(screen.getByRole('combobox'), 'ade');
    const option = await screen.findByRole('option', { name: /ade stores/i }, { timeout: 2000 });
    expect(within(option).getByText('0800 555 0142')).toBeTruthy();
    await userEvent.click(option);
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Ade Stores');
    await addLoaf();
    await userEvent.click(continueButton());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ customerId: 'ade' });
  });

  it('supports keyboard selection and Escape in the customer list', async () => {
    await form();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'ade');
    await screen.findByRole('listbox', {}, { timeout: 2000 });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await userEvent.clear(input);
    await userEvent.type(input, 'ade');
    await screen.findByRole('listbox', {}, { timeout: 2000 });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect((input as HTMLInputElement).value).toBe('Ade Stores');
  });

  it('opens a new credit account for an unknown name, with a phone, before the order', async () => {
    const { posts } = await form();
    await userEvent.type(screen.getByRole('combobox'), 'Fresh Cafe');
    await addLoaf();
    await userEvent.click(continueButton());
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Enter a phone number to open a credit account.'
    );
    expect(posts()).toHaveLength(0);
    await userEvent.type(
      screen.getByLabelText(/phone number for the new credit account/i),
      '0800 555 0199'
    );
    await userEvent.click(continueButton());
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[0]!.path).toBe('/api/v1/customers');
    expect(posts()[0]!.options.body).toMatchObject({
      displayName: 'Fresh Cafe',
      phone: '0800 555 0199',
    });
    expect(posts()[1]!.options.body).toMatchObject({ customerId: 'new-1' });
  });

  it('refuses an unknown name when the user cannot create customers', async () => {
    const { posts } = await form(
      {},
      RECEPTIONIST.filter((p) => p !== 'customers:manage')
    );
    await userEvent.type(screen.getByRole('combobox'), 'Fresh Cafe');
    await addLoaf();
    await userEvent.click(continueButton());
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /no customer account has that name/i
    );
    expect(posts()).toHaveLength(0);
  });

  it('shows the server refusal and keeps the cart', async () => {
    await form({
      'POST /api/v1/orders': () => {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Not enough stock.');
      },
    });
    await addLoaf(2);
    await userEvent.click(continueButton());
    expect(await screen.findByText('Not enough stock.')).toBeTruthy();
    expect(screen.getByLabelText('Family Loaf quantity').textContent).toBe('2');
  });

  it('is disabled while offline and keeps the draft', async () => {
    await form();
    await addLoaf(2);
    setOnline(false);
    await waitFor(() => expect((continueButton() as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByText(/you are offline/i)).toBeTruthy();
  });

  it('restores an unfinished order from this device', async () => {
    const { unmount } = await form();
    await addLoaf(2);
    unmount();
    cleanup();
    await form();
    expect(await screen.findByLabelText('Family Loaf quantity')).toHaveProperty('textContent', '2');
  });
});

describe('Reception order detail', () => {
  const detail = async (
    record: object,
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

  it('shows the order, its lines, payment summary and total', async () => {
    await detail(
      order({
        customerId: 'ade',
        customerName: 'Ade Stores',
        payments: [payment({ amount: '1000.0000' })],
      })
    );
    const facts = screen.getByText('Order details').closest('section')!;
    expect(within(facts).getByText('Ade Stores')).toBeTruthy();
    expect(within(facts).getByText('Adeola')).toBeTruthy();
    expect(within(facts).getByText('Family Loaf')).toBeTruthy();
    expect(within(facts).getByText('Order total').nextSibling!.textContent).toBe('₦3,600.00');
    const pay = screen.getByRole('heading', { name: 'Payment' }).closest('section')!;
    expect(within(pay).getByText('Amount received').nextSibling!.textContent).toBe('₦1,000.00');
    expect(within(pay).getByText('Balance due').nextSibling!.textContent).toBe('₦2,600.00');
  });

  it('expands a product line to its unit price', async () => {
    await detail(order());
    await userEvent.click(screen.getByRole('button', { name: /family loaf/i }));
    expect(screen.getByText('Unit price').nextSibling!.textContent).toBe('₦1,200.00');
  });

  it('records a split payment of cash and a referenced transfer', async () => {
    const { posts } = await detail(order());
    const form = screen.getByRole('form', { name: /payment for ORD-000001/i });
    fireEvent.change(within(form).getByLabelText(/cash received/i), { target: { value: '1000' } });
    await userEvent.click(within(form).getByRole('button', { name: /add payment method/i }));
    fireEvent.change(within(form).getByLabelText(/transfer amount/i), {
      target: { value: '2600' },
    });
    fireEvent.change(within(form).getByLabelText(/transaction reference/i), {
      target: { value: 'TRF-9' },
    });
    expect(within(form).getByText('Balance still to record').nextSibling!.textContent).toBe(
      '₦0.00'
    );
    await userEvent.click(within(form).getByRole('button', { name: /save payment/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/payments');
    expect(posts()[0]!.options.body).toEqual({
      tenders: [
        { tenderType: 'CASH', amount: '1000' },
        { tenderType: 'TRANSFER', amount: '2600', bankReference: 'TRF-9' },
      ],
    });
  });

  it('labels a smaller amount as a partial payment', async () => {
    await detail(order());
    const form = screen.getByRole('form', { name: /payment for/i });
    fireEvent.change(within(form).getByLabelText(/cash received/i), { target: { value: '500' } });
    expect(within(form).getByRole('button', { name: 'Save partial payment' })).toBeTruthy();
  });

  it.each([
    ['a blank amount', '', /number above zero/i],
    ['a malformed amount', '12,5', /number above zero/i],
    ['zero', '0', /number above zero/i],
    ['more than is due', '3600.01', /reduce the entered amount/i],
  ])('blocks %s', async (_name, amount, message) => {
    const { posts } = await detail(order());
    const form = screen.getByRole('form', { name: /payment for/i });
    fireEvent.change(within(form).getByLabelText(/cash received/i), { target: { value: amount } });
    await userEvent.click(within(form).getByRole('button', { name: /save/i }));
    expect((await within(form).findByRole('alert')).textContent).toMatch(message);
    expect(posts()).toHaveLength(0);
  });

  it('requires a reference for each bank transfer', async () => {
    const { posts } = await detail(order());
    const form = screen.getByRole('form', { name: /payment for/i });
    fireEvent.change(within(form).getByLabelText(/^method/i), { target: { value: 'TRANSFER' } });
    fireEvent.change(within(form).getByLabelText(/transfer amount/i), { target: { value: '100' } });
    await userEvent.click(within(form).getByRole('button', { name: /save/i }));
    expect((await within(form).findByRole('alert')).textContent).toMatch(/reference or note/i);
    expect(posts()).toHaveLength(0);
  });

  it('removes an added payment entry', async () => {
    await detail(order());
    const form = screen.getByRole('form', { name: /payment for/i });
    await userEvent.click(within(form).getByRole('button', { name: /add payment method/i }));
    expect(within(form).getAllByText(/payment entry/i)).toHaveLength(2);
    await userEvent.click(within(form).getByRole('button', { name: 'Remove payment 2' }));
    expect(within(form).getAllByText(/payment entry/i)).toHaveLength(1);
  });

  it('shows no payment form without payments:create or once the order is settled', async () => {
    await detail(
      order(),
      {},
      RECEPTIONIST.filter((p) => p !== 'payments:create')
    );
    expect(screen.queryByRole('form', { name: /payment for/i })).toBeNull();
    cleanup();
    await detail(paidOrder());
    expect(screen.queryByRole('form', { name: /payment for/i })).toBeNull();
  });

  it('pushes a paid order to Dispatch only after confirming', async () => {
    const { posts } = await detail(paidOrder());
    await userEvent.click(screen.getByRole('button', { name: 'Push to Dispatch' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/bay a will see this order/i)).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Push to Dispatch' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/push');
    expect(posts()[0]!.options.body).toEqual({ dispatchDepartmentId: 'd1' });
    expect(await screen.findByText('ORD-000001 sent to Dispatch.')).toBeTruthy();
  });

  it('can be dismissed without pushing', async () => {
    const { posts } = await detail(paidOrder());
    await userEvent.click(screen.getByRole('button', { name: 'Push to Dispatch' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' })
    );
    expect(posts()).toHaveLength(0);
  });

  it('warns when there is no dispatch department to push to', async () => {
    await detail(paidOrder(), { 'GET /api/v1/orders/dispatch-departments': [] });
    await userEvent.click(screen.getByRole('button', { name: 'Push to Dispatch' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /no active dispatch department/i
    );
  });

  it('sells an unpaid customer order on credit, then pushes it', async () => {
    const { posts } = await detail(order({ customerId: 'ade', customerName: 'Ade Stores' }));
    expect(
      screen.getByText('₦3,600.00 will be added to Ade Stores’s credit balance.')
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Push to Dispatch on credit' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Push to Dispatch on credit',
      })
    );
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[0]!.path).toBe('/api/v1/orders/o1/payments');
    expect(posts()[0]!.options.body).toEqual({
      tenders: [{ tenderType: 'DEBT', amount: '3600.0000' }],
    });
    expect(posts()[1]!.path).toBe('/api/v1/orders/o1/push');
  });

  it('does not push on credit when the credit is refused', async () => {
    const { posts } = await detail(order({ customerId: 'ade', customerName: 'Ade Stores' }), {
      'POST /api/v1/orders/o1/payments': () => {
        throw new ApiError(422, 'CREDIT_LIMIT', 'Over the credit limit.');
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Push to Dispatch on credit' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Push to Dispatch on credit',
      })
    );
    expect(await screen.findByText('Over the credit limit.')).toBeTruthy();
    expect(posts().map((p) => p.path)).toEqual(['/api/v1/orders/o1/payments']);
  });

  it('explains that walk-in orders must be paid in full', async () => {
    await detail(order());
    expect(screen.getByText(/walk-in orders must be paid in full/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /push to dispatch/i })).toBeNull();
  });

  it('cancels only with a reason', async () => {
    const { posts } = await detail(order());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm cancellation' }));
    expect(await screen.findByText('Enter the reason for cancelling.')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Customer left');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm cancellation' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ reason: 'Customer left' });
  });

  it.each(['PUSHED', 'FULFILLED', 'CANCELLED'] as const)(
    'offers no payment, push or cancel on a %s order',
    async (status) => {
      await detail(order({ status }));
      expect(screen.queryByRole('button', { name: /cancel order|push/i })).toBeNull();
      expect(screen.queryByRole('form', { name: /payment for/i })).toBeNull();
    }
  );

  it('gates push and cancel on permissions', async () => {
    await detail(
      paidOrder(),
      {},
      RECEPTIONIST.filter((p) => p !== 'orders:push' && p !== 'orders:cancel')
    );
    expect(screen.queryByRole('button', { name: /push to dispatch/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  });

  it('logs every step of the order and lets each row expand', async () => {
    await detail(
      order({
        status: 'PUSHED',
        createdAt: '2026-12-22T07:00:00.000Z',
        payments: [payment({ amount: '3600.0000', createdAt: '2026-12-22T07:05:00.000Z' })],
        pushedAt: '2026-12-22T07:10:00.000Z',
        pushedByName: 'Adeola',
        dispatchDepartmentName: 'Bay A',
      })
    );
    const logs = screen.getByRole('heading', { name: 'Logs' }).closest('section')!;
    const rows = within(logs).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('button').textContent)).toEqual([
      'Sent to Dispatch',
      'Payment recorded',
      'Order taken',
    ]);
    await userEvent.click(within(logs).getByRole('button', { name: /sent to dispatch/i }));
    expect(within(logs).getByText('Details').nextSibling!.textContent).toBe('Bay A');
  });

  it('reports an order that cannot be loaded and retries', async () => {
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
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Order ORD-000001' })).toBeTruthy();
  });

  it('returns to the customer account or the shift it was opened from', async () => {
    open({
      type: 'RECEPTION',
      path: '/records/o1?from=credit&customer=ade',
      permissions: RECEPTIONIST,
      routes: { ...base, 'GET /api/v1/orders/o1': order({ customerName: 'Ade Stores' }) },
    });
    const back = await screen.findByRole('link', { name: /ade stores credit activity/i });
    expect(back.getAttribute('href')).toBe('/workspace/dep-1/credits/ade');
  });
});
