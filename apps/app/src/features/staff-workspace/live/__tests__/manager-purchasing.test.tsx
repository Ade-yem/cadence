// @vitest-environment jsdom
/** @file Purchase orders and deliveries: raising, receiving, cancelling and reversing. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { dayKey, shiftDay } from '../common';
import { open, page, savedToast, setOnline } from './harness';
import {
  MANAGER,
  managerRoutes,
  orderLine,
  purchaseOrder,
  purchasing,
  receipt,
} from './manager-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const view = (path: string, routes: Record<string, unknown> = {}, permissions = MANAGER) =>
  open({ type: 'STORE', path, permissions, routes: managerRoutes(routes) });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const without = (...taken: string[]) => MANAGER.filter((p) => !taken.includes(p));

/** 25 kg of flour at ₦900 = ₦22,500, from Lagos Mills. */
const fillDelivery = async () => {
  await screen.findByRole('form', { name: 'Record delivery' });
  type('Material 1', 'flour');
  type('Quantity of Flour', '25');
  type('Unit cost of Flour', '900');
  type('Supplier', 'mills');
  type(/reference/, 'INV-7');
};

describe('recording a delivery', () => {
  it('adds it up while typing, then sends exact decimals once with a key', async () => {
    const { posts, session } = view('/deliveries/new', {
      'POST /api/v1/procurement/receipts': receipt(),
      'GET /api/v1/procurement/receipts': page([receipt()]),
    });
    await fillDelivery();
    expect(screen.getAllByText('₦22,500.00')).toHaveLength(2);
    await press('Record delivery');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options).toMatchObject({
      body: {
        supplierId: 'mills',
        departmentId: 'dep-1',
        supplierReference: 'INV-7',
        receivedOn: dayKey(new Date()),
        lines: [{ itemId: 'flour', quantity: '25', unitCost: '900' }],
      },
      scope: { tenantId: session.tenantId, branchId: 'br-1', departmentId: 'dep-1' },
    });
    expect(posts()[0]!.options.idempotencyKey).toBeTruthy();
    expect((await savedToast()).textContent).toContain('RCV-000001 recorded');
    expect(await screen.findByRole('table', { name: 'Deliveries' })).toBeTruthy();
  });

  it.each([
    ['flour', 'Flour', '0'],
    ['flour', 'Flour', '-1'],
    ['flour', 'Flour', '1.00001'],
    ['flour', 'Flour', 'abc'],
    ['eggs', 'Eggs', '1.5'],
  ])('refuses %s × "%s" beside the field and sends nothing', async (id, name, quantity) => {
    const { posts } = view('/deliveries/new');
    await fillDelivery();
    type('Material 1', id);
    type(`Quantity of ${name}`, quantity);
    await press('Record delivery');
    expect(screen.getByLabelText(`Quantity of ${name}`).getAttribute('aria-invalid')).toBe('true');
    expect(posts()).toHaveLength(0);
  });

  it('asks for whatever is missing', async () => {
    const { posts } = view('/deliveries/new');
    await screen.findByRole('form', { name: 'Record delivery' });
    await press('Record delivery');
    expect(screen.getByText('Choose a material', { ignore: 'option' })).toBeTruthy();
    expect(screen.getByText('Choose who delivered it')).toBeTruthy();
    expect(screen.getByText(/Enter the number on the supplier/)).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('adds and removes lines, and points out a repeated material', async () => {
    const { posts } = view('/deliveries/new');
    await fillDelivery();
    await press('Add material');
    type('Material 2', 'flour');
    expect(screen.getByText('This is already above')).toBeTruthy();
    await press('Record delivery');
    expect(posts()).toHaveLength(0);
    await userEvent.click(screen.getAllByRole('button', { name: 'Remove Flour' })[1]!);
    expect(screen.queryByLabelText('Material 2')).toBeNull();
  });

  it('keeps the form after a failure and retries with the same key', async () => {
    let fail = true;
    const { posts } = view('/deliveries/new', {
      'POST /api/v1/procurement/receipts': () => {
        if (fail) throw new ApiError(0, 'CONNECTION_FAILED', 'Not confirmed.', true);
        return receipt();
      },
    });
    await fillDelivery();
    await press('Record delivery');
    expect(await screen.findByText('Not confirmed.')).toBeTruthy();
    expect((screen.getByLabelText('Quantity of Flour') as HTMLInputElement).value).toBe('25');
    fail = false;
    await press('Record delivery');
    await savedToast();
    expect(posts()).toHaveLength(2);
    expect(posts()[1]!.options.idempotencyKey).toBe(posts()[0]!.options.idempotencyKey);
  });

  it('cannot be sent twice while saving', async () => {
    let done!: (value: unknown) => void;
    const { posts } = view('/deliveries/new', {
      'POST /api/v1/procurement/receipts': () => new Promise((resolve) => (done = resolve)),
    });
    await fillDelivery();
    const form = screen.getByRole('form', { name: 'Record delivery' });
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(posts()).toHaveLength(1));
    done(receipt());
    await savedToast();
    expect(posts()).toHaveLength(1);
  });

  it('cannot be sent offline, and the draft survives a reload', async () => {
    const first = view('/deliveries/new');
    await fillDelivery();
    setOnline(false);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Record delivery' }) as HTMLButtonElement).disabled
      ).toBe(true)
    );
    expect(first.posts()).toHaveLength(0);
    first.unmount();
    setOnline(true);
    view('/deliveries/new');
    expect(((await screen.findByLabelText('Quantity of Flour')) as HTMLInputElement).value).toBe(
      '25'
    );
  });

  it('starts empty when the saved draft is damaged', async () => {
    localStorage.setItem('cadence:draft:ten-1:user-1:dep-1:delivery', '{"rows":[{"itemId":5}]}');
    view('/deliveries/new');
    expect(((await screen.findByLabelText('Material 1')) as HTMLSelectElement).value).toBe('');
  });

  it('opened from an order, asks what arrived of what is still to come', async () => {
    const order = purchaseOrder({
      status: 'PARTIALLY_RECEIVED',
      lines: [
        orderLine({ receivedQuantity: '60.0000' }),
        orderLine({ id: 'l2', itemId: 'sugar', itemName: 'Sugar', receivedQuantity: '100.0000' }),
      ],
    });
    const { posts } = view('/deliveries/new?order=po1', {
      'GET /api/v1/procurement/purchase-orders/po1': order,
      'POST /api/v1/procurement/receipts': receipt({ purchaseOrderId: 'po1' }),
    });
    expect(await screen.findByText('40 kg still to come')).toBeTruthy();
    // What has all arrived is not asked for again, and the supplier is the order's.
    expect(screen.queryByLabelText('Sugar arrived')).toBeNull();
    expect(screen.queryByLabelText('Supplier')).toBeNull();
    expect((screen.getByLabelText('Unit cost of Flour') as HTMLInputElement).value).toBe('900');
    type(/reference/, 'INV-8');
    type('Flour arrived', '41');
    expect(screen.getByText('Only 40 kg is still to come')).toBeTruthy();
    await press('Record delivery');
    expect(posts()).toHaveLength(0);
    type('Flour arrived', '40');
    await press('Record delivery');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({
      purchaseOrderId: 'po1',
      supplierId: 'mills',
      lines: [{ itemId: 'flour', quantity: '40', unitCost: '900' }],
    });
  });

  it('says so when the order is closed', async () => {
    view('/deliveries/new?order=po1', {
      'GET /api/v1/procurement/purchase-orders/po1': purchaseOrder({ status: 'RECEIVED' }),
    });
    expect(await screen.findByText('PO-000001 is closed')).toBeTruthy();
    await press('Record without an order');
    expect(await screen.findByLabelText('Supplier')).toBeTruthy();
  });

  it('is refused without procurement:create, and the old address still works', async () => {
    const { calls } = view('/deliveries/new', {}, without('procurement:create'));
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(calls.some((c) => c.path.includes('/procurement'))).toBe(false);
    cleanup();
    view('/receipts/new');
    expect(await screen.findByRole('heading', { name: 'Record delivery' })).toBeTruthy();
  });
});

describe('deliveries', () => {
  const drawer = async (patch: object = {}, routes = {}, permissions = MANAGER) => {
    const result = view(
      '/deliveries',
      {
        'GET /api/v1/procurement/receipts': page([receipt(patch)]),
        'GET /api/v1/procurement/receipts/r1': receipt(patch),
        ...routes,
      },
      permissions
    );
    await userEvent.click(await screen.findByRole('button', { name: /RCV-000001/ }));
    await screen.findByText('Supplier’s reference', { selector: 'dt' });
    return result;
  };

  it('shows the server’s figures and closes back to the row', async () => {
    await drawer();
    expect(screen.getByText('Flour, 25 kg at ₦900.00')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement?.textContent).toContain('RCV-000001');
  });

  it('reverses only with a reason', async () => {
    const { posts } = await drawer(
      {},
      {
        'POST /api/v1/procurement/receipts/r1/reverse': receipt({ status: 'REVERSED' }),
      }
    );
    await press('Reverse delivery');
    await press('Reverse delivery');
    expect(screen.getByText('Say why')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    type('Reason', 'Recorded twice');
    await press('Reverse delivery');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ reason: 'Recorded twice' });
    expect((await savedToast()).textContent).toContain('RCV-000001 reversed');
  });

  it('explains when the goods have been used already', async () => {
    await drawer(
      {},
      {
        'POST /api/v1/procurement/receipts/r1/reverse': () => {
          throw new ApiError(409, 'STOCK_INSUFFICIENT', 'Not enough stock');
        },
      }
    );
    await press('Reverse delivery');
    type('Reason', 'Recorded twice');
    await press('Reverse delivery');
    expect(await screen.findByText(/Some of this has been used already/)).toBeTruthy();
  });

  it('does not offer to reverse without ledger:reverse, or one already reversed', async () => {
    await drawer({}, {}, without('ledger:reverse'));
    expect(screen.queryByRole('button', { name: 'Reverse delivery' })).toBeNull();
    cleanup();
    await drawer({ status: 'REVERSED', reversalReason: 'Wrong supplier' });
    expect(screen.queryByRole('button', { name: 'Reverse delivery' })).toBeNull();
    expect(screen.getByText('Wrong supplier')).toBeTruthy();
  });

  it('asks again after a failed load', async () => {
    let fail = true;
    view('/deliveries', {
      'GET /api/v1/procurement/receipts': () => {
        if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
        return page([receipt()]);
      },
    });
    expect(await screen.findByText('Service down')).toBeTruthy();
    fail = false;
    await press('Try again');
    expect(await screen.findByRole('button', { name: /RCV-000001/ })).toBeTruthy();
  });
});

describe('purchase orders', () => {
  it('raises one with exact decimals', async () => {
    const { posts } = view('/purchase-orders/new', {
      'POST /api/v1/procurement/purchase-orders': purchaseOrder(),
    });
    await screen.findByRole('form', { name: 'Raise purchase order' });
    type('Material 1', 'flour');
    type('Quantity of Flour', '100');
    type('Unit cost of Flour', '900.50');
    type('Supplier', 'mills');
    await press('Raise purchase order');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      supplierId: 'mills',
      departmentId: 'dep-1',
      lines: [{ itemId: 'flour', quantity: '100', expectedUnitCost: '900.50' }],
    });
    expect((await savedToast()).textContent).toContain('PO-000001 raised');
  });

  it('starts with the material it was opened for', async () => {
    view('/purchase-orders/new?item=sugar');
    await waitFor(async () =>
      expect(((await screen.findByLabelText('Material 1')) as HTMLSelectElement).value).toBe(
        'sugar'
      )
    );
  });

  it('refuses a day that has passed', async () => {
    const { posts } = view('/purchase-orders/new');
    await screen.findByRole('form', { name: 'Raise purchase order' });
    type(/Expected/, shiftDay(dayKey(new Date()), -1));
    expect(screen.getByText('This day has passed')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('points out what is late', async () => {
    view('/purchase-orders', {
      'GET /api/v1/procurement/purchase-orders/summary': purchasing([
        { expectedOn: shiftDay(dayKey(new Date()), -1) },
      ]),
    });
    expect((await screen.findAllByText(/^Late, due/)).length).toBeGreaterThan(0);
  });

  const opened = async (patch: object = {}, routes = {}, permissions = MANAGER) => {
    const result = view(
      '/purchase-orders?order=po1',
      {
        'GET /api/v1/procurement/purchase-orders': page([purchaseOrder(patch)]),
        'GET /api/v1/procurement/purchase-orders/po1': purchaseOrder(patch),
        ...routes,
      },
      permissions
    );
    await within(await screen.findByRole('dialog')).findByText(/^Flour, 100 kg at/);
    return result;
  };

  it('shows one, with the way to receive it', async () => {
    await opened({
      receipts: [
        {
          id: 'r1',
          number: 'RCV-000001',
          status: 'POSTED',
          receivedOn: '2026-12-21',
          totalAmount: '22500.0000',
          currency: 'NGN',
        },
      ],
    });
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('link', { name: 'Record delivery' }).getAttribute('href')).toBe(
      '/workspace/dep-1/deliveries/new?order=po1'
    );
    expect(dialog.getByRole('link', { name: /RCV-000001/ }).getAttribute('href')).toBe(
      '/workspace/dep-1/deliveries?delivery=r1'
    );
  });

  it('cancels the rest with a reason and the version that was read', async () => {
    const { posts } = await opened(
      { status: 'PARTIALLY_RECEIVED' },
      {
        'POST /api/v1/procurement/purchase-orders/po1/cancel': purchaseOrder({
          status: 'CANCELLED',
        }),
      }
    );
    await press('Cancel the rest');
    type('Reason', 'Out of stock');
    await press('Cancel the rest');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({ reason: 'Out of stock', expectedVersion: 3 });
    expect((await savedToast()).textContent).toContain('The rest of PO-000001 is cancelled');
  });

  it('offers nothing on a closed order, or without the right to cancel', async () => {
    await opened({ status: 'RECEIVED' });
    expect(screen.queryByRole('button', { name: /^Cancel/ })).toBeNull();
    expect(
      within(screen.getByRole('dialog')).queryByRole('link', { name: 'Record delivery' })
    ).toBeNull();
    cleanup();
    await opened({}, {}, without('procurement:po:cancel'));
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  });
});
