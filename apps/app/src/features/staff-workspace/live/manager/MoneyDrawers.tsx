/** @file Recording money in or out, and one record in a panel: approve, reject or take it back. */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getCurrencySymbol,
  type CashExpenseDto,
  type FinanceMovementDto,
} from '@repo/shared';
import { record, text } from '@repo/ui/api/contracts';
import {
  Button,
  ChoiceField,
  Facts,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  SelectField,
  Status,
  TextField,
  type Tone,
} from '@repo/ui/kit';
import { formatMoney, isAmount, scaled } from '../../../api/decimal';
import { parseExpense, parseIncome } from '../../../api/operations';
import { parseMembership, whenExactly } from '../common';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { ReasonDialog } from '../ReasonDialog';
import { categoryName } from '../reception/CashOutDrawer';
import { incomeName, moneyText } from './model';

const parseLimit = (value: unknown): string =>
  text(record(record(value).thresholds).expenseApprovalAmount);

export function RecordMoneyDrawer({
  context,
  direction,
  currency,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  direction: 'in' | 'out';
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const formId = useId();
  const incoming = direction === 'in';
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [method, setMethod] = useState('CASH');
  const [reason, setReason] = useState('');
  const [party, setParty] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  const limit = useResource(
    context,
    '/api/v1/tenants/current/settings',
    parseLimit,
    !incoming && can(context.session, 'settings:read')
  );
  const money = (value: string) => formatMoney(value, currency);
  const value = amount.trim();
  const problems = {
    amount: isAmount(value) ? null : `Enter an amount above ${money('0')}, without commas`,
    category: category ? null : incoming ? 'Choose where it came from' : 'Choose a category',
    reason: reason.trim() ? null : 'Say what it was for',
  };
  const short = errorCode === 'DRAWER_INSUFFICIENT';

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean)) return;
    const body = {
      departmentId: context.session.departmentId,
      category,
      method,
      amount: value,
      reason: reason.trim(),
    };
    if (incoming) {
      const saved = await submit(
        '/api/v1/finances/income',
        { ...body, ...(party.trim() ? { payer: party.trim() } : {}) },
        parseIncome
      );
      if (!saved) return;
      toast.success(`${money(saved.amount)} in, recorded`);
    } else {
      const saved = await submit(
        '/api/v1/expenses',
        { ...body, ...(party.trim() ? { payee: party.trim() } : {}) },
        parseExpense
      );
      if (!saved) return;
      toast.success(
        saved.status === 'PENDING_APPROVAL'
          ? `${money(saved.amount)} recorded, waiting for approval`
          : `${money(saved.amount)} out, recorded`
      );
    }
    onSaved();
  };

  return (
    <Modal
      open
      placement="side"
      title={incoming ? 'Record money in' : 'Record money out'}
      description={
        incoming
          ? 'For income that is not an order or a repayment. Reception records those.'
          : 'For spending that is not a supplier delivery.'
      }
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            {incoming ? 'Save money in' : 'Save money out'}
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <MoneyField
          label="Amount"
          symbol={getCurrencySymbol(currency)}
          value={amount}
          onChange={setAmount}
          error={(checked ? problems.amount : null) ?? (short ? error : null)}
        />
        <SelectField
          label={incoming ? 'Where it came from' : 'Category'}
          placeholder="Choose one"
          value={category}
          onChange={setCategory}
          options={
            incoming
              ? INCOME_CATEGORIES.map((c) => ({ value: c, label: incomeName(c) }))
              : EXPENSE_CATEGORIES.map((c) => ({ value: c, label: categoryName(c) }))
          }
          error={checked ? problems.category : null}
        />
        <ChoiceField
          label="Method"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'CASH', label: 'Cash' },
            { value: 'TRANSFER', label: 'Bank transfer' },
          ]}
        />
        <TextField
          label="Reason"
          maxLength={500}
          placeholder={
            incoming ? 'For example: 40 empty flour sacks' : 'For example: diesel for the generator'
          }
          value={reason}
          onChange={setReason}
          error={checked ? problems.reason : null}
        />
        <TextField
          label={incoming ? 'Received from' : 'Paid to'}
          optional
          maxLength={160}
          value={party}
          onChange={setParty}
        />
        {limit.data !== null && (
          <p className="cd-hint">
            {scaled(limit.data) === 0n
              ? 'Someone else has to approve this before it counts.'
              : `Over ${money(limit.data)} needs approval from someone else.`}
          </p>
        )}
        {error && !short && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

const STATUS: Record<FinanceMovementDto['status'], { text: string; tone: Tone } | null> = {
  PENDING_APPROVAL: { text: 'Needs approval', tone: 'waiting' },
  REJECTED: { text: 'Rejected', tone: 'problem' },
  REVERSED: { text: 'Taken back', tone: 'neutral' },
  APPROVED: null,
};
export function MoneyStatus({
  row,
}: {
  row: Pick<FinanceMovementDto, 'status' | 'awaitingReceipt'>;
}): React.ReactElement | null {
  const status = row.awaitingReceipt
    ? { text: 'Not confirmed yet', tone: 'waiting' as const }
    : STATUS[row.status];
  return status && <Status tone={status.tone}>{status.text}</Status>;
}

/** Spending from the approvals list, as the row it has in Finances. */
export const asMovement = (expense: CashExpenseDto): FinanceMovementDto => ({
  id: expense.id,
  source: 'SPENDING',
  amount: `-${expense.amount}`,
  currency: expense.currency,
  method: expense.method,
  number: expense.number,
  orderId: null,
  customerName: null,
  category: expense.category,
  reason: expense.reason,
  reversalReason: null,
  party: expense.payee,
  bankReference: expense.reference,
  departmentName: '',
  recordedByMembershipId: expense.createdByMembershipId,
  recordedByName: expense.createdByName ?? 'Staff',
  status: expense.status,
  version: expense.version,
  reversal: false,
  reversible: false,
  awaitingReceipt: false,
  at: expense.createdAt,
});

export function MoneyDrawer({
  context,
  row,
  onClose,
  onChanged,
}: {
  context: LiveContext;
  row: FinanceMovementDto;
  onClose: () => void;
  onChanged: () => void;
}): React.ReactElement {
  const me = useResource(context, '/api/v1/me', parseMembership);
  const approve = useSubmit(context);
  const reject = useSubmit(context);
  const reverse = useSubmit(context);
  const [asking, setAsking] = useState<'reject' | 'reverse' | null>(null);
  const online = useOnline();
  const amount = formatMoney(row.amount.replace('-', ''), row.currency);
  const { title } = moneyText(row);
  const income = row.source === 'INCOME';
  const pending = row.status === 'PENDING_APPROVAL' && !row.reversal;
  const mine = me.data !== null && me.data === row.recordedByMembershipId;
  const decides = pending && !mine && me.settled && can(context.session, 'expenses:approve');
  const undoes = row.reversible && can(context.session, 'ledger:reverse');
  const decide = async (decision: 'approve' | 'reject', note?: string) => {
    const saved = await (decision === 'approve' ? approve : reject).submit(
      `/api/v1/expenses/${row.id}/${decision}`,
      { expectedVersion: row.version, ...(note ? { note } : {}) },
      parseExpense
    );
    if (!saved) return;
    toast.success(decision === 'approve' ? `${amount} approved` : `${amount} rejected`);
    onChanged();
  };

  if (asking === 'reject')
    return (
      <ReasonDialog
        title={`Reject ${amount}?`}
        message={`${row.recordedByName} sees your reason. The money is not taken off.`}
        placeholder="For example: get a cheaper quote first"
        confirmLabel="Reject"
        keepLabel="Back"
        busy={reject.busy}
        error={reject.error}
        onClose={() => setAsking(null)}
        onConfirm={(note) => void decide('reject', note)}
      />
    );
  if (asking === 'reverse')
    return (
      <ReasonDialog
        title={`Take back ${row.number ?? amount}?`}
        message="A second record cancels this one out. Both stay in the records."
        placeholder="For example: recorded twice"
        confirmLabel="Take it back"
        keepLabel="Keep it"
        busy={reverse.busy}
        error={reverse.error}
        onClose={() => setAsking(null)}
        onConfirm={async (reason) => {
          const saved = await reverse.submit(
            income
              ? `/api/v1/finances/income/${row.id}/reverse`
              : `/api/v1/expenses/${row.id}/reverse`,
            { reason },
            (value) => (income ? parseIncome(value) : parseExpense(value))
          );
          if (!saved) return;
          toast.success(`${row.number ?? amount} taken back`);
          onChanged();
        }}
      />
    );
  return (
    <Modal
      open
      placement="side"
      title={title}
      description={[row.number, whenExactly(row.at)].filter(Boolean).join(', ')}
      busy={approve.busy}
      onClose={onClose}
      footer={
        decides ? (
          <ModalFooter>
            <Button disabled={approve.busy} onClick={() => setAsking('reject')}>
              Reject
            </Button>
            <Button
              tone="primary"
              busy={approve.busy}
              disabled={!online}
              onClick={() => void decide('approve')}
            >
              Approve {amount}
            </Button>
          </ModalFooter>
        ) : (
          undoes && (
            <ModalFooter>
              <Button onClick={() => setAsking('reverse')}>Take it back</Button>
            </ModalFooter>
          )
        )
      }
    >
      <Facts
        items={[
          { label: 'Amount', value: amount },
          ...(MoneyStatus({ row }) ? [{ label: 'Status', value: <MoneyStatus row={row} /> }] : []),
          ...(row.category && row.source !== 'HANDOVER'
            ? [
                {
                  label: income ? 'Where it came from' : 'Category',
                  value: income ? incomeName(row.category) : categoryName(row.category),
                },
              ]
            : []),
          { label: 'Method', value: row.method === 'CASH' ? 'Cash' : 'Bank transfer' },
          ...(row.bankReference ? [{ label: 'Reference', value: row.bankReference }] : []),
          {
            label: pending ? 'Asked by' : 'Recorded by',
            value: mine ? 'You' : row.recordedByName,
          },
          ...(row.departmentName ? [{ label: 'Department', value: row.departmentName }] : []),
          ...(row.party
            ? [
                {
                  label: income
                    ? 'Received from'
                    : row.source === 'HANDOVER'
                      ? 'Given to'
                      : 'Paid to',
                  value: row.party,
                },
              ]
            : []),
          ...(row.customerName ? [{ label: 'Customer', value: row.customerName }] : []),
          ...(row.reason ? [{ label: 'Reason', value: row.reason }] : []),
          ...(row.reversalReason
            ? [{ label: 'Why it was taken back', value: row.reversalReason }]
            : []),
        ]}
      />
      {pending && mine && (
        <p className="cd-hint">
          You recorded this, so someone else has to approve it. The owner can see it.
        </p>
      )}
      {approve.error && <Notice tone="problem" title={approve.error} />}
    </Modal>
  );
}
