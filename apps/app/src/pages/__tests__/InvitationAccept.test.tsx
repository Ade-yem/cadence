// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-011: the public invitation accept page.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import fixtures from '../../test-fixtures/api-responses.json';
import { AuthProvider } from '../../features/integration/AuthProvider';
import {
  safeReturnTo,
  type AuthClient,
  type AuthenticatedSession,
} from '../../features/integration/auth';
import { ApiError, type ApiClient, type RequestOptions } from '../../features/api/http';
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

function open({
  session = signedIn as AuthenticatedSession | null,
  token = 'tok_1' as string | null,
  preview = async (): Promise<unknown> => fixtures.invitationPreview,
  accept = async (): Promise<unknown> => ({ membershipId: 'm', tenantId: 't' }),
} = {}) {
  const calls: { path: string; options: RequestOptions }[] = [];
  const api: ApiClient = {
    request: vi.fn(async (path: string, options: RequestOptions = {}) => {
      calls.push({ path, options });
      return path.startsWith('/api/v1/invitations/preview') ? preview() : accept();
    }),
  };
  const client: AuthClient = {
    getSession: vi.fn(async () => session),
    signIn: vi.fn(),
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
        <InvitationAccept api={api} />
      </AuthProvider>
    </MemoryRouter>
  );
  return { calls, client };
}
const accepts = (calls: { options: RequestOptions }[]) =>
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

  it('asks a signed-out visitor to sign in or register and return here', async () => {
    const { calls } = open({ session: null });
    const link = await screen.findByRole('link', { name: /sign in/i });
    expect(link.getAttribute('href')).toBe(
      `/login?returnTo=${encodeURIComponent('/invitations/accept?token=tok_1')}`
    );
    expect(screen.getByRole('link', { name: /create an account/i })).toBeTruthy();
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
        return fixtures.invitationPreview;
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
