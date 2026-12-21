// @vitest-environment jsdom
/**
 * @file Workspace overview: figures come only from permitted records, exceptions lead.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { totalsByCurrency } from '../../../api/decimal';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 15, 15, 30));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const items = page([
  {
    id: 'flour',
    tenantId: 'ten-1',
    itemType: 'RAW_MATERIAL',
    name: 'Flour',
    sku: 'F',
    uom: 'KILOGRAM',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: null,
  },
]);
const suppliers = page([{ id: 'sup', tenantId: 'ten-1', name: 'Mill Supplies', status: 'ACTIVE' }]);
const receipt = (patch: object = {}) => ({
  id: 'rc1',
  number: 'RCV-000007',
  branchId: 'br-1',
  departmentId: 'dep-1',
  supplierId: 'sup',
  supplierReference: 'INV-1',
  receivedOn: '2026-12-15',
  status: 'POSTED',
  totalAmount: '42525.0000',
  currency: 'NGN',
  notes: null,
  reversesReceiptId: null,
  reversalReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-15T10:00:00.000Z',
  lines: [],
  ...patch,
});
const expense = (patch: object = {}) => ({
  id: 'ex1',
  number: 'EXP-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  category: 'FUEL',
  amount: '4500.0000',
  currency: 'NGN',
  reason: 'Diesel',
  payee: null,
  reference: null,
  status: 'PENDING_APPROVAL',
  decidedByMembershipId: null,
  decidedAt: null,
  decisionNote: null,
  reversesExpenseId: null,
  shiftId: null,
  version: 1,
  createdByMembershipId: 'someone',
  createdAt: '2026-12-15T11:00:00.000Z',
  ...patch,
});
const MANAGER = [
  'items:read',
  'suppliers:read',
  'procurement:read',
  'procurement:create',
  'expenses:read',
  'expenses:create',
  'expenses:approve',
];

describe('workspace overview', () => {
  it('summarises today from posted records and leads with approvals', async () => {
    open({
      type: 'STORE',
      path: '',
      permissions: MANAGER,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/procurement/receipts': page([
          receipt(),
          receipt({ id: 'rc2', number: 'RCV-000008', receivedOn: '2026-12-12' }),
          receipt({
            id: 'rc3',
            number: 'RCV-000009',
            status: 'REVERSED',
            receivedOn: '2026-12-14',
          }),
        ]),
        'GET /api/v1/expenses': page([expense()]),
        'GET /api/v1/activity': {
          data: [
            {
              id: 'ex1',
              type: 'CASH_RECORDED',
              occurredAt: '2026-12-15T11:00:00.000Z',
              title: 'Cash EXP-000001',
              actorName: 'Sam Staff',
              amount: '4500.0000',
              currency: 'NGN',
              status: 'PENDING_APPROVAL',
              target: { kind: 'expense', id: 'ex1' },
            },
            {
              id: 'rc1',
              type: 'RECEIPT_POSTED',
              occurredAt: '2026-12-15T10:00:00.000Z',
              title: 'Delivery RCV-000007',
              actorName: 'Sam Staff',
              amount: '42525.0000',
              currency: 'NGN',
              status: 'POSTED',
              target: { kind: 'receipt', id: 'rc1' },
            },
          ],
          page: { limit: 6, nextCursor: null },
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Good afternoon, Sam Staff.' })).toBeTruthy();
    const kpis = screen.getByRole('region', { name: 'Today at a glance' });
    await within(kpis).findByText('NGN 85,050.00');
    expect(within(kpis).getByText('Deliveries today').parentElement?.textContent).toContain('1');
    expect(within(kpis).getByText('2 posted receipts')).toBeTruthy();

    const attention = screen.getByRole('region', { name: 'Needs your attention' });
    expect(within(attention).getByText('1 cash request needs your decision')).toBeTruthy();
    expect(within(attention).getByText('1 receipt was reversed this week')).toBeTruthy();
    expect(
      within(attention)
        .getByRole('link', { name: /review/i })
        .getAttribute('href')
    ).toBe('/workspace/dep-1/expenses');

    const activity = screen.getByRole('region', { name: 'Recent activity' });
    const rows = within(activity).getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('Cash EXP-000001');
    expect(rows[1]?.textContent).toContain('Delivery RCV-000007');
    const hero = screen.getByRole('heading', { name: /good afternoon/i }).closest('header')!;
    expect(
      within(hero)
        .getByRole('link', { name: /record delivery/i })
        .getAttribute('href')
    ).toBe('/workspace/dep-1/receipts/new');
  });

  it('does not request or show receiving data without procurement access', async () => {
    const { calls } = open({
      type: 'STORE',
      path: '',
      permissions: ['items:read', 'expenses:read'],
      routes: { 'GET /api/v1/items': items, 'GET /api/v1/expenses': page([expense()]) },
    });
    const attention = await screen.findByRole('region', { name: 'Needs your attention' });
    expect(await within(attention).findByText('1 cash request is awaiting approval')).toBeTruthy();
    expect(screen.queryByText('Deliveries today')).toBeNull();
    expect(screen.queryByRole('link', { name: /full ledger/i })).toBeNull();
    expect(calls.some((c) => c.url.pathname === '/api/v1/procurement/receipts')).toBe(false);
  });

  it('flags setup gaps and shows an all-clear when nothing is outstanding', async () => {
    open({ type: 'STORE', path: '', permissions: ['items:read', 'suppliers:read'] });
    const attention = await screen.findByRole('region', { name: 'Needs your attention' });
    expect(within(attention).getByText('Your material catalogue is empty')).toBeTruthy();
    expect(within(attention).getByText('No active suppliers yet')).toBeTruthy();
    cleanup();
    open({
      type: 'STORE',
      path: '',
      permissions: ['items:read', 'suppliers:read'],
      routes: { 'GET /api/v1/items': items, 'GET /api/v1/suppliers': suppliers },
    });
    expect(await screen.findByText('Nothing needs you right now')).toBeTruthy();
  });

  it('reports a failed list as needing attention and retries it', async () => {
    let fail = true;
    open({
      type: 'STORE',
      path: '',
      permissions: ['items:read', 'expenses:read'],
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/expenses': () => {
          if (fail) throw new Error('Service unavailable');
          return page([]);
        },
      },
    });
    expect(await screen.findByText('Cash could not load')).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Nothing needs you right now')).toBeTruthy();
  });
});

describe('totalsByCurrency', () => {
  it('adds decimals exactly and keeps currencies apart', () => {
    expect(
      totalsByCurrency([
        { amount: '0.1000', currency: 'NGN' },
        { amount: '0.2000', currency: 'NGN' },
        { amount: '5', currency: 'USD' },
      ])
    ).toEqual(['NGN 0.30', 'USD 5.00']);
  });
});
