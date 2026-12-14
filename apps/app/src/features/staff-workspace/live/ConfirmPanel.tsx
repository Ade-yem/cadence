import React, { useEffect, useRef } from 'react';

/** An explicit second step before an action that moves stock or hands an order on. */
export function ConfirmPanel({
  title,
  confirmLabel,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirm.current?.focus();
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onCancel]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="sw-panel sw-detail">
      <h2>{title}</h2>
      {children}
      <button ref={confirm} type="button" className="sw-primary" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button type="button" className="sw-quiet" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
