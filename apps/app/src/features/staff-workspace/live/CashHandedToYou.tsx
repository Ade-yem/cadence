/**
 * @file Cash someone says they gave to the signed-in manager or owner. They count it, then confirm
 * they have it or say it never came.
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { getCurrencySymbol, type CashExpenseDto } from '@repo/shared';
import {
  Button,
  Facts,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  Panel,
  WorkList,
  type WorkItem,
} from '@repo/ui/kit';
import { formatMoney, isAmount, scaled } from '../../api/decimal';
import { parseExpense } from '../../api/operations';
import { useOnline, usePagedList, useSubmit, type LiveContext } from './kit-hooks';
import { whenExactly } from './common';

type Context = Pick<LiveContext, 'api' | 'scope'>;
const MINE = { awaitingMyReceipt: 'true' };

/** What is waiting for the signed-in person to confirm. */
export function useCashForMe(context: Context, enabled = true) {
  const list = usePagedList(context, '/api/v1/expenses', parseExpense, { params: MINE, enabled });
  return {
    ...list,
    waiting: (list.rows ?? []).filter((e) => e.kind === 'HANDOVER' && !e.receivedAt),
  };
}

const giver = (expense: CashExpenseDto) => expense.createdByName ?? 'Reception';

/** A waiting handover as a line of work. */
export const cashWork = (
  expense: CashExpenseDto,
  onOpen: (expense: CashExpenseDto) => void
): WorkItem => {
  const amount = formatMoney(expense.amount, expense.currency);
  return {
    id: expense.id,
    title: `Confirm ${amount} from ${giver(expense)}`,
    detail: `${expense.reason}, given to you ${whenExactly(expense.createdAt)}`,
    action: (
      <Button
        aria-label={`Confirm ${amount} from ${giver(expense)}`}
        onClick={() => onOpen(expense)}
      >
        Confirm
      </Button>
    ),
  };
};

export function ConfirmCashDrawer({
  context,
  expense,
  onClose,
  onDecided,
}: {
  context: Context;
  expense: CashExpenseDto;
  onClose: () => void;
  onDecided: () => void;
}): React.ReactElement {
  const formId = useId();
  const [counted, setCounted] = useState('');
  const [checked, setChecked] = useState(false);
  const confirm = useSubmit(context as LiveContext);
  const deny = useSubmit(context as LiveContext);
  const online = useOnline();
  const busy = confirm.busy || deny.busy;
  const amount = formatMoney(expense.amount, expense.currency);
  const value = counted.trim();
  const problem = !isAmount(value)
    ? 'Enter what you counted, without commas'
    : scaled(value) !== scaled(expense.amount)
      ? `${giver(expense)} recorded ${amount}. If the amount is wrong, press “I didn’t receive this” so they can record it again.`
      : null;
  const path = `/api/v1/expenses/${expense.id}`;
  const error = confirm.error ?? deny.error;
  return (
    <Modal
      open
      placement="side"
      title={`Confirm cash from ${giver(expense)}`}
      description={`They gave you this ${whenExactly(expense.createdAt)}`}
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button
            busy={deny.busy}
            disabled={busy || !online}
            onClick={async () => {
              if (!(await deny.submit(`${path}/deny-receipt`, {}, parseExpense))) return;
              toast.success(
                `Recorded as not received. ${amount} is back in ${giver(expense)}’s drawer.`
              );
              onDecided();
            }}
          >
            I didn’t receive this
          </Button>
          <Button
            type="submit"
            form={formId}
            tone="primary"
            busy={confirm.busy}
            disabled={busy || !online}
          >
            Confirm {amount}
          </Button>
        </ModalFooter>
      }
    >
      <form
        id={formId}
        className="cd-form"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setChecked(true);
          if (problem) return;
          if (!(await confirm.submit(`${path}/confirm-receipt`, {}, parseExpense))) return;
          toast.success(`You confirmed ${amount}`);
          onDecided();
        }}
      >
        <Facts
          items={[
            { label: 'Amount', value: amount },
            { label: 'Reason', value: expense.reason },
          ]}
        />
        <MoneyField
          label="Amount you counted"
          symbol={getCurrencySymbol(expense.currency)}
          value={counted}
          onChange={setCounted}
          error={checked ? problem : null}
        />
        <p className="cd-hint">
          This moves cash between people. It does not change income or spending.
        </p>
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function CashHandedToYou({
  context,
  onConfirmed,
}: {
  context: Context;
  onConfirmed?: () => void;
}): React.ReactElement | null {
  const list = useCashForMe(context);
  const [open, setOpen] = useState<CashExpenseDto | null>(null);
  if (list.error && !list.forbidden)
    return (
      <Notice
        tone="problem"
        title="Couldn’t check for cash handed to you"
        action={<Button onClick={list.reload}>Try again</Button>}
      />
    );
  if (!list.waiting.length) return null;
  return (
    <Panel title="Cash handed to you">
      <WorkList items={list.waiting.map((expense) => cashWork(expense, setOpen))} />
      {open && (
        <ConfirmCashDrawer
          context={context}
          expense={open}
          onClose={() => setOpen(null)}
          onDecided={() => {
            setOpen(null);
            list.reload();
            onConfirmed?.();
          }}
        />
      )}
    </Panel>
  );
}
