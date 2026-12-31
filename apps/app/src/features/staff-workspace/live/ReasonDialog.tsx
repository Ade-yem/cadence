/** @file Asks why before something is taken back. The record stays; the reason stays with it. */
import React, { useId, useState } from 'react';
import { Button, Modal, ModalFooter, Notice, TextField } from '@repo/ui/kit';
import { useOnline } from './kit-hooks';

export function ReasonDialog({
  title,
  message,
  placeholder,
  confirmLabel,
  keepLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  placeholder: string;
  confirmLabel: string;
  keepLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}): React.ReactElement {
  const formId = useId();
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const online = useOnline();
  return (
    <Modal
      open
      size="sm"
      title={title}
      description={message}
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            {keepLabel}
          </Button>
          <Button type="submit" form={formId} tone="danger" busy={busy} disabled={!online}>
            {confirmLabel}
          </Button>
        </ModalFooter>
      }
    >
      <form
        id={formId}
        className="cd-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (reason.trim()) onConfirm(reason.trim());
        }}
      >
        <TextField
          label="Reason"
          placeholder={placeholder}
          maxLength={500}
          value={reason}
          onChange={setReason}
          error={checked && !reason.trim() ? 'Say why' : null}
        />
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}
