// @vitest-environment jsdom
/**
 * @file The Dispatch pages: the overview, the blind count of incoming stock, orders to fulfil, stock
 * and the stock count. None of them shows money.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const OFFICER = [
  'items:read',
  'transfer:read',
  'transfer:accept',
  'fulfillment:read',
  'fulfillment:complete',
  'inventory:read',
  'inventory:count',
];
const at = '2026-12-10T10:00:00.000Z';
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const show = (path: string, routes: Record<string, unknown> = {}, permissions = OFFICER) =>
  open({ type: 'DISPATCH', path, permissions, routes });
const refuse = (status: number, code: string, message: string) => () => {
  throw new ApiError(status, code, message);
};

const transfer = (locked: [string, string] | null = null) => ({
  id: 't1',
  number: 'TRF-000001',
  status: 'PENDING',
  destinationDepartmentId: 'dep-1',
  createdAt: at,
  batchNumber: 'BAT-000009',
  sentByName: 'Adedayo',
  lines: [
    ['l1', 'loaf', 'Family Loaf'],
    ['l2', 'roll', 'Butter Rolls'],
  ].map(([id, itemId, itemName], n) => ({
    id,
    itemId,
    itemName,
    uom: 'EACH',
    lockedQuantity: locked?.[n] ?? null,
  })),
});
const accepted = (status = 'ACCEPTED') => ({
  id: 't1',
  number: 'TRF-000001',
  status,
  destinationDepartmentId: 'dep-1',
  discrepancyReason: null,
  lines: [],
});
const row = (id: string, off: string[]) => ({
  id,
  number: `TRF-${id}`,
  status: off.some((o) => o !== '0.0000') ? 'ACCEPTED_WITH_DISCREPANCY' : 'ACCEPTED',
  batchNumber: 'BAT-000008',
  acceptedAt: at,
  acceptedByName: 'Kamal',
  discrepancyReason: null,
  lines: off.map((discrepancyQuantity, n) => ({
    itemId: `i${n}`,
    itemName: ['Family Loaf', 'Butter Rolls'][n],
    uom: 'EACH',
    acceptedQuantity: '78.0000',
    discrepancyQuantity,
  })),
});
const order = (patch: object = {}, onHand = '205.0000') => ({
  id: 'o1',
  number: 'ORD-000147',
  status: 'PUSHED',
  customerName: 'Grand Cafe',
  dispatchDepartmentId: 'dep-1',
  pushedAt: at,
  fulfilledAt: null,
  items: [{ itemId: 'loaf', name: 'Family Loaf', uom: 'EACH', quantity: '40.0000', onHand }],
  ...patch,
});
const balance = (name: string, quantity: string, number: string | null = 'ORD-000143') => ({
  departmentId: 'dep-1',
  departmentName: 'Dispatch',
  itemId: name,
  itemName: name,
  itemType: 'FINISHED_GOOD',
  uom: 'EACH',
  quantity,
  lastChange: number && { movementType: 'FULFILLMENT', sourceNumber: number, at },
});

describe('incoming stock', () => {
  const incoming = async (routes: Record<string, unknown> = {}, permissions = OFFICER) => {
    const view = show(
      '/transfers',
      {
        'GET /api/v1/transfers/pending': page([transfer()]),
        'POST /api/v1/transfers/t1/accept': accepted(),
        ...routes,
      },
      permissions
    );
    await screen.findByRole('heading', { name: 'TRF-000001' });
    return view;
  };

  it('says who sent it, and leaves the quantity to be counted', async () => {
    await incoming();
    expect(screen.getByText('BAT-000009')).toBeTruthy();
    expect(screen.getByText('Adedayo')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Family Loaf counted').value).toBe('');
    expect(document.body.textContent).not.toMatch(/should be|expected/i);
  });

  it('accepts every line, adds it to stock and reads the lists again', async () => {
    const { posts, calls } = await incoming();
    set('Family Loaf counted', '48');
    set('Butter Rolls counted', '0');
    await press('Accept');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toEqual({
      lines: [
        { lineId: 'l1', acceptedQuantity: '48' },
        { lineId: 'l2', acceptedQuantity: '0' },
      ],
    });
    expect((await savedToast()).textContent).toContain('48 Family Loaf and 0 Butter Rolls added');
    for (const list of ['/pending', '/accepted'])
      await waitFor(() =>
        expect(calls.filter((c) => c.url.pathname.endsWith(list)).length).toBeGreaterThan(1)
      );
  });

  it.each([
    ['', 'Enter 0 if none came'],
    ['-1', 'Enter a whole number'],
    ['1.5', 'Enter a whole number'],
  ])('refuses "%s" beside the field', async (value, message) => {
    const { posts } = await incoming();
    set('Family Loaf counted', value);
    set('Butter Rolls counted', '10');
    await press('Accept');
    expect(screen.getByText(message)).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('locks a count that differs and asks why', async () => {
    let tries = 0;
    const { posts } = await incoming({
      'POST /api/v1/transfers/t1/accept': () => {
        tries += 1;
        if (tries === 1) refuse(409, 'DISCREPANCY_REASON_REQUIRED', 'It differs.')();
        return accepted('ACCEPTED_WITH_DISCREPANCY');
      },
    });
    set('Family Loaf counted', '47');
    set('Butter Rolls counted', '10');
    await press('Accept');
    expect(
      await screen.findByText('Your count is different from what Production sent')
    ).toBeTruthy();
    expect(screen.queryByLabelText('Family Loaf counted')).toBeNull();
    await press('Accept with a difference');
    expect(screen.getByText('Say why it might differ')).toBeTruthy();
    expect(posts()).toHaveLength(1);
    set('Reason', 'Two crushed');
    await press('Accept with a difference');
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.options.body).toEqual({
      ...(posts()[0]!.options.body as object),
      reason: 'Two crushed',
    });
  });

  it('after a reload still shows the locked count and only asks why', async () => {
    const { posts } = await incoming({
      'GET /api/v1/transfers/pending': page([transfer(['47.0000', '10.0000'])]),
    });
    expect(screen.getByText('47')).toBeTruthy();
    set('Reason', 'Crushed');
    await press('Accept with a difference');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ reason: 'Crushed' });
  });

  it('cannot accept without permission or while offline', async () => {
    await incoming({}, ['transfer:read']);
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull();
    cleanup();
    await incoming();
    act(() => setOnline(false));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Accept' }).disabled).toBe(true);
  });

  it('says when nothing waits, and lists what came in with how far it was off', async () => {
    show('/transfers', {
      'GET /api/v1/transfers/accepted': page([
        row('1', ['0.0000']),
        row('2', ['-2.0000']),
        row('3', ['-2.0000', '1.0000']),
      ]),
    });
    expect(await screen.findByText('Nothing to count')).toBeTruthy();
    const table = within(await screen.findByRole('table', { name: 'Accepted today' }));
    for (const text of ['Accepted', 'Accepted, 2 short', 'Accepted with differences'])
      expect((await table.findAllByText(text)).length).toBeGreaterThan(0);
  });

  it('offers another try when the list cannot load', async () => {
    let up = false;
    show('/transfers', {
      'GET /api/v1/transfers/pending': () =>
        up ? page([transfer()]) : refuse(500, 'X', 'The server did not answer.')(),
    });
    expect(await screen.findByText('Couldn’t load incoming stock')).toBeTruthy();
    up = true;
    await press('Try again');
    expect(await screen.findByRole('heading', { name: 'TRF-000001' })).toBeTruthy();
  });
});

describe('orders to fulfil', () => {
  const queue = async (routes: Record<string, unknown> = {}, permissions = OFFICER) => {
    const view = show(
      '/fulfilment',
      {
        'GET /api/v1/fulfillment/queue': page([order()]),
        'POST /api/v1/orders/o1/fulfill': order({ status: 'FULFILLED', fulfilledAt: at }),
        ...routes,
      },
      permissions
    );
    await screen.findByRole('heading', { name: 'ORD-000147' });
    return view;
  };
  const mark = () => press('Mark ORD-000147 as fulfilled');
  const dialog = () => within(screen.getByRole('dialog', { name: 'Fulfil ORD-000147?' }));

  it('lists what to pack and what is in stock, with no money', async () => {
    await queue();
    expect(screen.getByText(/Grand Cafe, sent/)).toBeTruthy();
    expect(screen.getByText('205 in stock')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NGN|₦|price|paid|total/i);
  });

  it('says what will leave before taking it', async () => {
    const { posts } = await queue();
    await mark();
    expect(dialog().getByText('Family Loaf').nextSibling!.textContent).toBe('40');
    await userEvent.click(dialog().getByRole('button', { name: 'Not yet' }));
    expect(posts()).toHaveLength(0);
    await mark();
    await userEvent.click(dialog().getByRole('button', { name: 'Mark as fulfilled' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.idempotencyKey).toBeTruthy();
    expect((await savedToast()).textContent).toContain('ORD-000147 fulfilled');
  });

  it.each([
    ['28.0000', 'Only 28 in stock', '12 Family Loaf short'],
    ['0.0000', 'None in stock', '40 Family Loaf short'],
  ])('holds an order back with %s in stock', async (onHand, inStock, short) => {
    await queue({ 'GET /api/v1/fulfillment/queue': page([order({}, onHand)]) });
    expect(screen.getByText(inStock)).toBeTruthy();
    expect(screen.getByText(new RegExp(short))).toBeTruthy();
    const button = screen.getByRole<HTMLButtonElement>('button', { name: /as fulfilled/ });
    expect(button.disabled).toBe(true);
  });

  it('says so when another device got there first', async () => {
    await queue({
      'POST /api/v1/orders/o1/fulfill': refuse(
        409,
        'INVALID_STATUS_TRANSITION',
        'Order state changed.'
      ),
    });
    await mark();
    await userEvent.click(dialog().getByRole('button', { name: 'Mark as fulfilled' }));
    expect(await screen.findByText('ORD-000147 is no longer waiting')).toBeTruthy();
    expect(screen.getByText(/^It was already fulfilled, perhaps on another device/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the order open when stock ran out meanwhile', async () => {
    await queue({
      'POST /api/v1/orders/o1/fulfill': refuse(409, 'STOCK_INSUFFICIENT', 'Not enough stock.'),
    });
    await mark();
    await userEvent.click(dialog().getByRole('button', { name: 'Mark as fulfilled' }));
    expect(await dialog().findByText('Not enough stock.')).toBeTruthy();
  });

  it('cannot fulfil without permission or while offline', async () => {
    await queue({}, ['fulfillment:read']);
    expect(screen.queryByRole('button', { name: /fulfilled/ })).toBeNull();
    cleanup();
    await queue();
    act(() => setOnline(false));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /fulfilled/ }).disabled).toBe(
      true
    );
  });
});

describe('stock', () => {
  it('lists finished goods and opens the movements of one', async () => {
    const { calls } = show('/stock', {
      'GET /api/v1/inventory/balances': page([
        balance('Family Loaf', '64.0000'),
        balance('Chin Chin', '0.0000', null),
      ]),
      'GET /api/v1/inventory/history': {
        data: [
          ['FULFILLMENT', 'ORD-000143', '-50.0000', '64.0000'],
          ['TRANSFER_ACCEPTED', 'TRF-000060', '114.0000', '114.0000'],
        ].map(([movementType, sourceNumber, quantityDelta, left], n) => ({
          id: `m${n}`,
          movementType,
          sourceNumber,
          quantityDelta,
          balance: left,
          createdByName: 'Kamal',
          createdAt: at,
        })),
        page: { limit: 20, nextCursor: null },
      },
    });
    expect(await screen.findByText('Out')).toBeTruthy();
    expect(screen.getByText(/^Fulfilled ORD-000143/)).toBeTruthy();
    await press('Family Loaf');
    const drawer = within(await screen.findByRole('dialog', { name: 'Family Loaf' }));
    expect(await drawer.findByText('Accepted TRF-000060')).toBeTruthy();
    expect(drawer.getByText('−50')).toBeTruthy();
    expect(drawer.getByText('+114')).toBeTruthy();
    expect(drawer.getByText('114 left')).toBeTruthy();
    const asked = calls.find((c) => c.url.pathname.endsWith('/history'))!.url.searchParams;
    expect([asked.get('departmentId'), asked.get('itemId')]).toEqual(['dep-1', 'Family Loaf']);
  });

  it('searches on the server', async () => {
    const { calls } = show('/stock');
    fireEvent.change(await screen.findByLabelText('Product name'), { target: { value: 'pie' } });
    expect(await screen.findByText('Nothing matches “pie”')).toBeTruthy();
    expect(calls.some((c) => c.url.searchParams.get('search') === 'pie')).toBe(true);
  });
});

describe('stock count', () => {
  const count = async () => {
    const view = show('/counts', {
      'GET /api/v1/items': page(
        ['Family Loaf', 'Meat Pie'].map((name) => ({
          id: name,
          tenantId: 'ten-1',
          itemType: 'FINISHED_GOOD',
          name,
          sku: null,
          uom: 'EACH',
          status: 'ACTIVE',
          currency: null,
          sellingPrice: null,
        }))
      ),
      'POST /api/v1/inventory/counts': {
        id: 'c1',
        number: 'CNT-000001',
        departmentId: 'dep-1',
        note: null,
        shiftId: null,
        createdByMembershipId: 'm',
        createdAt: at,
        lines: [
          {
            itemId: 'Family Loaf',
            countedQuantity: '45.0000',
            expectedQuantity: '47.0000',
            varianceQuantity: '-2.0000',
          },
        ],
      },
    });
    await screen.findByLabelText('Family Loaf counted');
    return view;
  };

  it('saves only what was counted, and never shows what was expected', async () => {
    const { posts } = await count();
    set('Family Loaf counted', '45');
    set('Notes (optional)', 'Top shelf only');
    expect(screen.getByText('1 of 2')).toBeTruthy();
    await press('Save count');
    await waitFor(() =>
      expect(posts()[0]!.options.body).toEqual({
        departmentId: 'dep-1',
        lines: [{ itemId: 'Family Loaf', countedQuantity: '45' }],
        note: 'Top shelf only',
      })
    );
    expect((await savedToast()).textContent).toContain('Count of 1 product saved');
    expect(screen.getByRole('main').textContent).not.toContain('47');
    expect(screen.getByLabelText<HTMLInputElement>('Family Loaf counted').value).toBe('');
  });

  it('needs at least one product, counted in whole numbers', async () => {
    const { posts } = await count();
    await press('Save count');
    expect(screen.getByText('Count at least one product first')).toBeTruthy();
    set('Family Loaf counted', '1.5');
    await press('Save count');
    expect(screen.getByText('Enter a whole number, or 0')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });
});

describe('the overview', () => {
  it('leads with what waits, then stock and the latest records', async () => {
    show('', {
      'GET /api/v1/transfers/pending': page([transfer()]),
      'GET /api/v1/fulfillment/queue': {
        ...page([order()]),
        page: { page: 1, pageSize: 1, totalRecords: 2, totalPages: 2 },
      },
      'GET /api/v1/inventory/balances': page([balance('Family Loaf', '64.0000')]),
      'GET /api/v1/activity': {
        data: [
          {
            id: 'a1',
            type: 'ORDER_FULFILLED',
            occurredAt: at,
            title: 'ORD-000140 fulfilled',
            actorName: 'Kamal',
            departmentName: 'Dispatch',
            detail: '3 Meat Pie, Walk-in customer',
            status: 'FULFILLED',
            target: { kind: 'fulfilment', id: 'o9' },
          },
        ],
        page: { limit: 5, nextCursor: null },
      },
    });
    expect(await screen.findByText('1 batch to count')).toBeTruthy();
    expect(screen.getByText('2 orders to fulfil')).toBeTruthy();
    expect(await screen.findByText('ORD-000140 fulfilled')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Count' }).getAttribute('href')).toBe(
      '/workspace/dep-1/transfers'
    );
    expect(document.body.textContent).not.toMatch(/₦|NGN/);
  });

  it('says so when nothing waits', async () => {
    show('');
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
  });
});
