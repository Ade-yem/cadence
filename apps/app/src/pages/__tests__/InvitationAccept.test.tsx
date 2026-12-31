// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-011: the public invitation accept page.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import fixtures from '../../test-fixtures/api-responses.json';
import { AuthProvider } from '@repo/ui/auth/AuthProvider';
import { safeReturnTo, type AuthClient, type AuthenticatedSession } from '@repo/ui/auth/auth';
import { ApiError, type ApiClient, type RequestOptions } from '@repo/ui/api/http';
import { InvitationAccept } from '../InvitationAccept';

afterEach(cleanup);

const signedIn = {
  userId: 'u',
  email: 'jane@b.test',
  displayName: 'Jane',
  role: 'UNASSIGNED',
  tenantId: '',
  tenantName: null,
  branchId: '',
  branchName: '',
  department: null,
  expiresAt: Date.now() + 3_600_000,
  accountStatus: 'ACTIVE',
  subscriptionStatus: 'UNKNOWN',
  permissions: [],
  enabledModules: [],
  planModules: [],
} as unknown as AuthenticatedSession;

const staffSession = {
  ...signedIn,
  userId: 'new',
  email: 'cashier@cadence.test',
  role: 'CASHIER',
  tenantId: 't',
  branchId: 'b',
  branchName: 'Main branch',
  department: 'reception',
} as unknown as AuthenticatedSession;

/** Someone who already has a Cadence login; the recorded response is for a person who has none. */
const invited = { ...fixtures.invitationPreview, hasAccount: true };

function open({
  session = signedIn as AuthenticatedSession | null,
  token = 'tok_1' as string | null,
  preview = async (): Promise<unknown> => invited,
  accept = async (): Promise<unknown> => ({ membershipId: 'm', tenantId: 't' }),
  setPassword = async (): Promise<unknown> => ({ email: 'cashier@cadence.test' }),
  signIn = async (): Promise<AuthenticatedSession> => staffSession,
} = {}) {
  const calls: { path: string; options: RequestOptions }[] = [];
  const api: ApiClient = {
    request: vi.fn(async (path: string, options: RequestOptions = {}) => {
      calls.push({ path, options });
      if (path.startsWith('/api/v1/invitations/preview')) return preview();
      return path.endsWith('/set-password') ? setPassword() : accept();
    }),
  };
  const client: AuthClient = {
    getSession: vi.fn(async () => session),
    signIn: vi.fn(signIn),
    signOut: vi.fn(async () => undefined),
    register: vi.fn(),
    requestPasswordReset: vi.fn(),
  };
  render(
    <MemoryRouter
      initialEntries={[
        token === null ? '/invitations/accept' : `/invitations/accept?token=${token}`,
      ]}
    >
      <AuthProvider client={client}>
        <Routes>
          <Route path="/invitations/accept" element={<InvitationAccept api={api} />} />
          <Route path="*" element={<p>Opened the workspace</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
  return { calls, client };
}
const accepts = (calls: { path: string; options: RequestOptions }[]) =>
  calls.filter((c) => c.options.method === 'POST');
const fail = (status: number, code: string) => async () => {
  throw new ApiError(status, code, 'server message');
};

describe('TEST-OPW-CA-011 invitation accept', () => {
  it('shows the preview with the masked email and focuses the heading', async () => {
    const { calls } = open();
    const heading = await screen.findByRole('heading', {
      name: new RegExp(fixtures.invitationPreview.tenantName),
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText(fixtures.invitationPreview.emailHint, { exact: false })).toBeTruthy();
    expect(screen.getByText(fixtures.invitationPreview.roleName, { exact: false })).toBeTruthy();
    expect(calls[0]!.path).toBe('/api/v1/invitations/preview?token=tok_1');
  });

  it('encodes a token that contains URL characters', async () => {
    const { calls } = open({ token: encodeURIComponent('a&b=c') });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.path).toBe('/api/v1/invitations/preview?token=a%26b%3Dc');
  });

  it('treats a missing token as unavailable without calling the API', async () => {
    const { calls } = open({ token: null });
    expect(await screen.findByText(/no longer available/i)).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('asks a signed-out visitor who has an account to log in and return here', async () => {
    const { calls } = open({ session: null });
    const link = await screen.findByRole('link', { name: /log in/i });
    expect(link.getAttribute('href')).toBe(
      `/login?returnTo=${encodeURIComponent('/invitations/accept?token=tok_1')}`
    );
    expect(screen.queryByLabelText('Choose a password')).toBeNull();
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull();
    expect(accepts(calls)).toHaveLength(0);
  });

  it('accepts with an idempotency key and announces success', async () => {
    const { calls } = open();
    await userEvent.click(await screen.findByRole('button', { name: /accept invitation/i }));
    expect((await screen.findByRole('status')).textContent).toMatch(/you have joined/i);
    expect(accepts(calls)[0]!.options).toMatchObject({ body: { token: 'tok_1' } });
    expect(accepts(calls)[0]!.options.idempotencyKey).toBeTruthy();
    expect(screen.getByRole('link', { name: /continue/i }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('button', { name: /accept invitation/i })).toBeNull();
  });

  it('reuses the key when retrying after a lost response', async () => {
    let n = 0;
    const { calls } = open({
      accept: async () => {
        n += 1;
        if (n === 1) throw new ApiError(0, 'CONNECTION_FAILED', 'Not confirmed.', true);
        return { membershipId: 'm', tenantId: 't' };
      },
    });
    const button = await screen.findByRole('button', { name: /accept invitation/i });
    await userEvent.click(button);
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: /accept invitation/i }));
    await waitFor(() => expect(accepts(calls)).toHaveLength(2));
    expect(accepts(calls)[1]!.options.idempotencyKey).toBe(
      accepts(calls)[0]!.options.idempotencyKey
    );
  });

  it.each([
    [410, 'INVITATION_UNAVAILABLE', /no longer available/i],
    [403, 'SCOPE_FORBIDDEN', /different email|not verified/i],
    [409, 'ALREADY_MEMBER', /already a member/i],
  ])('shows a distinct state for %i %s', async (status, code, message) => {
    open({ accept: fail(status, code) });
    await userEvent.click(await screen.findByRole('button', { name: /accept invitation/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
  });

  it.each([
    [404, 'RESOURCE_NOT_FOUND'],
    [410, 'INVITATION_UNAVAILABLE'],
  ])('shows unavailable when the preview returns %i', async (status, code) => {
    open({ preview: fail(status, code) });
    expect(await screen.findByText(/no longer available/i)).toBeTruthy();
  });

  it('offers a retry when the preview fails for another reason', async () => {
    let n = 0;
    open({
      preview: async () => {
        n += 1;
        if (n === 1) throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
        return invited;
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /retry|try again/i }));
    expect(
      await screen.findByText(fixtures.invitationPreview.inviterName, { exact: false })
    ).toBeTruthy();
  });

  it('rejects a malformed preview', async () => {
    open({ preview: async () => ({ tenantName: 'x' }) });
    expect(await screen.findByRole('button', { name: /retry|try again/i })).toBeTruthy();
  });
});

describe('TEST-W2R-INV-006 first password', () => {
  const newStaff = async () => ({ ...fixtures.invitationPreview, hasAccount: false });
  const good = 'Bakery-2026';
  const submit = async (password: string) => {
    if (password) await userEvent.type(await screen.findByLabelText('Choose a password'), password);
    await userEvent.click(await screen.findByRole('button', { name: 'Set password and start' }));
  };

  it('greets the person, sets the password, logs them in and opens the workspace', async () => {
    const { calls, client } = open({ session: null, preview: newStaff });
    expect(
      await screen.findByRole('heading', {
        name: new RegExp(fixtures.invitationPreview.displayName),
      })
    ).toBeTruthy();
    await submit(good);
    expect(await screen.findByText('Opened the workspace')).toBeTruthy();
    expect(accepts(calls)).toHaveLength(1);
    expect(accepts(calls)[0]!.path).toBe('/api/v1/invitations/set-password');
    expect(accepts(calls)[0]!.options.body).toEqual({ token: 'tok_1', password: good });
    expect(client.signIn).toHaveBeenCalledWith('cashier@cadence.test', good);
  });

  it('keeps a weak password on the page, says so by the field and sends nothing', async () => {
    const { calls } = open({ session: null, preview: newStaff });
    await submit('short');
    const field = screen.getByLabelText('Choose a password');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    expect(accepts(calls)).toHaveLength(0);
  });

  it('shows and hides what was typed', async () => {
    open({ session: null, preview: newStaff });
    const field = await screen.findByLabelText('Choose a password');
    expect(field.getAttribute('type')).toBe('password');
    await userEvent.click(screen.getByLabelText('Show password'));
    expect(field.getAttribute('type')).toBe('text');
  });

  it('works while someone else is logged in on the same computer', async () => {
    const { client } = open({ preview: newStaff });
    await submit(good);
    expect(await screen.findByText('Opened the workspace')).toBeTruthy();
    expect(client.signIn).toHaveBeenCalledTimes(1);
  });

  it('keeps what was typed when the connection fails, so they can try again', async () => {
    let n = 0;
    open({
      session: null,
      preview: newStaff,
      setPassword: async () => {
        n += 1;
        if (n === 1) throw new ApiError(0, 'CONNECTION_FAILED', 'Not confirmed.', true);
        return { email: 'cashier@cadence.test' };
      },
    });
    await submit(good);
    expect((await screen.findByRole('alert')).textContent).toContain('Not confirmed.');
    await submit('');
    expect(await screen.findByText('Opened the workspace')).toBeTruthy();
  });

  it('switches to logging in when the address already has an account', async () => {
    let n = 0;
    open({
      session: null,
      preview: async () => ({ ...fixtures.invitationPreview, hasAccount: n++ > 0 }),
      setPassword: fail(409, 'CONFLICT'),
    });
    await submit(good);
    expect(await screen.findByRole('link', { name: /log in/i })).toBeTruthy();
    expect(screen.queryByLabelText('Choose a password')).toBeNull();
  });

  it('says the invitation is gone when it runs out while the page is open', async () => {
    open({ session: null, preview: newStaff, setPassword: fail(410, 'INVITATION_UNAVAILABLE') });
    await submit(good);
    expect(await screen.findByText(/no longer available/i)).toBeTruthy();
  });

  it('offers log in when the password was saved but logging in failed', async () => {
    open({
      session: null,
      preview: newStaff,
      signIn: async () => {
        throw new Error('offline');
      },
    });
    await submit(good);
    expect(await screen.findByRole('heading', { name: 'Your password is set' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /log in/i }).getAttribute('href')).toBe('/login');
  });
});

describe('safeReturnTo', () => {
  it.each([
    ['?returnTo=%2Finvitations%2Faccept%3Ftoken%3Dabc', '/invitations/accept?token=abc'],
    ['?returnTo=https%3A%2F%2Fevil.test', null],
    ['?returnTo=%2F%2Fevil.test', null],
    ['?returnTo=%2Fbusiness', null],
    ['?returnTo=%2Finvitations%2Faccept%2F..%2F..%2Fx', null],
    ['', null],
  ])('%s', (search, expected) => {
    expect(safeReturnTo(search)).toBe(expected);
  });
});
