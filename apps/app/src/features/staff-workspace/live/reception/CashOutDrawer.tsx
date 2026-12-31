/** @file Cash leaving the drawer: spent on something, or handed to a named person. */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  EXPENSE_CATEGORIES,
  getCurrencySymbol,
  type CashExpenseDto,
  type ShiftCashDto,
} from '@repo/shared';
import {
  Button,
  ChoiceField,
  Facts,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  SelectField,
  TextField,
} from '@repo/ui/kit';
import { formatMoney, isAmount, scaled, unscaled } from '../../../api/decimal';
import { parseCashRecipients, parseExpense } from '../../../api/operations';
import { useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';

const SOMEONE_ELSE = 'other';
export const categoryName = (category: string): string =>
  category.charAt(0) + category.slice(1).toLowerCase();

export function CashOutDrawer({
  context,
  cash,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  cash: ShiftCashDto;
  onClose: () => void;
  onSaved: (record: CashExpenseDto) => void;
}): React.ReactElement {
  const formId = useId();
  const { departmentId } = context.session;
  const [kind, setKind] = useState('SPENDING');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [payee, setPayee] = useState('');
  const [recipient, setRecipient] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  const giving = kind === 'HANDOVER';
  const people = useResource(
    context,
    `/api/v1/expenses/recipients?departmentId=${departmentId}`,
    parseCashRecipients,
    giving
  );
  const money = (value: string) => formatMoney(value, cash.currency);
  const value = amount.trim();
  const valid = isAmount(value);
  const tooMuch = valid && scaled(value) > scaled(cash.expected);
  const named = giving && recipient !== SOMEONE_ELSE;
  const errors = {
    amount: !valid
      ? 'Enter an amount above zero, without commas'
      : tooMuch
        ? `The drawer has ${money(cash.expected)}`
        : null,
    category: giving || category ? null : 'Choose a category',
    recipient: !giving || recipient ? null : 'Choose who took the cash',
    payee: named || payee.trim() ? null : giving ? 'Enter who took the cash' : 'Enter who was paid',
    reason: giving || reason.trim() ? null : 'Say what it was for',
  };
  const limit = scaled(cash.approvalLimit);
  const waits = !giving && (limit === 0n || (valid && scaled(value) > limit));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(errors).some(Boolean)) return;
    const saved = await submit(
      '/api/v1/expenses',
      {
        departmentId,
        kind,
        category: giving ? 'OTHER' : category,
        amount: value,
        reason: reason.trim() || 'Cash handed over',
        ...(named ? { recipientMembershipId: recipient } : { payee: payee.trim() }),
      },
      parseExpense
    );
    if (!saved) return;
    toast.success(
      saved.status === 'PENDING_APPROVAL'
        ? `${money(saved.amount)} recorded, waiting for approval`
        : `${money(saved.amount)} taken out of the drawer`
    );
    onSaved(saved);
  };

  return (
    <Modal
      open
      placement="side"
      title="Record cash taken out"
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            Save
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <ChoiceField
          label="What is it for?"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'SPENDING', label: 'Spending' },
            { value: 'HANDOVER', label: 'Give to someone' },
          ]}
        />
        <MoneyField
          label="Amount"
          symbol={getCurrencySymbol(cash.currency)}
          value={amount}
          onChange={setAmount}
          error={
            (tooMuch || checked ? errors.amount : null) ??
            (errorCode === 'DRAWER_INSUFFICIENT' ? error : null)
          }
        />
        {giving ? (
          <>
            <SelectField
              label="Given to"
              placeholder="Choose who took it"
              value={recipient}
              onChange={setRecipient}
              hint={
                people.error
                  ? 'The staff list did not load. Choose “Someone else” and type their name.'
                  : named && recipient
                    ? 'They are asked to confirm they received it.'
                    : undefined
              }
              error={checked ? errors.recipient : null}
              options={[
                ...(people.data ?? []).map((p) => ({
                  value: p.membershipId,
                  label: `${p.displayName}, ${p.roleName}`,
                })),
                { value: SOMEONE_ELSE, label: 'Someone else' },
              ]}
            />
            {recipient === SOMEONE_ELSE && (
              <TextField
                label="Their name"
                value={payee}
                maxLength={160}
                onChange={setPayee}
                error={checked ? errors.payee : null}
              />
            )}
            <TextField
              label="Reason"
              optional
              value={reason}
              maxLength={500}
              onChange={setReason}
              placeholder="For example: to bank"
            />
          </>
        ) : (
          <>
            <SelectField
              label="Category"
              placeholder="Choose a category"
              value={category}
              onChange={setCategory}
              error={checked ? errors.category : null}
              options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: categoryName(c) }))}
            />
            <TextField
              label="What it was for"
              value={reason}
              maxLength={500}
              onChange={setReason}
              placeholder="For example: diesel for the generator"
              error={checked ? errors.reason : null}
            />
            <TextField
              label="Paid to"
              value={payee}
              maxLength={160}
              onChange={setPayee}
              error={checked ? errors.payee : null}
            />
          </>
        )}
        <Facts
          items={[
            { label: 'In the drawer now', value: money(cash.expected) },
            {
              label: waits ? 'After approval' : 'After this',
              value:
                valid && !tooMuch ? money(unscaled(scaled(cash.expected) - scaled(value))) : '–',
              total: true,
            },
          ]}
        />
        {!giving && (
          <p className="cd-hint">
            {limit === 0n
              ? 'A manager approves spending before it comes off the drawer.'
              : `Amounts over ${money(cash.approvalLimit)} wait for a manager’s approval.`}
          </p>
        )}
        {error && errorCode !== 'DRAWER_INSUFFICIENT' && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}
