// @vitest-environment jsdom
/**
 * @file TEST-MWP-DEL-001..002, 004..005: Redesigned Record delivery and Receiving ledger.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { open, page, setOnline } from './harness';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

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
  {
    id: 'egg',
    tenantId: 'ten-1',
    itemType: 'RAW_MATERIAL',
    name: 'Eggs',
    sku: 'E',
    uom: 'EACH',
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
  receivedOn: '2026-12-10',
  status: 'POSTED',
  totalAmount: '42525.0000',
  currency: 'NGN',
  notes: null,
  reversesReceiptId: null,
  reversalReason: null,
  shiftId: null,
  createdByMembershipId: 'm',
  createdAt: '2026-12-10T10:00:00.000Z',
  lines: [
    {
      id: 'l1',
      itemId: 'flour',
      quantity: '50.0000',
      unitCost: '850.5000',
      lineTotal: '42525.0000',
    },
  ],
  ...patch,
});

const STORE = [
  'items:read',
  'suppliers:read',
  'procurement:read',
  'procurement:create',
  'ledger:reverse',
];

const base = { 'GET /api/v1/items': items, 'GET /api/v1/suppliers': suppliers };

describe('TEST-MWP-DEL-001..002, 004..005', () => {
  it('TEST-MWP-DEL-001: entering 2 lines updates line and receipt totals exactly as user types', async () => {
    open({ type: 'STORE', path: '/receipts/new', permissions: STORE, routes: base });
    await screen.findByRole('heading', { name: /record a delivery/i });

    fireEvent.change(screen.getByLabelText('Material 1'), { target: { value: 'flour' } });
    fireEvent.change(screen.getByLabelText(/quantity 1/i), { target: { value: '1.5' } });
    fireEvent.change(screen.getByLabelText(/unit cost 1/i), { target: { value: '100.20' } });

    await userEvent.click(screen.getByRole('button', { name: /add line/i }));
    fireEvent.change(screen.getByLabelText('Material 2'), { target: { value: 'egg' } });
    fireEvent.change(screen.getByLabelText(/quantity 2/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/unit cost 2/i), { target: { value: '50' } });

    const summary = screen.getByRole('complementary', { name: /delivery summary/i });
    expect(summary.textContent).toContain('NGN 150.30');
    expect(summary.textContent).toContain('NGN 500.00');
    expect(summary.textContent).toContain('NGN 650.30');
  });

  it('TEST-MWP-DEL-002: quantity 1.5 for an EACH item shows inline error and sends no request', async () => {
    const { posts } = open({
      type: 'STORE',
      path: '/receipts/new',
      permissions: STORE,
      routes: { ...base, 'POST /api/v1/procurement/receipts': receipt() },
    });
    await screen.findByRole('heading', { name: /record a delivery/i });

    fireEvent.change(screen.getByLabelText('Supplier'), { target: { value: 'sup' } });
    fireEvent.change(screen.getByLabelText(/supplier reference/i), { target: { value: 'INV-2' } });
    fireEvent.change(screen.getByLabelText('Material 1'), { target: { value: 'egg' } });
    fireEvent.change(screen.getByLabelText(/quantity 1/i), { target: { value: '1.5' } });
    fireEvent.change(screen.getByLabelText(/unit cost 1/i), { target: { value: '100' } });
    await userEvent.click(screen.getByRole('button', { name: /record delivery/i }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/whole number of Eggs/i);
    expect(posts()).toHaveLength(0);
  });

  it('TEST-MWP-DEL-004: ledger row opens DetailPanel and Escape closes it returning focus to the row', async () => {
    open({
      type: 'STORE',
      path: '/records',
      permissions: STORE,
      routes: { ...base, 'GET /api/v1/procurement/receipts': page([receipt()]) },
    });
    const row = await screen.findByRole('button', { name: /^RCV-000007 ·/i });
    row.focus();
    await userEvent.click(row);

    expect(await screen.findByRole('dialog', { name: /RCV-000007/i })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog', { name: /RCV-000007/i })).toBeNull());
    expect(document.activeElement).toBe(row);
  });

  it('TEST-MWP-DEL-005: reversing a receipt requires a reason and shows Reversed with link to reversal', async () => {
    let reversed = false;
    const { posts } = open({
      type: 'STORE',
      path: '/records',
      permissions: STORE,
      routes: {
        ...base,
        'GET /api/v1/procurement/receipts': () =>
          reversed
            ? page([
                receipt({ status: 'REVERSED' }),
                receipt({
                  id: 'rc2',
                  number: 'RCV-000008',
                  status: 'POSTED',
                  reversesReceiptId: 'rc1',
                  reversalReason: 'Damaged bags',
                }),
              ])
            : page([receipt()]),
        'POST /api/v1/procurement/receipts/rc1/reverse': () => {
          reversed = true;
          return receipt({
            id: 'rc2',
            number: 'RCV-000008',
            status: 'POSTED',
            reversesReceiptId: 'rc1',
            reversalReason: 'Damaged bags',
          });
        },
      },
    });

    await userEvent.click(await screen.findByRole('button', { name: /^RCV-000007 ·/i }));
    const drawer = await screen.findByRole('dialog', { name: /RCV-000007/i });
    await userEvent.click(within(drawer).getByRole('button', { name: /reverse/i }));

    const reverseDialog = await screen.findByRole('dialog', { name: /reverse RCV-000007/i });
    await userEvent.click(within(reverseDialog).getByRole('button', { name: /confirm reversal/i }));
    expect(await within(reverseDialog).findByRole('alert')).toBeTruthy();
    expect(posts()).toHaveLength(0);

    fireEvent.change(within(reverseDialog).getByLabelText(/reason/i), {
      target: { value: 'Damaged bags' },
    });
    await userEvent.click(within(reverseDialog).getByRole('button', { name: /confirm reversal/i }));

    await waitFor(() => expect(posts()).toHaveLength(1));
    expect((await screen.findAllByText(/Reversed/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: /RCV-000008/i }).length).toBeGreaterThanOrEqual(1);
  });
});
