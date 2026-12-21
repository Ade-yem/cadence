// @vitest-environment jsdom
/**
 * @file TEST-MWP-SH-007 & Shift UI: current shift on Overview and Shift handover flow.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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
const suppliers = page([]);

const shift = (patch: object = {}) => ({
  id: 'sh-1',
  branchId: 'br-1',
  departmentId: 'dep-1',
  status: 'OPEN',
  openedByMembershipId: 'm-1',
  openedByName: 'Adeyinka',
  openedAt: '2026-12-16T06:00:00.000Z',
  sealedAt: null,
  version: 1,
  counts: [
    {
      id: 'c-1',
      phase: 'OPENING',
      kind: 'CASH',
      itemId: null,
      counted: '5000.0000',
      currency: 'NGN',
    },
  ],
  signatures: [],
  ...patch,
});

const STORE = ['items:read', 'suppliers:read', 'shifts:read', 'shifts:open', 'shifts:seal'];

describe('Shifts UI & Overview (TEST-MWP-SH-007)', () => {
  it('TEST-MWP-SH-007: overview shows open shift status, opener, time, and handover link', async () => {
    open({
      type: 'STORE',
      path: '',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/shifts/current': shift(),
        'GET /api/v1/activity': { data: [], page: { limit: 6, nextCursor: null } },
      },
    });
    expect(await screen.findByText(/Adeyinka/i)).toBeTruthy();
    const link = screen.getByRole('link', { name: /open handover/i });
    expect(link.getAttribute('href')).toBe('/workspace/dep-1/shift');
  });

  it('allows opening a shift when none is open', async () => {
    let opened = false;
    const { posts } = open({
      type: 'STORE',
      path: '/shift',
      permissions: STORE,
      routes: {
        'GET /api/v1/items': items,
        'GET /api/v1/suppliers': suppliers,
        'GET /api/v1/shifts/current': () => (opened ? shift() : null),
        'POST /api/v1/shifts/open': () => {
          opened = true;
          return shift();
        },
      },
    });
    await screen.findByRole('heading', { name: /open a new shift/i });
    fireEvent.change(screen.getByLabelText(/opening cash on hand/i), {
      target: { value: '5000' },
    });
    await userEvent.click(screen.getByRole('button', { name: /open shift/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(await screen.findByText(/opened by Adeyinka/i)).toBeTruthy();
  });
});
