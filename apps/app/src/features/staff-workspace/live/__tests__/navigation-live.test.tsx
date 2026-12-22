// @vitest-environment jsdom
/**
 * @file TEST-MWP-NAV-001..002: the live sidebar links only working pages, and names cash plainly.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { open } from './harness';

afterEach(cleanup);

const MANAGER = [
  'items:read',
  'suppliers:read',
  'procurement:read',
  'procurement:create',
  'expenses:read',
  'expenses:create',
  'expenses:approve',
];

describe('manager workspace navigation', () => {
  it('TEST-MWP-NAV-001 lists only working pages and calls petty cash "Cash"', async () => {
    open({ type: 'STORE', path: '', permissions: MANAGER });
    const nav = await screen.findByRole('navigation', { name: 'Staff navigation' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels).toContain('Cash');
    expect(labels).toContain('Purchase orders');
    expect(labels).not.toContain('Petty cash');
    for (const removed of [
      'Department tasks',
      'Activity history',
      'My schedule',
      'Pending work & conflicts',
    ])
      expect(labels).not.toContain(removed);
  });

  it.each(['/tasks', '/schedule', '/sync'])(
    'TEST-MWP-NAV-002 %s shows page not found, not an unavailable placeholder',
    async (path) => {
      open({ type: 'STORE', path, permissions: MANAGER });
      expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
      expect(screen.queryByText(/currently unavailable/i)).toBeNull();
    }
  );

  it('TEST-MWP-NAV-003 member without procurement:read sees Access denied on /purchase-orders and sends no PO request', async () => {
    const { calls } = open({
      type: 'STORE',
      path: '/purchase-orders',
      permissions: ['items:read', 'expenses:read'],
    });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(calls.some((c) => c.url.pathname.includes('purchase-orders'))).toBe(false);
  });
});
