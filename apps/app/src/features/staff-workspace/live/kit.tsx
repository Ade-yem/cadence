/**
 * @file Shared behaviour for the API-backed workspace pages: exactly-once submission, offline
 * handling, local drafts, server lists and confirmations.
 */
import React, { useEffect, useId, useRef, useState } from 'react';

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
