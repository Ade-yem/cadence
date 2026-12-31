// @vitest-environment jsdom
/** @file Integration tests for the Reception overview, catalogue and logs. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, setOnline, type Call } from './harness';
import {
  RECEPTIONIST,
  activity,
  availability,
  drawer,
  order,
  paidOrder,
  product,
  shift,
  submittedShift,
} from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const items = page([
  product(),
  product({ id: 'bun', name: 'Butter Bun', sku: 'BR-002', sellingPrice: '300.0000' }),
]);
const stock = availability([['loaf', 'Family Loaf', '24.0000']]);

describe('Reception overview', () => {
  /** `lists` answers by status; a request with `from` is today's orders. */
  const overview = (
    lists: { ready?: object[]; unpaid?: object[]; today?: object[] } = {},
    extra: Record<string, unknown> = {}
  ) =>
    open({
      type: 'RECEPTION',
      path: '',
      permissions: RECEPTIONIST,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/inventory/availability': stock,
        'GET /api/v1/orders': ({ url }: Call) =>
          page(
            (url.searchParams.has('from')
              ? lists.today
              : url.searchParams.get('status') === 'PENDING_SETTLEMENT'
                ? lists.unpaid
                : lists.ready) ?? []
          ),
        'GET /api/v1/shifts/current': shift(),
        'GET /api/v1/shifts/sh1/cash': drawer(),
        ...extra,
      },
    });
  const waiting = async () =>
    within(await screen.findByRole('region', { name: 'Waiting for you' }));

  it('greets the person and adds up the drawer', async () => {
    overview();
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Good \w+, Sam Staff$/ })
    ).toBeTruthy();
    const total = await screen.findByText('Should be in the drawer', { selector: 'dt, dt *' });
    expect(total.closest('div')!.textContent).toContain('₦12,500.00');
    expect(
      screen.getByText('Cash taken', { selector: 'dt, dt *' }).closest('div')!.textContent
    ).toContain('₦4,500.00');
    expect(screen.getByRole('link', { name: 'New order' })).toBeTruthy();
  });

  it('lists the orders to send and to settle, opening a single one directly', async () => {
    overview({
      ready: [paidOrder({ id: 'r1', number: 'ORD-000007' })],
      unpaid: [order({ id: 'u1' }), order({ id: 'u2', number: 'ORD-000002' })],
    });
    const work = await waiting();
    expect(await work.findByText('1 order to send to Dispatch')).toBeTruthy();
    expect(work.getByRole('link', { name: 'Review' }).getAttribute('href')).toBe(
      '/workspace/dep-1/records/r1'
    );
    expect(await work.findByText('2 orders awaiting payment')).toBeTruthy();
    expect(work.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/workspace/dep-1/records?tab=unpaid'
    );
  });

  it('says so when nothing is waiting and no shift is open', async () => {
    overview({}, { 'GET /api/v1/shifts/current': null });
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
    expect(await screen.findByText('No shift is open')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open shift' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Record cash taken out' })).toBeNull();
  });

  it('asks the next lead to count the drawer, and not the one who handed it over', async () => {
    const handover = (membershipId: string) =>
      overview(
        {},
        {
          'GET /api/v1/shifts/current': submittedShift({ openedByName: 'Tunde' }),
          'GET /api/v1/me': { activeContext: { membershipId } },
        }
      );
    handover('m2');
    expect(await screen.findByText('Tunde is handing over the drawer')).toBeTruthy();
    cleanup();
    handover('m1');
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
  });

  it('lists today’s orders', async () => {
    overview({ today: [order({ number: 'ORD-000042' })] });
    const today = within(await screen.findByRole('region', { name: 'Today’s orders' }));
    expect(await today.findByRole('link', { name: /ORD-000042/ })).toBeTruthy();
  });

  it('shows what is available, with prices, in a side panel', async () => {
    overview();
    await userEvent.click(await screen.findByRole('button', { name: 'See what’s available' }));
    const panel = within(await screen.findByRole('dialog', { name: 'What’s available' }));
    expect((await panel.findByRole('row', { name: /Family Loaf/ })).textContent).toContain(
      '₦1,200.0024'
    );
    expect(panel.getByRole('row', { name: /Butter Bun/ }).textContent).toContain('Out');
    await userEvent.type(panel.getByLabelText('Product name'), 'bun');
    expect(panel.queryByText('Family Loaf')).toBeNull();
  });

  it('records cash taken out without leaving the page', async () => {
    overview();
    await userEvent.click(await screen.findByRole('button', { name: 'Record cash taken out' }));
    expect(await screen.findByRole('dialog', { name: 'Record cash taken out' })).toBeTruthy();
  });

  it('reports what failed to load and tries again', async () => {
    let fail = true;
    overview(
      {},
      {
        'GET /api/v1/orders': () => {
          if (fail) throw new ApiError(500, 'INTERNAL', 'Orders are unavailable.');
          return page([]);
        },
      }
    );
    const work = await waiting();
    expect(await work.findByText('Orders are unavailable.')).toBeTruthy();
    fail = false;
    await userEvent.click(work.getByRole('button', { name: 'Try again' }));
    expect(await work.findByText('Nothing is waiting')).toBeTruthy();
  });
});

describe('Reception catalogue', () => {
  const catalogue = (extra: Record<string, unknown> = {}) =>
    open({
      type: 'RECEPTION',
      path: '/catalogue',
      permissions: RECEPTIONIST,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/inventory/availability': stock,
        ...extra,
      },
    });

  it('shows each product with its price and what Dispatch has left', async () => {
    catalogue();
    const loaf = await screen.findByRole('row', { name: /Family Loaf/ });
    expect(loaf.textContent).toBe('Family LoafBR-001each24Available₦1,200.00');
    expect(screen.getByRole('row', { name: /Butter Bun/ }).textContent).toContain('Out of stock');
  });

  it('filters by stock and searches by code', async () => {
    catalogue();
    await screen.findByRole('row', { name: /Family Loaf/ });
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'in');
    expect(screen.queryByText('Butter Bun')).toBeNull();
    await userEvent.type(screen.getByLabelText('Product name or code'), 'br-002');
    expect(screen.getByText('No products match “br-002”')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show all products' }));
    expect(screen.getByText('Butter Bun')).toBeTruthy();
  });

  it('reports stock that cannot be read', async () => {
    catalogue({
      'GET /api/v1/inventory/availability': () => {
        throw new ApiError(500, 'INTERNAL', 'Stock is down.');
      },
    });
    expect(await screen.findByText('Stock is down.')).toBeTruthy();
  });
});

describe('Reception logs', () => {
  const keyset = (data: object[], nextCursor: string | null = null) => ({
    data,
    page: { limit: 50, nextCursor },
  });
  const logs = (route: unknown) =>
    open({
      type: 'RECEPTION',
      path: '/history',
      permissions: RECEPTIONIST,
      routes: { 'GET /api/v1/activity': route },
    });

  it('says what happened, who did it and how much, linking to the record', async () => {
    logs(
      keyset([
        activity(),
        activity({
          id: 'a2',
          type: 'REPAYMENT_TAKEN',
          title: 'Repayment from Ade Stores',
          target: { kind: 'customer', id: 'ade' },
        }),
        activity({
          id: 'a3',
          type: 'SHIFT_OPENED',
          title: 'Shift opened',
          target: { kind: 'shift', id: 'sh1' },
        }),
      ])
    );
    const row = await screen.findByRole('row', { name: /ORD-000001 taken/ });
    expect(row.textContent).toMatch(/Ade StoresAdeola₦3,600\.00/);
    const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href(/ORD-000001/)).toBe('/workspace/dep-1/records/o1');
    expect(href(/Repayment/)).toBe('/workspace/dep-1/customers/ade');
    expect(href(/Shift opened/)).toBe('/workspace/dep-1/shift');
  });

  it('searches on the server and explains no match', async () => {
    logs(({ url }: Call) => keyset(url.searchParams.get('q') ? [] : [activity()]));
    await screen.findByRole('row', { name: /ORD-000001/ });
    await userEvent.type(screen.getByLabelText('Order, customer or person'), 'zzz');
    expect(await screen.findByText('Nothing matches “zzz”')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show everything' }));
    expect(await screen.findByRole('row', { name: /ORD-000001/ })).toBeTruthy();
  });

  it('loads older entries and keeps the list if that fails', async () => {
    let fail = true;
    logs(({ url }: Call) => {
      if (!url.searchParams.get('cursor')) return keyset([activity()], 'next');
      if (fail) throw new ApiError(500, 'INTERNAL', 'Could not reach the logs.');
      return keyset([activity({ id: 'old', title: 'ORD-000000 taken' })]);
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Show older entries' }));
    expect(await screen.findByText('Could not reach the logs.')).toBeTruthy();
    expect(screen.getByRole('row', { name: /ORD-000001/ })).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Show older entries' }));
    expect(await screen.findByRole('row', { name: /ORD-000000/ })).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show older entries' })).toBeNull()
    );
  });
});
