// @vitest-environment jsdom
/**
 * @file Integration tests for the Reception overview and product catalogue.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { open, page, setOnline } from './harness';
import { RECEPTIONIST, order, product, shift } from './reception-fixtures';

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(cleanup);

const today = new Date().toISOString();
const availability = (rows: [string, string, string][]) => ({
  departments: [{ id: 'disp', name: 'Dispatch' }],
  items: rows.map(([itemId, name, quantity]) => ({
    departmentId: 'disp',
    itemId,
    name,
    uom: 'EACH',
    quantity,
  })),
});

describe('Reception overview', () => {
  const overview = (orders: object[] = [], current: object | null = shift()) =>
    open({
      type: 'RECEPTION',
      path: '',
      permissions: RECEPTIONIST,
      routes: {
        'GET /api/v1/orders': page(orders),
        'GET /api/v1/shifts/current': current,
      },
    });

  it('greets the person and shows the shift and the orders waiting for Dispatch', async () => {
    overview([order({ createdAt: today })]);
    expect(await screen.findByRole('heading', { level: 1, name: /Sam Staff/ })).toBeTruthy();
    expect(await screen.findByText(/ready to send to Dispatch/i)).toBeTruthy();
    expect(await screen.findByText(/Shift open/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /New order/i })).toBeTruthy();
  });

  it('says so when nothing is waiting and no shift is open', async () => {
    overview([], null);
    expect(await screen.findByText('Nothing is waiting')).toBeTruthy();
    expect(await screen.findByText('No open shift')).toBeTruthy();
  });

  it('lists recent orders and counts today’s', async () => {
    overview([order({ createdAt: today, number: 'ORD-0042' })]);
    const recent = await screen.findByRole('region', { name: 'Recent orders' });
    expect(await within(recent).findByText('ORD-0042')).toBeTruthy();
    const glance = screen.getByRole('region', { name: 'Today at a glance' });
    expect(within(glance).getByText('Orders today').parentElement?.textContent).toContain('1');
  });
});

describe('Reception product catalogue', () => {
  const catalogue = (rows: [string, string, string][]) =>
    open({
      type: 'RECEPTION',
      path: '/catalogue',
      permissions: RECEPTIONIST,
      routes: {
        'GET /api/v1/items': page([
          product(),
          product({ id: 'bun', name: 'Butter Bun', sku: 'BR-002', sellingPrice: '300.0000' }),
        ]),
        'GET /api/v1/inventory/availability': availability(rows),
      },
    });

  it('shows each product with the quantity Dispatch has available', async () => {
    catalogue([['loaf', 'Family Loaf', '24.0000']]);
    const table = await screen.findByRole('region', { name: 'Products available to sell' });
    const loaf = (await within(table).findByRole('row', { name: /Family Loaf/ })) as HTMLElement;
    expect(await within(loaf).findByText('24')).toBeTruthy();
    expect(within(table).getByRole('row', { name: /Butter Bun/ }).textContent).toContain(
      'Out of stock'
    );
  });

  it('filters to what is in stock', async () => {
    catalogue([['loaf', 'Family Loaf', '24.0000']]);
    const table = await screen.findByRole('region', { name: 'Products available to sell' });
    await within(table).findByText('24');
    const user = (await import('@testing-library/user-event')).default.setup();
    await user.click(within(table).getByRole('button', { name: 'In stock' }));
    expect(within(table).queryByText('Butter Bun')).toBeNull();
    expect(within(table).getByText('Family Loaf')).toBeTruthy();
  });
});
