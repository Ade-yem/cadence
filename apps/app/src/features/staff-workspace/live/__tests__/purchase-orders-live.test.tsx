// @vitest-environment jsdom
/**
 * @file TEST-MWP-DEL-003, TEST-MWP-PO-010 & MWP-05.9: Purchase orders UI, PO pre-fill, and overdue POs in Overview.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { open, page } from './harness';

beforeEach(() => {
  localStorage.clear();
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
]);
const suppliers = page([{ id: 'sup', tenantId: 'ten-1', name: 'Mill Supplies', status: 'ACTIVE' }]);

const po = (patch: object = {}) => ({
  id: 'po-1',
  number: 'PO-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  supplierId: 'sup',
  status: 'OPEN',
  expectedOn: '2026-12-01',
  notes: null,
  currency: 'NGN',
  cancelReason: null,
  cancelledAt: null,
  cancelledByMembershipId: null,
  version: 1,
  createdByMembershipId: 'm-1',
  createdAt: '2026-12-01T08:00:00.000Z',
  lines: [
    {
      id: 'pol-1',
      itemId: 'flour',
      orderedQuantity: '50.0000',
      receivedQuantity: '10.0000',
      expectedUnitCost: '850.0000',
    },
  ],
  ...patch,
});

const STORE = [
  'items:read',
  'suppliers:read',
  'procurement:read',
  'procurement:create',
  'procurement:po:cancel',
];

describe('Purchase orders client (MWP-05.9, DEL-003, PO-010)', () => {
  it('MWP-05.9: lists POs, opens detail panel with lines and Receive delivery link', async () => {
    open({
      type: 'STORE',
      path: '/purchase-orders',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/procurement/purchase-orders': page([po()]),
        'GET /api/v1/procurement/purchase-orders/po-1': po({ receipts: [] }),
      },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: /PO-000001/i }, { timeout: 3000 })
    );
    const drawer = await screen.findByRole('dialog', { name: 'PO-000001' });
    expect(within(drawer).getByText('Flour')).toBeTruthy();
    expect(within(drawer).getByRole('link', { name: /receive delivery/i })).toBeTruthy();
  });

  it('TEST-MWP-DEL-003: opening /receipts/new?po=po-1 pre-fills supplier and remaining line quantities', async () => {
    const { posts } = open({
      type: 'STORE',
      path: '/receipts/new?po=po-1',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/procurement/purchase-orders/po-1': po(),
        'POST /api/v1/procurement/receipts': {
          id: 'rc1',
          number: 'RCV-000009',
          branchId: 'br-1',
          departmentId: 'dep-1',
          supplierId: 'sup',
          supplierReference: 'INV-9',
          receivedOn: '2026-12-16',
          status: 'POSTED',
          totalAmount: '34000.0000',
          currency: 'NGN',
          notes: null,
          reversesReceiptId: null,
          reversalReason: null,
          purchaseOrderId: 'po-1',
          shiftId: null,
          createdByMembershipId: 'm-1',
          createdAt: '2026-12-16T10:00:00.000Z',
          lines: [],
        },
      },
    });
    await screen.findByText(/Receiving against/i);
    expect((screen.getByLabelText('Supplier') as HTMLSelectElement).value).toBe('sup');
    expect((screen.getByLabelText(/quantity 1/i) as HTMLInputElement).value).toBe('40');
    fireEvent.change(screen.getByLabelText(/supplier reference/i), { target: { value: 'INV-9' } });
    await userEvent.click(screen.getByRole('button', { name: /record delivery/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]!.options.body).toMatchObject({ purchaseOrderId: 'po-1' });
  });

  it('TEST-MWP-PO-010: overdue open PO appears in Needs your attention on Overview', async () => {
    open({
      type: 'STORE',
      path: '',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/procurement/receipts': page([]),
        'GET /api/v1/procurement/purchase-orders': page([po({ expectedOn: '2026-12-01' })]),
      },
    });
    expect(await screen.findByText(/1 purchase order is overdue/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /review pos/i })).toBeTruthy();
  });
});
