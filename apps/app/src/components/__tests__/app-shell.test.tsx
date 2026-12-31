// @vitest-environment jsdom
/** @file The shared frame around every signed-in page (TEST-W2R-SHELL). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AppShell, type AppShellProps } from '@repo/ui/kit';

afterEach(cleanup);

const page = (to: string, label: string, more = {}) => ({ to, label, icon: null, ...more });
function open(path: string, props: Partial<AppShellProps> = {}) {
  const onSignOut = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell
        groups={[
          { title: '', links: [page('/w', 'Overview', { end: true })] },
          {
            title: 'Work',
            links: [
              page('/w/orders', 'Orders', { also: ['/w/new-order'], count: 3 }),
              page('/w/departments', 'Departments'),
              page('/w/departments/config', 'Department config'),
              page('/w/shift', 'Shift'),
              page('/w/stock', 'Stock on hand', { short: 'Stock' }),
            ],
          },
        ]}
        organisation={{ name: 'Test Bakery', place: 'Main branch' }}
        person={{ name: 'Sam Doe', role: 'Reception' }}
        accountLinks={[page('/w/profile', 'Your profile')]}
        onSignOut={onSignOut}
        {...props}
      >
        <Routes>
          <Route path="*" element={<h1>Page</h1>} />
        </Routes>
      </AppShell>
    </MemoryRouter>
  );
  return { onSignOut, sidebar: within(screen.getByRole('navigation', { name: 'Main' })) };
}
const currentIn = (sidebar: Pick<typeof screen, 'getAllByRole'>) =>
  sidebar
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.getAttribute('href'));

describe('AppShell', () => {
  it.each([
    ['/w', ['/w']],
    ['/w/', ['/w']],
    ['/w/orders/12', ['/w/orders']],
    ['/w/new-order', ['/w/orders']],
    ['/w/departments/config', ['/w/departments/config']],
    ['/w/profile', []],
  ])('marks one page as current at %s', (path, expected) => {
    expect(currentIn(open(path).sidebar)).toEqual(expected);
  });

  it('says how many things are waiting', () => {
    open('/w').sidebar.getByRole('link', { name: /orders\s*3 waiting/i });
  });

  it('shows only the shortcuts the person has, in the order given', () => {
    open('/w', { shortcuts: ['/w/stock', '/w/money', '/w/orders'] });
    const links = within(screen.getByRole('navigation', { name: 'Shortcuts' })).getAllByRole(
      'link'
    );
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/w/stock', '/w/orders']);
    expect(links[0]!.textContent).toBe('Stock');
  });

  it('opens every page from the phone menu and closes it after a choice', async () => {
    const { sidebar } = open('/w');
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = within(screen.getByRole('dialog', { name: 'Menu' }));
    await userEvent.click(menu.getByRole('link', { name: 'Shift' }));
    expect(currentIn(sidebar)).toEqual(['/w/shift']);
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('opens the account menu, and Escape closes it and returns to the name', async () => {
    open('/w');
    const name = screen.getByRole('button', { name: /sam doe/i });
    await userEvent.click(name);
    expect(screen.getByRole('link', { name: 'Your profile' })).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('link', { name: 'Your profile' })).toBeNull();
    expect(document.activeElement).toBe(name);
  });

  it('logs out in one step', async () => {
    const { onSignOut } = open('/w');
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
