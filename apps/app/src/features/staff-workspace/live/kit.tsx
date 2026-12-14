/**
 * @file Shared behaviour for the API-backed workspace pages: exactly-once submission, offline
 * handling, local drafts, server lists and confirmations.
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError, type ApiClient, type ApiScope } from '../../api/http';
import { createKeyCache } from '../../api/idempotency';
import { fetchAllPages } from '../../api/paging';
import type { StaffSession } from '../../integration/auth';

export interface LiveContext {
  api: ApiClient;
  session: StaffSession;
  scope: ApiScope;
}

export const can = (session: StaffSession, permission: string) =>
  session.permissions.includes(permission);

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Form state kept on this device until the server confirms it. */
export function useDraft<T>(
  session: StaffSession,
  name: string,
  initial: () => T,
  isValid: (value: unknown) => value is T
) {
  const key = `cadence:draft:${session.tenantId}:${session.userId}:${session.departmentId}:${name}`;
  const [draft, setDraft] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      return isValid(stored) ? stored : initial();
    } catch {
      return initial();
    }
  });
  const dirty = useRef(false);
  const update = useCallback((next: React.SetStateAction<T>) => {
    dirty.current = true;
    setDraft(next);
  }, []);
  useEffect(() => {
    if (!dirty.current) return;
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      /* Storage may be unavailable; the form itself keeps the input. */
    }
  }, [draft, key]);
  const clear = useCallback(() => {
    dirty.current = false;
    setDraft(initial());
    try {
      localStorage.removeItem(key);
    } catch {
      /* Nothing to remove. */
    }
  }, [key, initial]);
  return [draft, update, clear] as const;
}

/**
 * One `Idempotency-Key` per distinct input: retrying after a lost response cannot post twice.
 */
export function useSubmit({ api, scope }: LiveContext) {
  const keys = useRef(createKeyCache());
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const submit = useCallback(
    async <T,>(path: string, body: unknown, parse: (value: unknown) => T): Promise<T | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setBusy(true);
      setError(null);
      setErrorCode(null);
      try {
        const response = await api.request(path, {
          method: 'POST',
          scope,
          body,
          idempotencyKey: keys.current.keyFor([path, body]),
        });
        const result = parse(response);
        keys.current.reset();
        return result;
      } catch (err) {
        setErrorCode(err instanceof ApiError ? err.code : null);
        setError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Could not save. Try again.'
        );
        return null;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [api, scope]
  );
  return { submit, busy, error, errorCode, setError };
}

/** Every row of a list endpoint, with reload. */
export function useList<T>(
  { api, scope }: LiveContext,
  path: string,
  parse: (row: unknown) => T,
  enabled = true
) {
  const [state, setState] = useState<{ rows: T[] | null; error: string | null }>({
    rows: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const parser = useRef(parse);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchAllPages(api, path, scope, parser.current, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setState({ rows, error: null });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setState({
            rows: null,
            error: err instanceof Error ? err.message : 'Could not load records.',
          });
      });
    return () => controller.abort();
  }, [api, scope, path, enabled, attempt]);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, reload };
}

export function ListState({
  list,
  empty,
  children,
}: {
  list: { rows: unknown[] | null; error: string | null; reload: () => void };
  empty: string;
  children: React.ReactNode;
}): React.ReactElement {
  if (list.error)
    return (
      <section className="sw-panel sw-detail">
        <p role="alert">{list.error}</p>
        <button className="sw-primary" onClick={list.reload}>
          Retry
        </button>
      </section>
    );
  if (!list.rows) return <p role="status">Loading records…</p>;
  if (!list.rows.length) return <section className="sw-panel sw-detail">{empty}</section>;
  return <>{children}</>;
}

/** The server's acknowledgement; takes focus so it is not missed. */
export function Confirmation({ message }: { message: string | null }): React.ReactElement | null {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <p ref={ref} tabIndex={-1} role="status" aria-label="Saved" className="sw-callout">
      {message}
    </p>
  );
}

export function Problem({ message }: { message: string | null }): React.ReactElement | null {
  return message ? (
    <p role="alert" className="sw-callout">
      {message}
    </p>
  ) : null;
}

export function SubmitButton({
  busy,
  online,
  children,
}: {
  busy: boolean;
  online: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <>
      {!online && <p className="sw-muted">You're offline: your draft is saved on this device.</p>}
      <button type="submit" className="sw-primary" disabled={busy || !online} aria-busy={busy}>
        {busy ? 'Saving…' : children}
      </button>
    </>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: (id: string) => React.ReactNode;
}): React.ReactElement {
  const id = useId();
  return (
    <div className="sw-field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

/** Asks for the reason every correction needs. */
export function ReasonDialog({
  title,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [reason, setReason] = useState('');
  const id = useId();
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onCancel]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="sw-panel sw-detail">
      <h2>{title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) onConfirm(reason.trim());
        }}
      >
        <label htmlFor={id}>Reason</label>
        <input
          id={id}
          autoFocus
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" className="sw-primary" disabled={busy}>
          {confirmLabel}
        </button>
        <button type="button" className="sw-quiet" onClick={onCancel}>
          Cancel
        </button>
      </form>
    </div>
  );
}
