/**
 * @file Reception payment entry: one or more cash or bank-transfer lines against an order.
 */
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { getCurrencySymbol, type OrderDto } from '@repo/shared';
import { formatMoney, isAmount, scaled, unscaled } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { useOnline, useSubmit, type LiveContext } from '../kit-hooks';

interface Row {
  id: number;
  method: 'CASH' | 'TRANSFER';
  amount: string;
  reference: string;
}

/** What each row becomes on the wire, or the first thing wrong with the rows. */
export function readPaymentRows(
  rows: readonly Row[],
  outstanding: bigint
):
  | { tenders: { tenderType: 'CASH' | 'TRANSFER'; amount: string; bankReference?: string }[] }
  | { problem: string } {
  let entered = 0n;
  const tenders = [];
  for (const row of rows) {
    const amount = row.amount.trim();
    if (!isAmount(amount))
      return { problem: 'Enter each amount as a number above zero, without commas.' };
    if (row.method === 'TRANSFER' && !row.reference.trim())
      return { problem: 'Enter a reference or note for each bank transfer.' };
    entered += scaled(amount);
    tenders.push({
      tenderType: row.method,
      amount,
      ...(row.method === 'TRANSFER' ? { bankReference: row.reference.trim() } : {}),
    });
  }
  if (entered > outstanding)
    return { problem: 'Reduce the entered amount to the balance available to record.' };
  return { tenders };
}

export function PaymentForm({
  context,
  order,
  onDone,
}: {
  context: LiveContext;
  order: OrderDto;
  onDone: (order: OrderDto) => void;
}): React.ReactElement {
  const outstanding = scaled(order.totalAmount) - scaled(order.paidAmount);
  const [rows, setRows] = useState<Row[]>([{ id: 1, method: 'CASH', amount: '', reference: '' }]);
  const [nextId, setNextId] = useState(2);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const entered = rows.reduce(
    (sum, row) => sum + (isAmount(row.amount.trim()) ? scaled(row.amount.trim()) : 0n),
    0n
  );
  const remaining = outstanding > entered ? outstanding - entered : 0n;

  const update = (id: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const read = readPaymentRows(rows, outstanding);
    if ('problem' in read) return setError(read.problem);
    const result = await submit(
      `/api/v1/orders/${order.id}/payments`,
      { tenders: read.tenders },
      parseOrder
    );
    if (result) onDone(result);
  };

  return (
    <form
      onSubmit={onSubmit}
      className="stack"
      aria-label={`Payment for ${order.number}`}
      noValidate
    >
      {rows.map((row, index) => (
        <fieldset key={row.id} className="payment-fields">
          <legend>Payment entry {index + 1}</legend>
          <div className="fields-inline">
            <label>
              Method
              <select
                value={row.method}
                onChange={(event) =>
                  update(row.id, { method: event.target.value as Row['method'] })
                }
              >
                <option value="CASH">Cash</option>
                <option value="TRANSFER">Bank transfer</option>
              </select>
            </label>
            <label>
              {row.method === 'CASH' ? 'Cash received' : 'Transfer amount'} (
              {getCurrencySymbol(order.currency)})
              <input
                inputMode="decimal"
                value={row.amount}
                onChange={(event) => update(row.id, { amount: event.target.value })}
              />
            </label>
          </div>
          {row.method === 'TRANSFER' && (
            <label>
              Transaction reference or note
              <input
                value={row.reference}
                maxLength={100}
                onChange={(event) => update(row.id, { reference: event.target.value })}
              />
            </label>
          )}
          {rows.length > 1 && (
            <button
              type="button"
              className="link-button"
              onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}
            >
              Remove payment {index + 1}
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        className="link-button"
        onClick={() => {
          setRows((current) => [
            ...current,
            { id: nextId, method: 'TRANSFER', amount: '', reference: '' },
          ]);
          setNextId(nextId + 1);
        }}
      >
        <Plus size={16} />
        Add payment method
      </button>
      <div className="total-line compact">
        <span>Balance still to record</span>
        <strong className="mono">{formatMoney(unscaled(remaining), order.currency)}</strong>
      </div>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      <button className="button primary wide" type="submit" disabled={busy || !online}>
        {busy
          ? 'Saving…'
          : entered > 0n && entered < outstanding
            ? 'Save partial payment'
            : 'Save payment'}
      </button>
    </form>
  );
}
