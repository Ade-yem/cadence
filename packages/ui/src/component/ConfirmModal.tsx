/**
 * @file Confirmation prompt built on Modal, for destructive or state-changing actions.
 */

import React from 'react';
import { Modal, ModalFooter } from './Modal.js';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` styles the confirm button as destructive. */
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * @description Small modal with a message, Cancel and Confirm. Cancel is focused first so a stray
 * Enter never confirms.
 * @param {ConfirmModalProps} props - Prompt text, tone and handlers.
 * @returns {React.ReactElement} The modal.
 */
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps): React.ReactElement {
  const cancel = React.useRef<HTMLButtonElement>(null);
  const confirmClass = tone === 'danger' ? 'bg-error text-on-error' : 'bg-primary text-on-primary';
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      busy={busy}
      initialFocusRef={cancel}
      footer={
        <ModalFooter>
          <button
            ref={cancel}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-md border border-outline-variant px-gutter-md py-gutter-sm text-body-md hover:bg-surface-container-low disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-md px-gutter-md py-gutter-sm text-body-md font-semibold disabled:opacity-50 ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </ModalFooter>
      }
    >
      <p className="text-body-md">{message}</p>
    </Modal>
  );
}
