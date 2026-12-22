// @vitest-environment jsdom
/**
 * @file TEST-MWP-STK-001..003: Raw-material stock page against the live API.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@repo/ui/api/http';
import { open, page } from './harness';

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

const balances = page([
  {
    departmentId: 'dep-1',
    departmentName: 'Store',
    itemId: 'flour',
    itemName: 'Flour',
    itemType: 'RAW_MATERIAL',
    uom: 'KILOGRAM',
    quantity: '412.5000',
  },
]);

const movements = {
  data: [
    {
      id: 'mov-1',
      departmentId: 'dep-1',
      itemId: 'flour',
      uom: 'KILOGRAM',
      quantityDelta: '50.0000',
      movementType: 'PROCUREMENT_RECEIPT',
      sourceType: 'PROCUREMENT_RECEIPT',
      sourceId: 'rc1',
      createdByMembershipId: 'm-1',
      createdAt: '2026-12-15T10:00:00.000Z',
    },
  ],
  page: { limit: 50, nextCursor: null },
};

describe('TEST-MWP-STK-001..003', () => {
  it('TEST-MWP-STK-001: shows server quantities formatted without float artefacts', async () => {
    open({
      type: 'STORE',
      path: '/stock',
      permissions: ['items:read', 'inventory:raw:read', 'inventory:movements:read'],
      routes: {
        'GET /api/v1/items': page([]),
        'GET /api/v1/suppliers': page([]),
        'GET /api/v1/inventory/balances': balances,
        'GET /api/v1/inventory/movements': movements,
      },
    });
    await screen.findByText('Flour');
    expect(screen.getByText('412.5')).toBeTruthy();
    expect(screen.getByText('KILOGRAM')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: /Flour/i }));
    const drawer = await screen.findByRole('dialog', { name: /Flour/i });
    expect(within(drawer).getByText('+50')).toBeTruthy();
  });

  it('TEST-MWP-STK-002: without inventory:movements:read, history section is absent and no movements request is sent', async () => {
    const { calls } = open({
      type: 'STORE',
      path: '/stock',
      permissions: ['items:read', 'inventory:raw:read'],
      routes: {
        'GET /api/v1/items': page([]),
        'GET /api/v1/suppliers': page([]),
        'GET /api/v1/inventory/balances': balances,
      },
    });
    await screen.findByText('Flour');
    await userEvent.click(screen.getByRole('button', { name: /Flour/i }));
    const drawer = await screen.findByRole('dialog', { name: /Flour/i });
    expect(within(drawer).queryByText(/movement history/i)).toBeNull();
    expect(calls.some((c) => c.url.pathname.includes('/inventory/movements'))).toBe(false);
  });

  it('TEST-MWP-STK-003: API error shows Retry and no stale numbers', async () => {
    let fail = true;
    open({
      type: 'STORE',
      path: '/stock',
      permissions: ['items:read', 'inventory:raw:read'],
      routes: {
        'GET /api/v1/items': page([]),
        'GET /api/v1/suppliers': page([]),
        'GET /api/v1/inventory/balances': () => {
          if (fail) throw new ApiError(500, 'SERVER_ERROR', 'Service unavailable');
          return balances;
        },
      },
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('412.5')).toBeNull();

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Flour')).toBeTruthy();
  });
});
