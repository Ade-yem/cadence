/**
 * @file The one modal for every app. It owns the frame: backdrop, panel, header, close button, a
 * scrolling body and an optional footer. Callers pass their content as children and know nothing
 * about focus, scrolling or stacking.
 */

import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { isTopModal, popModal, pushModal } from './modal-stack.js';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
/** `left` is the phone menu: it covers most of the width and leaves the page visible beside it. */
export type ModalPlacement = 'center' | 'side' | 'left';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: ModalSize;
  placement?: ModalPlacement;
  /** Content below the body. Stays in view while the body scrolls. */
  footer?: React.ReactNode;
  /** When false, Escape and the backdrop do nothing. The close button still works. */
  dismissible?: boolean;
  /** While true (for example saving), nothing can close the modal. */
  busy?: boolean;
  /** Receives focus on open. Defaults to the first control in the body. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

const SIZE_CLASS: Record<ModalSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-3xl',
  xl: 'sm:max-w-5xl',
};

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function tabbables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true'
  );
}

/**
 * @description Accessible modal dialog rendered in a portal. Centre panels become bottom sheets
 * and side panels become full-screen below 640 px.
 * @param {ModalProps} props - Open state, title and the content to wrap.
 * @returns {React.ReactPortal | null} The dialog, or nothing when closed.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  placement = 'center',
  footer,
  dismissible = true,
  busy = false,
  initialFocusRef,
  children,
}: ModalProps): React.ReactPortal | null {
  const titleId = useId();
  const descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const latest = useRef({ onClose, dismissible, busy });
  latest.current = { onClose, dismissible, busy };

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = pushModal();

    const first =
      initialFocusRef?.current ??
      (body.current ? tabbables(body.current)[0] : undefined) ??
      closeButton.current ??
      panel.current;
    first?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopModal(id)) return;
      if (event.key === 'Escape') {
        const { dismissible: canDismiss, busy: isBusy, onClose: close } = latest.current;
        if (canDismiss && !isBusy) {
          event.stopPropagation();
          close();
        }
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const items = tabbables(panel.current);
      if (items.length === 0) {
        event.preventDefault();
        panel.current.focus();
        return;
      }
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || active === panel.current)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && active === lastItem) {
        event.preventDefault();
        firstItem.focus();
      } else if (!panel.current.contains(active)) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      popModal(id);
      if (opener?.isConnected) opener.focus();
    };
    // Focus is chosen once per open. Later prop changes must not steal it.
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const side = placement === 'side';
  const left = placement === 'left';
  const layout = left
    ? 'justify-start sm:p-0'
    : side
      ? 'sm:justify-end sm:items-stretch'
      : 'items-end sm:items-center sm:justify-center';
  const panelShape = left
    ? 'h-full w-[90vw] max-w-sm anim-modal-left'
    : side
      ? 'h-full w-full sm:max-w-md sm:rounded-l-xl anim-modal-side'
      : `max-h-[90dvh] w-full rounded-t-xl sm:rounded-xl ${SIZE_CLASS[size]} anim-modal-sheet sm:anim-modal-in`;

  return createPortal(
    <div
      className={`anim-modal-fade fixed inset-0 z-(--z-modal) flex bg-(--cd-scrim) font-sans sm:p-gutter-md ${layout}`}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (dismissible && !busy) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        aria-busy={busy || undefined}
        tabIndex={-1}
        data-size={size}
        data-placement={placement}
        className={`flex min-h-0 flex-col border border-outline-variant bg-surface-container-lowest text-on-surface shadow-(--cd-shadow-overlay) outline-none ${panelShape}`}
      >
        <header className="flex items-start justify-between gap-gutter-md border-b border-outline-variant px-gutter-lg py-gutter-md">
          <div className="min-w-0 space-y-gutter-xs">
            <h2 id={titleId} className="text-headline-md">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="text-body-md text-on-surface-variant">
                {description}
              </p>
            )}
          </div>
          <button
            ref={closeButton}
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
            className="shrink-0 rounded-md p-gutter-xs text-on-surface-variant transition-colors duration-(--duration-state-change) hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div
          ref={body}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-gutter-lg py-gutter-md"
        >
          {children}
        </div>
        {footer && (
          <footer className="border-t border-outline-variant px-gutter-lg py-gutter-md">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}

/** @description A titled block inside a modal body. */
export function ModalSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-gutter-sm py-gutter-sm">
      <h3 id={id} className="text-label-md uppercase tracking-wide text-on-surface-variant">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** @description Label and value pairs in a responsive two-column list. */
export function ModalFacts({
  items,
}: {
  items: readonly { label: string; value: React.ReactNode }[];
}): React.ReactElement {
  return (
    <dl className="grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-sm sm:grid-cols-2">
      {items.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-label-md text-on-surface-variant">{label}</dt>
          <dd className="break-words text-body-md">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** @description Right-aligned action row for the `footer` prop. */
export function ModalFooter({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="flex flex-wrap justify-end gap-gutter-sm">{children}</div>;
}
