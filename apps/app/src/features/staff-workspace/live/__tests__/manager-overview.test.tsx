// @vitest-environment jsdom
/** @file The manager's overview, its navigation and old addresses. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page, savedToast, setOnline, type Call } from './harness';
import {
  MANAGER,
  balance,
  duty,
  expense,
  handover,
  incident,
  managerRoutes,
  onShift,
  purchasing,
} from './manager-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const view = (routes: Record<string, unknown> = {}, permissions = MANAGER, path = '') =>
  open({ type: 'STORE', path, permissions, routes: managerRoutes(routes) });
const work = async () => within(await screen.findByRole('region', { name: 'Waiting for you' }));
/** Approvals only; the same list also answers for cash handed over. */
const approvals = (rows: object[]) => (call: Call) =>
  page(call.url.searchParams.get('status') === 'PENDING_APPROVAL' ? rows : []);
const many = (count: number, row: (n: number) => object) =>
  Array.from({ length: count }, (_, n) => row(n));
const without = (...taken: string[]) => MANAGER.filter((p) => !taken.includes(p));

describe('waiting for you', () => {
  it('says when nothing is', async () => {
    view();
    expect(await (await work()).findByText('Nothing is waiting')).toBeTruthy();
  });

  it('lists approvals, differences and low materials, each with its action', async () => {
    view({
      'GET /api/v1/expenses': approvals([expense()]),
      'GET /api/v1/incidents': page([incident()]),
      'GET /api/v1/inventory/balances': page([
        balance(),
        balance({ itemId: 'sugar', itemName: 'Sugar', quantity: '0.0000' }),
      ]),
    });
    const list = await work();
    expect(
      await list.findByRole('button', { name: 'Review: Approve ₦4,500.00: Diesel for the van' })
    ).toBeTruthy();
    expect(list.getByRole('button', { name: 'Review: Family Loaf 2 short' })).toBeTruthy();
    expect(list.getByText('Flour is low: 40 kg left')).toBeTruthy();
    expect(list.getByText('Sugar has run out')).toBeTruthy();
    expect(list.getByRole('link', { name: 'Order Flour' }).getAttribute('href')).toBe(
      '/workspace/dep-1/purchase-orders/new?item=flour'
    );
  });

  it('approves from here, and the line goes', async () => {
    let decided = false;
    const { posts } = view({
      'GET /api/v1/expenses': (call: Call) => approvals(decided ? [] : [expense()])(call),
      'POST /api/v1/expenses/e1/approve': () => {
        decided = true;
        return expense({ status: 'APPROVED' });
      },
    });
    await userEvent.click(await (await work()).findByRole('button', { name: /^Review: Approve/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Approve ₦4,500.00' }));
    await savedToast();
    expect(posts()[0]!.options.body).toEqual({ expectedVersion: 4 });
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
  });

  it('leaves out the manager’s own spending, which someone else decides', async () => {
    view({
      'GET /api/v1/expenses': approvals([
        expense({ id: 'own', createdByMembershipId: 'm1', reason: 'My own' }),
      ]),
    });
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
    expect(screen.queryByText(/My own/)).toBeNull();
  });

  it('shows four of each kind and links to the rest', async () => {
    view({
      'GET /api/v1/expenses': approvals(many(6, (n) => expense({ id: `e${n}` }))),
      'GET /api/v1/incidents': {
        ...page(many(4, (n) => incident({ id: `in${n}` }))),
        page: { page: 1, pageSize: 4, totalRecords: 5, totalPages: 2 },
      },
    });
    const list = await work();
    expect(await list.findByText('2 more to approve')).toBeTruthy();
    expect(list.getAllByRole('button', { name: /^Review: Approve/ })).toHaveLength(4);
    expect(list.getByText('1 more incident today')).toBeTruthy();
    expect(
      list.getAllByRole('link', { name: 'See all' }).map((link) => link.getAttribute('href'))
    ).toEqual(['/workspace/dep-1/finances?type=OUT', '/workspace/dep-1/incidents']);
  });

  it('reports a failed list instead of an all-clear, and tries again', async () => {
    let fail = true;
    view({
      'GET /api/v1/incidents': () => {
        if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Incidents could not load');
        return page([]);
      },
    });
    const list = await work();
    expect(await list.findByText('Incidents could not load')).toBeTruthy();
    expect(list.queryByText('Nothing is waiting')).toBeNull();
    fail = false;
    await userEvent.click(list.getByRole('button', { name: 'Try again' }));
    expect(await list.findByText('Nothing is waiting')).toBeTruthy();
  });
});

it('shows who is on duty, today’s money, goods to come and the last handovers', async () => {
  view({
    'GET /api/v1/shifts/on-duty': [
      duty({ departmentId: 'rec', departmentName: 'Reception', shift: onShift('Adeola') }),
    ],
    'GET /api/v1/procurement/purchase-orders/summary': purchasing([{}]),
    'GET /api/v1/shifts/handovers': page([handover()]),
  });
  const on = within(await screen.findByRole('region', { name: 'On duty now' }));
  expect(await on.findByText('Adeola')).toBeTruthy();
  const money = within(screen.getByRole('region', { name: 'Money today' }));
  expect((await money.findByText('In')).nextSibling!.textContent).toBe('₦216,000.00');
  expect(money.getByText('Net').nextSibling!.textContent).toBe('₦211,500.00');
  expect(await screen.findByText('Lagos Mills')).toBeTruthy();
  expect(await screen.findByText('Cash ₦500.00 short')).toBeTruthy();
});

it('neither asks for nor shows what the person may not see', async () => {
  const { calls } = view({}, ['items:read', 'incidents:read']);
  await screen.findByText('Nothing is waiting');
  expect(screen.queryByRole('region', { name: 'Money today' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'On duty now' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Record delivery' })).toBeNull();
  expect(
    calls.some((c) => /finances|expenses|procurement|inventory|shifts/.test(c.url.pathname))
  ).toBe(false);
});

describe('navigation', () => {
  it('lists every working page and nothing else', async () => {
    view();
    const nav = await screen.findByRole('navigation', { name: 'Staff navigation' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    for (const label of [
      'Purchasing',
      'Stock',
      'Batches',
      'Finances',
      'Incidents',
      'Shifts',
      'Catalogue',
      'Suppliers',
      'Customers',
      'Logs',
    ])
      expect(labels).toContain(label);
    for (const gone of [
      'Petty cash',
      'Department tasks',
      'My schedule',
      'Pending work & conflicts',
    ])
      expect(labels).not.toContain(gone);
  });

  it.each(['/tasks', '/schedule', '/sync'])('%s is not found', async (path) => {
    view({}, MANAGER, path);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it.each([
    ['/records', 'Purchasing'],
    ['/expenses', 'Finances'],
  ])('%s moves to %s', async (path, heading) => {
    view({}, MANAGER, path);
    expect(await screen.findByRole('heading', { name: heading })).toBeTruthy();
  });

  it('refuses Purchasing without procurement:read and sends no request', async () => {
    const { calls } = view({}, without('procurement:read'), '/purchase-orders');
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(calls.some((c) => c.path.includes('purchase-orders'))).toBe(false);
  });

  it('shows the profile without permission names', async () => {
    view({}, MANAGER, '/profile');
    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeTruthy();
    expect(screen.getByText('s@b.test')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change workspace' })).toBeTruthy();
    await waitFor(() => expect(document.body.textContent).not.toMatch(/procurement:read/));
  });
});
