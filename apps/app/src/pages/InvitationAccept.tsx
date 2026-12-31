/**
 * @file Where an invitation email leads. Someone new sets their password here and goes straight to
 * work; someone who already has an account logs in and joins.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Check, Circle } from 'lucide-react';
import type { InvitationPreviewDto } from '@repo/shared';
import { ApiError, createApiClient, type ApiClient } from '@repo/ui/api/http';
import { record, text } from '@repo/ui/api/contracts';
import { resolvePostLoginPath, useAuth } from '@repo/ui/auth/auth';
import { getPasswordRequirements } from '@repo/ui/auth/validation';
import { CadenceMark } from '@repo/ui/component/Logo';
import { Button, ButtonLink, CheckField, Notice, TextField } from '@repo/ui/kit';
import { createKeyCache } from '../features/api/idempotency';

function parsePreview(value: unknown): InvitationPreviewDto {
  const v = record(value);
  return {
    tenantName: text(v.tenantName),
    roleName: text(v.roleName),
    inviterName: text(v.inviterName),
    expiresAt: text(v.expiresAt),
    emailHint: text(v.emailHint),
    displayName: text(v.displayName),
    hasAccount: v.hasAccount === true,
  };
}

type State =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'joined' }
  | { status: 'ready'; preview: InvitationPreviewDto }
  | { status: 'error'; message: string };

const UNAVAILABLE =
  'This invitation is no longer available. It may have expired, been cancelled or already been used.';
const isGone = (error: unknown) =>
  error instanceof ApiError && (error.status === 404 || error.status === 410);

function joinMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (isGone(error)) return UNAVAILABLE;
  if (error.code === 'ALREADY_MEMBER') return 'You are already a member of this business.';
  if (error.code === 'PLAN_LIMIT_REACHED')
    return 'This business has no free staff places. Ask the person who invited you.';
  if (error.status === 403)
    return 'This invitation was sent to a different email address, or your email is not verified yet. Log in with the invited address.';
  return error.message;
}

/** Password form for someone who has never used Cadence. */
function FirstPassword({
  emailHint,
  onSubmit,
}: {
  emailHint: string;
  onSubmit: (password: string) => Promise<string | null>;
}): React.ReactElement {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rules = getPasswordRequirements(password);
  const weak = rules.some((rule) => !rule.met);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const field = event.currentTarget.querySelector<HTMLInputElement>('input[name="password"]');
    setTried(true);
    if (busy) return;
    if (weak) {
      field?.focus();
      return;
    }
    setBusy(true);
    setError(await onSubmit(password));
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate>
      {error && <Notice tone="problem" title={error} />}
      <TextField
        label="Choose a password"
        name="password"
        type={visible ? 'text' : 'password'}
        autoComplete="new-password"
        maxLength={128}
        value={password}
        onChange={setPassword}
        error={tried && weak ? 'Your password still needs the points below' : null}
      />
      <CheckField label="Show password" checked={visible} onChange={setVisible} />
      <ul className="cd-rules" aria-label="Your password needs">
        {rules.map((rule) => (
          <li key={rule.key} className={rule.met ? 'is-met' : undefined}>
            {rule.met ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Circle size={16} aria-hidden="true" />
            )}
            {rule.label}
            {rule.met && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ul>
      <Button type="submit" tone="primary" wide busy={busy} busyLabel="Setting your password…">
        Set password and start
      </Button>
      <p className="cd-hint">You will log in with {emailHint} and this password.</p>
    </form>
  );
}

export function InvitationAccept({ api: injected }: { api?: ApiClient }): React.ReactElement {
  const api = useMemo(() => injected ?? createApiClient(), [injected]);
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [state, setState] = useState<State>({ status: token ? 'loading' : 'unavailable' });
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const keys = useRef(createKeyCache());
  const heading = useRef<HTMLHeadingElement>(null);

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
          isGone(err)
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

  useEffect(() => {
    if (state.status !== 'loading') heading.current?.focus();
  }, [state.status]);

  /** Returns what went wrong, or null once the person is on their way to work. */
  const setPassword = async (password: string): Promise<string | null> => {
    let email: string;
    try {
      const result = await api.request('/api/v1/invitations/set-password', {
        method: 'POST',
        body: { token, password },
      });
      email = text(record(result).email);
    } catch (err) {
      if (isGone(err)) {
        setState({ status: 'unavailable' });
        return null;
      }
      if (err instanceof ApiError && err.code === 'CONFLICT') setAttempt((n) => n + 1);
      return joinMessage(err);
    }
    try {
      const session = await auth.signIn(email, password);
      navigate(resolvePostLoginPath(session), { replace: true });
    } catch {
      // The password is saved, so never send them back to a form that would now be refused.
      setState({ status: 'joined' });
    }
    return null;
  };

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
      setError(joinMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const loginLink = `/login?returnTo=${encodeURIComponent(
    `/invitations/accept?token=${encodeURIComponent(token)}`
  )}`;
  const preview = state.status === 'ready' ? state.preview : null;
  const isNew = preview !== null && !preview.hasAccount;
  const title = preview
    ? isNew
      ? `Welcome to ${preview.tenantName}, ${preview.displayName}`
      : `Join ${preview.tenantName}`
    : state.status === 'joined'
      ? 'Your password is set'
      : 'Staff invitation';

  let body: React.ReactNode;
  if (state.status === 'loading') body = <p role="status">Checking your invitation…</p>;
  else if (state.status === 'joined')
    body = (
      <>
        <p>Log in with it to open your workspace.</p>
        <ButtonLink to="/login" tone="primary" wide>
          Log in
        </ButtonLink>
      </>
    );
  else if (state.status === 'unavailable')
    body = (
      <>
        <p>{UNAVAILABLE}</p>
        <p>If you already set your password, log in. Otherwise ask your manager for a new one.</p>
        <ButtonLink to="/login" wide>
          Log in
        </ButtonLink>
      </>
    );
  else if (state.status === 'error')
    body = (
      <>
        <Notice tone="problem" title="Could not check the invitation">
          {state.message}
        </Notice>
        <Button
          wide
          onClick={() => {
            setState({ status: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </>
    );
  else if (isNew)
    body = <FirstPassword emailHint={state.preview.emailHint} onSubmit={setPassword} />;
  else if (accepted)
    body = (
      <>
        <p role="status">You have joined {state.preview.tenantName}.</p>
        {/* A full page load, so the session picks up the new business. */}
        <a href="/" className="cd-btn is-primary is-wide">
          Continue
        </a>
      </>
    );
  else if (auth.status === 'loading') body = <p role="status">Checking your login…</p>;
  else if (auth.session)
    body = (
      <>
        {error && <Notice tone="problem" title={error} />}
        <p>
          You are logged in as <strong>{auth.session.email}</strong>.
        </p>
        <Button tone="primary" wide busy={busy} busyLabel="Joining…" onClick={accept}>
          Accept invitation
        </Button>
        <Button tone="plain" wide onClick={() => void auth.signOut()}>
          Use another account
        </Button>
      </>
    );
  else
    body = (
      <>
        <p>You already have a Cadence account. Log in with it to join.</p>
        <ButtonLink to={loginLink} tone="primary" wide>
          Log in
        </ButtonLink>
      </>
    );

  return (
    <main className="cd-solo">
      <CadenceMark />
      <section>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {preview && (
          <p>
            {preview.inviterName} invited {preview.emailHint} to join as{' '}
            <strong>{preview.roleName}</strong>.
          </p>
        )}
        <div className="cd-solo-body">{body}</div>
      </section>
    </main>
  );
}
