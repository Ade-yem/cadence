/**
 * @file Shared behaviour for the API-backed workspace pages: exactly-once submission, offline
 * handling, local drafts, server lists and confirmations.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { toast } from 'sonner';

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

/** The server's acknowledgement displayed as a Sonner success toast. */
export function Confirmation({ message }: { message: string | null }): React.ReactElement | null {
  useEffect(() => {
    if (message) toast.success(message, { id: `confirmation:${message}` });
  }, [message]);
  return null;
}

/** An error, kept beside the form it belongs to until it is fixed. Toasts are for success only. */
export function Problem({ message }: { message: string | null }): React.ReactElement | null {
  if (!message) return null;
  return (
    <p role="alert" className="sw-callout">
      {message}
    </p>
  );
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
      <button
        type="submit"
        className="cd-btn is-primary is-wide"
        disabled={busy || !online}
        aria-busy={busy}
      >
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

/** Shared page header matching DESIGN.md: mono kicker, headline-lg title with copper underline, description, and single primary action. */
export function PageHeader({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}): React.ReactElement {
  return (
    <header className="pg-header">
      <div className="pg-header-copy">
        <p className="pg-kicker">{kicker}</p>
        <h1 className="pg-title">{title}</h1>
        <p className="pg-desc">{description}</p>
      </div>
      {action ? <div className="pg-header-action">{action}</div> : null}
    </header>
  );
}

export type ChipTone = 'posted' | 'pending' | 'muted' | 'danger';

/** Dot-and-text status chip; never conveys state by colour alone. */
export function StatusChip({ tone, label }: { tone: ChipTone; label: string }): React.ReactElement {
  return (
    <span className={`pg-chip is-${tone}`}>
      <span className="pg-chip-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/** Search and filter bar with optional status tabs and server total count. */
export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search…',
  searchLabel = 'Search',
  tabs,
  activeTab,
  onTabChange,
  totalCount,
  children,
}: {
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  tabs?: { value: string; label: string; count?: number }[];
  activeTab?: string;
  onTabChange?: (value: string) => void;
  totalCount?: number;
  children?: React.ReactNode;
}): React.ReactElement {
  const searchId = useId();
  return (
    <div className="pg-filter-bar">
      {tabs && tabs.length > 0 && onTabChange ? (
        <div className="pg-tabs" role="tablist" aria-label="Status filter">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.value}
              className={`pg-tab ${activeTab === tab.value ? 'is-active' : ''}`}
              onClick={() => onTabChange(tab.value)}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined ? <span className="pg-tab-count">{tab.count}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="pg-filter-controls">
        {onSearchChange !== undefined ? (
          <div className="pg-search">
            <Search size={16} aria-hidden="true" className="pg-search-icon" />
            <label htmlFor={searchId} className="sr-only">
              {searchLabel}
            </label>
            <input
              id={searchId}
              type="search"
              value={search ?? ''}
              placeholder={searchPlaceholder}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
        ) : null}
        {children}
        {totalCount !== undefined ? (
          <span className="pg-total-count" aria-live="polite">
            {totalCount} {totalCount === 1 ? 'record' : 'records'}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Side drawer (>= 800px) / full-screen sheet (< 800px) with focus trap, Escape close,
 * and automatic focus return to the element that opened it.
 */
export function DetailPanel({
  open,
  title,
  kicker,
  subtitle,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  kicker?: string;
  subtitle?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement | null {
  const panelRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
        closeBtnRef.current?.focus();
      }
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      returnFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="pg-drawer-root">
      <div className="pg-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="pg-drawer"
      >
        <div className="pg-drawer-head">
          <div>
            {kicker ? <p className="pg-kicker">{kicker}</p> : null}
            <h2 className="pg-drawer-title">{title}</h2>
            {subtitle ? <p className="pg-drawer-sub">{subtitle}</p> : null}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="pg-icon-btn"
            aria-label="Close panel"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="pg-drawer-body">{children}</div>
        {footer ? <div className="pg-drawer-foot">{footer}</div> : null}
      </aside>
    </div>
  );
}
