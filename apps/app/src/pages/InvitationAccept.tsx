/**
 * @file Public page where an invited person previews and accepts a staff invitation.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, createApiClient, type ApiClient } from '../features/api/http';
import { createKeyCache } from '../features/api/idempotency';
import { record, text } from '../features/api/contracts';
import { useAuth } from '../features/integration/auth';
import { ErrorState } from '../components/shared/ErrorState';
import { Button } from '../components/shared/Button';

interface Preview {
  tenantName: string;
  roleName: string;
  inviterName: string;
  expiresAt: string;
  emailHint: string;
}

function parsePreview(value: unknown): Preview {
  const v = record(value);
  return {
    tenantName: text(v.tenantName),
    roleName: text(v.roleName),
    inviterName: text(v.inviterName),
    expiresAt: text(v.expiresAt),
    emailHint: text(v.emailHint),
  };
}

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; preview: Preview }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

const UNAVAILABLE =
  'This invitation is no longer available. It may have expired, been revoked or already been used. Ask your administrator for a new one.';

function acceptMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 410 || error.status === 404) return UNAVAILABLE;
    if (error.code === 'ALREADY_MEMBER') return 'You are already a member of this business.';
    if (error.status === 403)
      return 'This invitation was sent to a different email address, or your email is not verified yet. Sign in with the invited, verified address.';
    return error.message;
  }
  return 'The invitation could not be accepted. Please try again.';
}

/** @description Previews the invitation, hands off to sign-in when needed, and accepts it. */
export function InvitationAccept({ api: injected }: { api?: ApiClient } = {}): React.ReactElement {
  const api = useMemo(() => injected ?? createApiClient(), [injected]);
  const auth = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [state, setState] = useState<PreviewState>({ status: token ? 'loading' : 'unavailable' });
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef(createKeyCache());
  const heading = useRef<HTMLHeadingElement>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let current = true;
    api
      .request(`/api/v1/invitations/preview?token=${encodeURIComponent(token)}`)
      .then((response) => {
        if (current) setState({ status: 'ready', preview: parsePreview(response) });
      })
      .catch((err: unknown) => {
        if (!current) return;
        setState(
          err instanceof ApiError && (err.status === 404 || err.status === 410)
            ? { status: 'unavailable' }
            : {
                status: 'error',
                message: err instanceof ApiError ? err.message : 'Please try again.',
              }
        );
      });
    return () => {
      current = false;
    };
  }, [api, token, attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    if (state.status !== 'loading') heading.current?.focus();
  }, [state.status]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request('/api/v1/invitations/accept', {
        method: 'POST',
        idempotencyKey: keys.current.keyFor({ token }),
        body: { token },
      });
      setAccepted(true);
    } catch (err) {
      setError(acceptMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const returnTo = encodeURIComponent(`/invitations/accept?token=${encodeURIComponent(token)}`);
  const title = state.status === 'ready' ? `Join ${state.preview.tenantName}` : 'Staff invitation';

  return (
    <main className="min-h-screen bg-flour flex items-center justify-center p-6 font-sans text-oven-black">
      <div className="w-full max-w-md bg-white rounded-2xl border border-rule shadow-xs p-8 space-y-4">
        <h1 ref={heading} tabIndex={-1} className="text-xl font-bold focus:outline-none">
          {title}
        </h1>

        {state.status === 'loading' && <p role="status">Checking your invitation…</p>}

        {state.status === 'unavailable' && <p>{UNAVAILABLE}</p>}

        {state.status === 'error' && (
          <ErrorState
            variant="server"
            title="Could not check the invitation"
            description={state.message}
            onRetry={retry}
          />
        )}

        {state.status === 'ready' && (
          <>
            <p className="text-sm">
              {state.preview.inviterName} invited {state.preview.emailHint} to join as{' '}
              <strong>{state.preview.roleName}</strong>.
            </p>

            {accepted ? (
              <>
                <p role="status" className="text-sm font-semibold text-status-balanced">
                  You have joined {state.preview.tenantName}.
                </p>
                <a href="/" className="font-semibold text-verdigris hover:underline">
                  Continue
                </a>
              </>
            ) : (
              <>
                {error && (
                  <p role="alert" className="text-sm text-[#8C1D18]">
                    {error}
                  </p>
                )}
                {auth.status === 'loading' ? (
                  <p role="status">Checking your sign-in…</p>
                ) : auth.session ? (
                  <Button variant="primary" onClick={accept} loading={busy}>
                    Accept invitation
                  </Button>
                ) : (
                  <p className="text-sm">
                    <Link
                      to={`/login?returnTo=${returnTo}`}
                      className="font-semibold text-verdigris hover:underline"
                    >
                      Sign in
                    </Link>{' '}
                    or{' '}
                    <Link to="/register" className="font-semibold text-verdigris hover:underline">
                      create an account
                    </Link>{' '}
                    with the invited email, verify it, then open the link in your invitation again.
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
