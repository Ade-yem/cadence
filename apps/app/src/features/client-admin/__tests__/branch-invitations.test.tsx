// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-009/010: branch editing and the pending invitations panel.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixtures from '../../../test-fixtures/api-responses.json';
import { mockApi, renderAdmin, pageOf, OWNER_PERMISSIONS } from './harness';
import { BranchManagementPage } from '../branches/BranchManagementPage';
import { StaffManagementPage } from '../staff/StaffManagementPage';
import { ApiError } from '@repo/ui/api/http';

afterEach(cleanup);

const main = {
  ...fixtures.branches.data[0]!,
  id: 'br-1',
  name: 'Main',
  code: 'MAIN',
  timezone: 'Europe/London',
};
const second = { ...main, id: 'br-2', name: 'Second', code: 'TWO', status: 'INACTIVE' };
const without = (...keys: string[]) => OWNER_PERMISSIONS.filter((p) => !keys.includes(p));
const writes = (calls: { options: { method?: string } }[], method: string) =>
  calls.filter((c) => c.options.method === method);

describe('TEST-OPW-CA-009 branch editing', () => {
  const open = async (routes: Record<string, unknown> = {}, permissions = OWNER_PERMISSIONS) => {
    const harness = mockApi({
      'GET /api/v1/branches': pageOf([main, second]),
      'PATCH /api/v1/branches/br-1': main,
      'PATCH /api/v1/branches/br-2': second,
      'POST /api/v1/branches': main,
      ...routes,
    });
    renderAdmin(<BranchManagementPage />, { api: harness.api, patch: { permissions } });
    await screen.findByText('Main');
    return harness;
  };

  it('prefills the branch, including its own timezone, and patches only changes', async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole('button', { name: 'Edit Main' }));
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText(/timezone/i) as HTMLInputElement).value).toBe(
      'Europe/London'
    );
    await userEvent.type(within(dialog).getByLabelText(/address/i), '12 Allen Ave');
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(writes(calls, 'PATCH')).toHaveLength(1));
    expect(writes(calls, 'PATCH')[0]!.options).toMatchObject({ body: { address: '12 Allen Ave' } });
    expect(Object.keys((writes(calls, 'PATCH')[0]!.options as never)['body'])).toEqual(['address']);
  });

  it.each([
    ['a lowercase code with spaces', /branch code/i, 'a b'],
    ['a bad email', /contact email/i, 'x@'],
    ['a bad phone', /contact phone/i, 'abc'],
    ['an empty name', /branch name/i, ''],
  ])('blocks %s', async (_n, label, value) => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole('button', { name: 'Edit Main' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(writes(calls, 'PATCH')).toHaveLength(0);
  });

  it('asks before deactivating and then sends only the status', async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate Main' }));
    expect(writes(calls, 'PATCH')).toHaveLength(0);
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^deactivate$/i })
    );
    await waitFor(() => expect(writes(calls, 'PATCH')).toHaveLength(1));
    expect((writes(calls, 'PATCH')[0]!.options as never)['body']).toEqual({ status: 'INACTIVE' });
  });

  it('explains that the last active branch cannot be deactivated', async () => {
    await open({
      'PATCH /api/v1/branches/br-1': () => {
        throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'The request was not accepted.');
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate Main' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^deactivate$/i })
    );
    expect((await screen.findByRole('status')).textContent).toMatch(/only active branch/i);
  });

  it.each([
    [OWNER_PERMISSIONS, true],
    [without('subscription:read'), false],
  ])(
    'shows the upgrade link on a plan limit only to subscription readers',
    async (permissions, visible) => {
      await open(
        {
          'PATCH /api/v1/branches/br-2': () => {
            throw new ApiError(403, 'PLAN_LIMIT_REACHED', 'Your plan limit has been reached.');
          },
        },
        permissions
      );
      await userEvent.click(screen.getByRole('button', { name: 'Reactivate Second' }));
      expect((await screen.findByRole('status')).textContent).toMatch(/plan limit/i);
      expect(Boolean(screen.queryByRole('link', { name: /view plan/i }))).toBe(visible);
    }
  );

  it('sends contact fields when creating', async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole('button', { name: /add branch/i }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/branch name/i), 'Third');
    await userEvent.type(within(dialog).getByLabelText(/branch code/i), 'thr');
    await userEvent.type(within(dialog).getByLabelText(/contact email/i), 't@b.test');
    await userEvent.click(within(dialog).getByRole('button', { name: /create branch/i }));
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    expect((writes(calls, 'POST')[0]!.options as never)['body']).toEqual({
      name: 'Third',
      code: 'THR',
      timezone: 'Africa/Lagos',
      contactEmail: 't@b.test',
    });
  });

  it('offers no edit actions without branches:manage', async () => {
    await open({}, without('branches:manage'));
    expect(
      screen.queryByRole('button', { name: /edit|deactivate|reactivate|add branch/i })
    ).toBeNull();
  });
});

describe('TEST-OPW-CA-010 invitations panel', () => {
  const invitation = (id: string, status: string, email = `${id}@b.test`) => ({
    ...fixtures.invitations.data[0]!,
    id,
    email,
    status,
    displayName: id,
  });
  const list = pageOf([
    invitation('Pat', 'PENDING'),
    invitation('Exe', 'EXPIRED'),
    invitation('Acc', 'ACCEPTED'),
    invitation('Rev', 'REVOKED'),
  ]);
  const open = async (routes: Record<string, unknown> = {}, permissions = OWNER_PERMISSIONS) => {
    const harness = mockApi({
      'GET /api/v1/staff/invitations': list,
      'POST /api/v1/staff/invitations/Pat/resend': {
        ...invitation('Pat', 'PENDING'),
        delivery: 'SENT',
      },
      'DELETE /api/v1/staff/invitations/Pat': null,
      ...routes,
    });
    renderAdmin(<StaffManagementPage />, { api: harness.api, patch: { permissions } });
    const panel = await screen.findByRole('region', { name: /invitations/i });
    await within(panel).findByText('Pat@b.test');
    return { ...harness, panel };
  };

  it('lists only pending and expired invitations and labels expired ones', async () => {
    const { panel } = await open();
    expect(within(panel).getByText('Exe@b.test')).toBeTruthy();
    expect(within(panel).getByText('Expired')).toBeTruthy();
    expect(within(panel).queryByText('Acc@b.test')).toBeNull();
    expect(within(panel).queryByText('Rev@b.test')).toBeNull();
  });

  it('resends with an idempotency key and confirms', async () => {
    const { calls, panel } = await open();
    await userEvent.click(within(panel).getByRole('button', { name: 'Resend invitation to Pat' }));
    expect((await within(panel).findByRole('status')).textContent).toMatch(/sent again/i);
    expect((writes(calls, 'POST')[0]!.options as never)['idempotencyKey']).toBeTruthy();
  });

  it('warns when the email could not be delivered', async () => {
    const { panel } = await open({
      'POST /api/v1/staff/invitations/Pat/resend': {
        ...invitation('Pat', 'PENDING'),
        delivery: 'FAILED',
      },
    });
    await userEvent.click(within(panel).getByRole('button', { name: 'Resend invitation to Pat' }));
    expect((await within(panel).findByRole('status')).textContent).toMatch(/could not be sent/i);
  });

  it('shows the wait message when rate limited', async () => {
    const { panel } = await open({
      'POST /api/v1/staff/invitations/Pat/resend': () => {
        throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Wait a little and try again.');
      },
    });
    await userEvent.click(within(panel).getByRole('button', { name: 'Resend invitation to Pat' }));
    expect((await within(panel).findByRole('status')).textContent).toMatch(/wait/i);
  });

  it('revokes only after confirmation, then reloads', async () => {
    const { calls, panel } = await open();
    await userEvent.click(within(panel).getByRole('button', { name: 'Revoke invitation to Pat' }));
    expect(writes(calls, 'DELETE')).toHaveLength(0);
    const before = calls.filter(
      (c) => c.url.pathname === '/api/v1/staff/invitations' && !c.options.method
    ).length;
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^revoke$/i })
    );
    await waitFor(() => expect(writes(calls, 'DELETE')).toHaveLength(1));
    await waitFor(() =>
      expect(
        calls.filter((c) => c.url.pathname === '/api/v1/staff/invitations' && !c.options.method)
          .length
      ).toBeGreaterThan(before)
    );
  });

  it('shows no actions without staff:manage', async () => {
    const { panel } = await open({}, without('staff:manage'));
    expect(within(panel).queryByRole('button', { name: /resend|revoke/i })).toBeNull();
  });
});

describe('TEST-OPW-CA-010 invitations stay current', () => {
  it('shows a newly sent invitation without reloading the page', async () => {
    let sent = false;
    const { api } = mockApi({
      'GET /api/v1/staff/invitations': () =>
        pageOf(
          sent
            ? [
                {
                  ...fixtures.invitations.data[0]!,
                  id: 'n',
                  email: 'new@b.test',
                  displayName: 'New',
                },
              ]
            : []
        ),
      'POST /api/v1/staff': () => {
        sent = true;
        return fixtures.invitations.data[0];
      },
    });
    renderAdmin(<StaffManagementPage />, { api });
    await screen.findByText(/no invitations are waiting/i);
    await userEvent.click(screen.getByRole('button', { name: /invite staff/i }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/email/i), 'new@b.test');
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'New');
    await userEvent.click(within(dialog).getByRole('button', { name: /send invitation/i }));
    expect(await screen.findByText('new@b.test')).toBeTruthy();
  });
});

describe('owner-assigned staff usernames', () => {
  const invite = async (username: string, routes: Record<string, unknown> = {}) => {
    const harness = mockApi({
      'GET /api/v1/staff/invitations': pageOf([]),
      'POST /api/v1/staff': fixtures.invitations.data[0],
      ...routes,
    });
    renderAdmin(<StaffManagementPage />, { api: harness.api });
    await screen.findByText(/no invitations are waiting/i);
    await userEvent.click(screen.getByRole('button', { name: /invite staff/i }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^email/i), 'new@b.test');
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'New Baker');
    if (username) await userEvent.type(within(dialog).getByLabelText(/username/i), username);
    await userEvent.click(within(dialog).getByRole('button', { name: /send invitation/i }));
    return { ...harness, dialog };
  };
  const postedBody = (calls: Parameters<typeof writes>[0]) =>
    (writes(calls, 'POST')[0]!.options as { body: Record<string, unknown> }).body;

  it('sends the username, lowercased, with the invitation', async () => {
    const { calls } = await invite('  Baker.One ');
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    expect(postedBody(calls)).toMatchObject({ email: 'new@b.test', username: 'baker.one' });
  });

  it('leaves the username out when it is blank', async () => {
    const { calls } = await invite('');
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    expect(postedBody(calls)).not.toHaveProperty('username');
  });

  it.each(['ab', 'has space', 'not@allowed'])(
    'rejects the invalid username %j without calling the API',
    async (bad) => {
      const { calls, dialog } = await invite(bad);
      expect((await within(dialog).findByRole('alert')).textContent).toMatch(/3-30 letters/i);
      expect(writes(calls, 'POST')).toHaveLength(0);
    }
  );

  it('shows the assigned username on a pending invitation', async () => {
    const harness = mockApi({
      'GET /api/v1/staff/invitations': pageOf([
        { ...fixtures.invitations.data[0]!, id: 'u', email: 'u@b.test', username: 'baker.one' },
      ]),
    });
    renderAdmin(<StaffManagementPage />, { api: harness.api });
    const panel = await screen.findByRole('region', { name: /invitations/i });
    await within(panel).findByText('u@b.test');
    expect(within(panel).getByText('@baker.one')).toBeTruthy();
  });
});
