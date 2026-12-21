// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-002/003/004: pages drive lists from the server and invite by email.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixtures from '../../../test-fixtures/api-responses.json';
import { mockApi, renderAdmin, pageOf, TENANT_ID } from './harness';
import { BranchManagementPage } from '../branches/BranchManagementPage';
import { DepartmentBuilderPage } from '../departments/DepartmentBuilderPage';
import { StaffManagementPage } from '../staff/StaffManagementPage';
import { RolesPermissionsPage } from '../roles/RolesPermissionsPage';
import { ReportsHistoryPage } from '../reports/ReportsHistoryPage';
import { ApiError } from '@repo/ui/api/http';

afterEach(cleanup);

const branch = (n: number) => ({
  ...fixtures.branches.data[0]!,
  id: `br-${n}`,
  name: `Branch ${n}`,
  code: `B${n}`,
});
const page25 = (call: { url: URL }) => {
  const p = Number(call.url.searchParams.get('page') ?? 1);
  const size = Number(call.url.searchParams.get('pageSize') ?? 25);
  const all = Array.from({ length: 25 }, (_, i) => branch(i + 1));
  return pageOf(all.slice((p - 1) * size, p * size), p, size, 25);
};
const listCalls = (calls: { path: string; url: URL }[], path: string) =>
  calls.filter((c) => c.url.pathname === path && c.url.searchParams.get('pageSize') === '10');

describe('TEST-OPW-CA-003 branch list is server driven', () => {
  it('renders the server page and totals, then requests the next page', async () => {
    const { api, calls } = mockApi({ 'GET /api/v1/branches': page25 });
    renderAdmin(<BranchManagementPage />, { api });
    expect(await screen.findByText('Branch 1')).toBeTruthy();
    expect(screen.queryByText('Branch 11')).toBeNull();
    expect(screen.getByLabelText('Pagination Navigation').textContent).toContain('of 25 records');

    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    expect(await screen.findByText('Branch 11')).toBeTruthy();
    expect(listCalls(calls, '/api/v1/branches').at(-1)!.url.searchParams.get('page')).toBe('2');
  });

  it('sends search and status to the server and returns to page 1', async () => {
    const { api, calls } = mockApi({ 'GET /api/v1/branches': page25 });
    renderAdmin(<BranchManagementPage />, { api });
    await screen.findByText('Branch 1');
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    await screen.findByText('Branch 11');

    await userEvent.type(screen.getByLabelText('Search records'), 'ikeja');
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'inactive' } });
    await waitFor(() => {
      const last = listCalls(calls, '/api/v1/branches').at(-1)!.url.searchParams;
      expect(last.get('search')).toBe('ikeja');
      expect(last.get('status')).toBe('INACTIVE');
      expect(last.get('page')).toBe('1');
    });
  });

  it('debounces typing into a single search request', async () => {
    const { api, calls } = mockApi({ 'GET /api/v1/branches': page25 });
    renderAdmin(<BranchManagementPage />, { api });
    await screen.findByText('Branch 1');
    const before = listCalls(calls, '/api/v1/branches').length;
    await userEvent.type(screen.getByLabelText('Search records'), 'lagos');
    await waitFor(() => expect(listCalls(calls, '/api/v1/branches').length).toBe(before + 1));
  });

  it('shows a filtered-empty state that clears back to everything', async () => {
    const { api } = mockApi({
      'GET /api/v1/branches': (c: { url: URL }) =>
        c.url.searchParams.get('search') ? pageOf([], 1, 10, 0) : page25(c),
    });
    renderAdmin(<BranchManagementPage />, { api });
    await screen.findByText('Branch 1');
    await userEvent.type(screen.getByLabelText('Search records'), 'zzz');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear Filters' }));
    expect(await screen.findByText('Branch 1')).toBeTruthy();
  });

  it('ignores a slow earlier response that arrives after a newer one', async () => {
    let release!: (v: unknown) => void;
    const { api } = mockApi({
      'GET /api/v1/branches': (c: { url: URL }) => {
        const term = c.url.searchParams.get('search');
        if (term === 'old') return new Promise((resolve) => (release = resolve));
        if (term === 'older-new') return pageOf([branch(99)], 1, 10, 1);
        return page25(c);
      },
    });
    renderAdmin(<BranchManagementPage />, { api });
    await screen.findByText('Branch 1');
    fireEvent.change(screen.getByLabelText('Search records'), { target: { value: 'old' } });
    await waitFor(() => expect(release).toBeTypeOf('function'));
    fireEvent.change(screen.getByLabelText('Search records'), { target: { value: 'older-new' } });
    await screen.findByText('Branch 99');
    release(pageOf([branch(1)], 1, 10, 1));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText('Branch 99')).toBeTruthy();
  });

  it('shows an error with retry and recovers', async () => {
    let fail = true;
    const { api } = mockApi({
      'GET /api/v1/branches': (c: { url: URL }) => {
        if (fail && c.url.searchParams.get('pageSize') === '10')
          throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
        return page25(c);
      },
    });
    renderAdmin(<BranchManagementPage />, { api });
    await screen.findByText('Service down');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }));
    expect(await screen.findByText('Branch 1')).toBeTruthy();
  });

  it('shows the restricted state on 403', async () => {
    const { api } = mockApi({
      'GET /api/v1/branches': () => {
        throw new ApiError(403, 'SCOPE_FORBIDDEN', 'You do not have access to this workspace.');
      },
    });
    renderAdmin(<BranchManagementPage />, { api });
    expect(await screen.findByText('Branch Access Restricted')).toBeTruthy();
  });
});

describe('TEST-OPW-CA-003 other list pages', () => {
  it('department page requests its own server page', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<DepartmentBuilderPage />, { api });
    await screen.findByText('Store');
    expect(listCalls(calls, '/api/v1/departments').length).toBeGreaterThan(0);
  });

  it('staff page requests its own server page', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<StaffManagementPage />, { api });
    await screen.findByText('Readiness Tester');
    expect(listCalls(calls, '/api/v1/staff').length).toBeGreaterThan(0);
  });

  it('roles page sends the role type filter', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<RolesPermissionsPage />, { api });
    await screen.findByText('Shift / Branch Manager');
    fireEvent.change(screen.getByLabelText('Filter by role type'), { target: { value: 'custom' } });
    await waitFor(() =>
      expect(listCalls(calls, '/api/v1/roles').at(-1)!.url.searchParams.get('type')).toBe('custom')
    );
  });
});

describe('TEST-OPW-CA-002 audit load more', () => {
  const event = (id: string, actorName: string) => ({
    id,
    action: 'role:create',
    subjectType: 'role',
    actorName,
    summary: { name: 'Lead' },
    createdAt: '2026-12-01T10:00:00.000Z',
  });

  it('appends the next page and hides the button at the end', async () => {
    const { api, calls } = mockApi({
      'GET /api/v1/audit-events': (c: { url: URL }) =>
        c.url.searchParams.get('cursor')
          ? { data: [event('e2', 'Bola')], page: { limit: 50, nextCursor: null } }
          : { data: [event('e1', 'Ada')], page: { limit: 50, nextCursor: 'c1' } },
    });
    renderAdmin(<ReportsHistoryPage />, { api });
    await screen.findByRole('cell', { name: 'Ada' });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('cell', { name: 'Bola' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Ada' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(calls.some((c) => c.url.searchParams.get('cursor') === 'c1')).toBe(true);
  });

  it('keeps loaded rows and reports an error when loading more fails', async () => {
    const { api } = mockApi({
      'GET /api/v1/audit-events': (c: { url: URL }) => {
        if (c.url.searchParams.get('cursor'))
          throw new ApiError(500, 'INTERNAL_ERROR', 'Could not load more.');
        return { data: [event('e1', 'Ada')], page: { limit: 50, nextCursor: 'c1' } };
      },
    });
    renderAdmin(<ReportsHistoryPage />, { api });
    await screen.findByRole('cell', { name: 'Ada' });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Ada' })).toBeTruthy();
  });
});

describe('TEST-OPW-CA-004 staff invitation modal', () => {
  async function open(routes: Record<string, unknown> = {}) {
    const harness = mockApi({ 'POST /api/v1/staff': fixtures.invitations.data[0], ...routes });
    renderAdmin(<StaffManagementPage />, { api: harness.api });
    await screen.findByText('Readiness Tester');
    await userEvent.click(screen.getByRole('button', { name: /invite staff/i }));
    return { ...harness, dialog: screen.getByRole('dialog') };
  }
  const posts = (calls: { options: { method?: string }; url: URL }[]) =>
    calls.filter((c) => c.options.method === 'POST' && c.url.pathname === '/api/v1/staff');

  it('sends email, name, role and scopes with an idempotency key, never a user id', async () => {
    const { calls, dialog } = await open();
    expect(within(dialog).queryByText(/user id/i)).toBeNull();
    await userEvent.type(within(dialog).getByLabelText(/email/i), 'New.Person@Bakery.test');
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'New Person');
    fireEvent.change(within(dialog).getByLabelText(/role/i), { target: { value: 'RECEPTIONIST' } });
    await userEvent.click(within(dialog).getByRole('button', { name: /send invitation/i }));

    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    const { body, idempotencyKey, scope } = posts(calls)[0]!.options as Record<string, never>;
    expect(body).toMatchObject({
      email: 'new.person@bakery.test',
      displayName: 'New Person',
      roleKey: 'RECEPTIONIST',
    });
    expect(Object.keys(body)).not.toContain('userId');
    expect(Object.keys(body)).not.toContain('authUserId');
    expect(idempotencyKey).toMatch(/^[A-Za-z0-9_.:-]{1,255}$/);
    expect(scope).toEqual({ tenantId: TENANT_ID });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toMatch(/invitation sent/i);
  });

  it.each([
    ['an empty email', '', 'Someone'],
    ['a malformed email', 'not-an-email', 'Someone'],
    ['a one-letter name', 'a@b.test', 'A'],
    ['a blank name', 'a@b.test', '   '],
  ])('blocks %s on the client', async (_n, email, name) => {
    const { calls, dialog } = await open();
    if (email) await userEvent.type(within(dialog).getByLabelText(/email/i), email);
    await userEvent.type(within(dialog).getByLabelText(/full name/i), name);
    fireEvent.submit(
      within(dialog)
        .getByRole('button', { name: /send invitation/i })
        .closest('form')!
    );
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(posts(calls)).toHaveLength(0);
  });

  it('reuses the same key on retry and a new key after the input changes', async () => {
    let attempts = 0;
    const { calls, dialog } = await open({
      'POST /api/v1/staff': () => {
        attempts += 1;
        if (attempts < 3)
          throw new ApiError(0, 'CONNECTION_FAILED', 'The result could not be confirmed.', true);
        return fixtures.invitations.data[0];
      },
    });
    await userEvent.type(within(dialog).getByLabelText(/email/i), 'x@bakery.test');
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Xavier');
    const send = within(dialog).getByRole('button', { name: /send invitation/i });
    await userEvent.click(send);
    await within(dialog).findByRole('alert');
    await userEvent.click(send);
    await waitFor(() => expect(posts(calls)).toHaveLength(2));
    expect(posts(calls)[1]!.options).toMatchObject({
      idempotencyKey: (posts(calls)[0]!.options as never)['idempotencyKey'],
    });

    await userEvent.type(within(dialog).getByLabelText(/full name/i), ' Y');
    await userEvent.click(send);
    await waitFor(() => expect(posts(calls)).toHaveLength(3));
    expect((posts(calls)[2]!.options as never)['idempotencyKey']).not.toBe(
      (posts(calls)[0]!.options as never)['idempotencyKey']
    );
  });

  it('keeps the form open with the server message when the API refuses', async () => {
    const { dialog } = await open({
      'POST /api/v1/staff': () => {
        throw new ApiError(
          409,
          'ALREADY_MEMBER',
          'This person is already a member of your business.'
        );
      },
    });
    await userEvent.type(within(dialog).getByLabelText(/email/i), 'x@bakery.test');
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Xavier');
    await userEvent.click(within(dialog).getByRole('button', { name: /send invitation/i }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('already a member');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('keeps existing scopes when only the role changes', async () => {
    const member = {
      ...fixtures.staff.data[0]!,
      id: 'm-2',
      displayName: 'Scoped Sam',
      roleKey: 'RECEPTIONIST',
      branchIds: ['br-9'],
      departmentIds: ['dep-9'],
    };
    const { api, calls } = mockApi({
      'GET /api/v1/staff': pageOf([member]),
      'PUT /api/v1/staff/m-2/access': {},
    });
    renderAdmin(<StaffManagementPage />, { api });
    await screen.findByText('Scoped Sam');
    await userEvent.click(screen.getByRole('button', { name: /edit access/i }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /update access/i })
    );
    await waitFor(() => expect(calls.some((c) => c.options.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.options.method === 'PUT')!.options.body).toMatchObject({
      roleKey: 'RECEPTIONIST',
      branchIds: ['br-9'],
      departmentIds: ['dep-9'],
    });
  });
});
