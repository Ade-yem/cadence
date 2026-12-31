/** @file Adds a customer account, from the directory or in the middle of taking an order. */
import React, { useId, useState } from 'react';
import { parseCustomer, type ApiCustomer } from '@repo/ui/api/contracts';
import { Button, Modal, ModalFooter, Notice, TextField } from '@repo/ui/kit';
import { useOnline, useSubmit, type LiveContext } from '../kit-hooks';

export const PHONE = /^\+?[0-9 ()-]{7,20}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AddCustomerDrawer({
  context,
  name: startName = '',
  onClose,
  onAdded,
}: {
  context: LiveContext;
  name?: string;
  onClose: () => void;
  onAdded: (customer: ApiCustomer) => void;
}): React.ReactElement {
  const formId = useId();
  const [name, setName] = useState(startName);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const problems = {
    name: name.trim() ? null : 'Enter the customer’s name',
    phone: !phone.trim() || PHONE.test(phone.trim()) ? null : 'Enter a full phone number',
    email: !email.trim() || EMAIL.test(email.trim()) ? null : 'Enter a full email address',
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean)) return;
    const created = await submit(
      '/api/v1/customers',
      {
        displayName: name.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
      },
      parseCustomer
    );
    if (!created) return;
    context.refreshData?.();
    onAdded(created);
  };

  return (
    <Modal
      open
      placement="side"
      title="Add customer"
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            Add customer
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <TextField
          label="Name"
          value={name}
          onChange={setName}
          maxLength={255}
          error={checked ? problems.name : null}
        />
        <TextField
          label="Phone"
          optional
          type="tel"
          value={phone}
          onChange={setPhone}
          error={checked ? problems.phone : null}
        />
        <TextField
          label="Email"
          optional
          type="email"
          value={email}
          onChange={setEmail}
          error={checked ? problems.email : null}
        />
        <p className="cd-hint">
          New customers start with the default credit limit. A manager can change it.
        </p>
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}
