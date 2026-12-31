/**
 * @file Reception payment entry: any mix of cash, bank transfer and credit against one order.
 */
import React, { useState } from 'react';
import { getCurrencySymbol, type OrderDto, type TenderType } from '@repo/shared';
import { Button, CheckField, Facts, MoneyField, Notice, TextField } from '@repo/ui/kit';
import { formatMoney, isAmount, scaled, unscaled } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import { toRecord } from './model';

/** The amount typed for each way of paying; a missing key means it is not ticked. */
export type Tenders = Partial<Record<TenderType, string>>;
const WAYS: readonly { type: TenderType; label: string }[] = [
  { type: 'CASH', label: 'Cash' },
  { type: 'TRANSFER', label: 'Bank transfer' },
  { type: 'DEBT', label: 'On credit' },
];

const plain = (value: bigint) => unscaled(value).replace(/\.?0+$/, '') || '0';

/** What goes on the wire, or what is wrong and beside which field. */
export function readTenders(
  tenders: Tenders,
  reference: string,
  due: bigint,
  format: (amount: string) => string
):
  | { tenders: { tenderType: TenderType; amount: string; bankReference?: string }[] }
  | { errors: Partial<Record<TenderType | 'reference' | 'form', string>> } {
  const errors: Partial<Record<TenderType | 'reference' | 'form', string>> = {};
  const ready = [];
  let entered = 0n;
  for (const { type } of WAYS) {
    const amount = tenders[type]?.trim();
    if (amount === undefined) continue;
    if (!isAmount(amount)) {
      errors[type] = 'Enter an amount above zero, without commas';
      continue;
    }
    entered += scaled(amount);
    ready.push({
      tenderType: type,
      amount,
      ...(type === 'TRANSFER' ? { bankReference: reference.trim() } : {}),
    });
  }
  if (tenders.TRANSFER !== undefined && !reference.trim())
    errors.reference = 'Enter the reference from the bank alert';
  if (!Object.keys(errors).length && !ready.length) errors.form = 'Choose how they are paying.';
  if (entered > due)
    errors.form = `This is ${format(unscaled(entered - due))} more than is left to pay.`;
  return Object.keys(errors).length ? { errors } : { tenders: ready };
}

export function PaymentForm({
  context,
  order,
  creditHint,
  onSaved,
}: {
  context: LiveContext;
  order: OrderDto;
  /** Where the customer's credit stands. Left out when the order cannot go on credit. */
  creditHint?: string;
  onSaved: (order: OrderDto) => void;
}): React.ReactElement {
  const due = scaled(toRecord(order));
  const [tenders, setTenders] = useState<Tenders>({ CASH: plain(due) });
  const [reference, setReference] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  const money = (amount: string) => formatMoney(amount, order.currency);
  const entered = Object.values(tenders).reduce(
    (sum, amount) => sum + (isAmount(amount.trim()) ? scaled(amount.trim()) : 0n),
    0n
  );
  const left = due > entered ? due - entered : 0n;
  const read = readTenders(tenders, reference, due, money);
  const errors = checked && 'errors' in read ? read.errors : {};
  const overLimit = errorCode === 'CREDIT_CEILING_EXCEEDED';

  /** A newly ticked way of paying starts with whatever the others leave. */
  const toggle = (type: TenderType, on: boolean) =>
    setTenders((now) => {
      const next = { ...now };
      if (on) next[type] = left > 0n ? plain(left) : '';
      else delete next[type];
      return next;
    });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if ('errors' in read) return;
    const updated = await submit(
      `/api/v1/orders/${order.id}/payments`,
      { tenders: read.tenders },
      parseOrder
    );
    if (updated) onSaved(updated);
  };

  return (
    <form onSubmit={save} className="cd-form" aria-label={`Payment for ${order.number}`} noValidate>
      <div>
        {WAYS.filter(({ type }) => type !== 'DEBT' || creditHint !== undefined).map(
          ({ type, label }) => (
            <CheckField
              key={type}
              label={label}
              hint={type === 'DEBT' ? creditHint : undefined}
              checked={tenders[type] !== undefined}
              onChange={(on) => toggle(type, on)}
            />
          )
        )}
      </div>
      {WAYS.map(
        ({ type, label }) =>
          tenders[type] !== undefined && (
            <React.Fragment key={type}>
              <MoneyField
                label={`${label} amount`}
                symbol={getCurrencySymbol(order.currency)}
                value={tenders[type]}
                onChange={(amount) => setTenders((now) => ({ ...now, [type]: amount }))}
                error={errors[type] ?? (type === 'DEBT' && overLimit ? error : null)}
              />
              {type === 'TRANSFER' && (
                <TextField
                  label="Transfer reference"
                  value={reference}
                  maxLength={100}
                  onChange={setReference}
                  error={errors.reference}
                />
              )}
            </React.Fragment>
          )
      )}
      <Facts
        items={[
          { label: 'To pay', value: money(unscaled(due)) },
          { label: 'Still to record', value: money(unscaled(left)), total: true },
        ]}
      />
      {errors.form && (
        <p role="alert" className="cd-error">
          {errors.form}
        </p>
      )}
      {error && !overLimit && <Notice tone="problem" title={error} />}
      <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
        {entered > 0n && left > 0n ? 'Save part payment' : 'Save payment'}
      </Button>
    </form>
  );
}
