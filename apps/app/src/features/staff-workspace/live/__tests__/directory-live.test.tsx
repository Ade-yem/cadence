// @vitest-environment jsdom
/**
 * @file MWP-08: Redesigned Material catalogue, Suppliers, Profile, and Incidents pages.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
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
    sku: 'FLR-01',
    uom: 'KILOGRAM',
    status: 'ACTIVE',
    currency: 'NGN',
    sellingPrice: null,
  },
]);

const suppliers = page([
  {
    id: 'sup-1',
    tenantId: 'ten-1',
    name: 'Mill Supplies',
    status: 'ACTIVE',
    contactName: 'Kemi',
    contactPhone: '+2348000000000',
    contactEmail: 'kemi@millsupplies.ng',
  },
]);

describe('MWP-08 Directory, Profile, and Incidents', () => {
  it('MWP-08.1: catalogue shows SKU, unit, and on-hand stock with inventory:raw:read', async () => {
    open({
      type: 'STORE',
      path: '/catalogue',
      permissions: ['items:read', 'inventory:raw:read'],
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/inventory/balances': page([
          {
            departmentId: 'dep-1',
            departmentName: 'Store',
            itemId: 'flour',
            itemName: 'Flour',
            itemType: 'RAW_MATERIAL',
            uom: 'KILOGRAM',
            quantity: '250.5000',
          },
        ]),
      },
    });
    await screen.findByText('FLR-01');
    expect(await screen.findByText('250.5')).toBeTruthy();
  });

  it('MWP-08.2: suppliers detail panel shows contacts and last 5 receipts', async () => {
    open({
      type: 'STORE',
      path: '/suppliers',
      permissions: ['items:read', 'suppliers:read', 'procurement:read'],
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/procurement/receipts': page([
          {
            id: 'rc-1',
            number: 'RCV-000010',
            branchId: 'br-1',
            departmentId: 'dep-1',
            supplierId: 'sup-1',
            supplierReference: 'INV-10',
            receivedOn: '2026-12-15',
            status: 'POSTED',
            totalAmount: '12000.0000',
            currency: 'NGN',
            notes: null,
            reversesReceiptId: null,
            reversalReason: null,
            shiftId: null,
            createdByMembershipId: 'm-1',
            createdAt: '2026-12-15T09:00:00.000Z',
            lines: [],
          },
        ]),
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Mill Supplies' }));
    const drawer = await screen.findByRole('dialog', { name: 'Mill Supplies' });
    expect(within(drawer).getByText('Kemi')).toBeTruthy();
    expect(await within(drawer).findByText('RCV-000010')).toBeTruthy();
  });

  it('MWP-08.3: profile shows identity and Change workspace without permission keys', async () => {
    open({
      type: 'STORE',
      path: '/profile',
      permissions: ['items:read', 'procurement:create'],
      routes: { 'GET /api/v1/items': items, 'GET /api/v1/suppliers': suppliers },
    });
    await screen.findByRole('heading', { name: 'My profile' });
    expect(screen.getByRole('button', { name: /change workspace/i })).toBeTruthy();
    expect(screen.queryByText('procurement:create')).toBeNull();
  });

  it('MWP-08.4: incidents page lists open incidents and opens detail panel', async () => {
    open({
      type: 'STORE',
      path: '/incidents',
      permissions: ['items:read', 'incidents:read'],
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/incidents': page([
          {
            id: 'inc-1',
            type: 'TRANSFER_DISCREPANCY',
            severity: 'HIGH',
            branchId: 'br-1',
            departmentId: 'dep-1',
            subjectType: 'TRANSFER',
            subjectId: 'tr-1',
            summary: { expected: '10', received: '8' },
            status: 'OPEN',
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ]),
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /Transfer discrepancy/i }));
    const drawer = await screen.findByRole('dialog', { name: /Transfer discrepancy/i });
    expect(within(drawer).getByText(/expected: 10/i)).toBeTruthy();
  });
});

describe('Material catalogue stock filter', () => {
  it('filters materials by what is on hand', async () => {
    open({
      type: 'STORE',
      path: '/catalogue',
      permissions: ['items:read', 'inventory:raw:read'],
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/inventory/balances': page([]),
      },
    });
    await screen.findByText('FLR-01');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'In stock' }));
    expect(screen.queryByText('FLR-01')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Out of stock' }));
    expect(screen.getByText('FLR-01')).toBeTruthy();
  });
});
