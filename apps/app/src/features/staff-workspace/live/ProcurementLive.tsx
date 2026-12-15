/**
 * @file Store workspace: record deliveries and review the receiving ledger.
 */
import React, { useCallback, useState } from 'react';
import { isAmount, isQuantity, formatMoney, formatQuantity } from '../../api/decimal';
import { parseReceipt } from '../../api/operations';
import type { CatalogItem, ApiSupplier } from '../../api/contracts';
import { StaffHeading } from '../StaffPages';
import { Confirmation, Field, ListState, Problem, ReasonDialog, SubmitButton } from './kit';
import { can, useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

interface Line {
  itemId: string;
  quantity: string;
  unitCost: string;
}
interface Draft {
  supplierId: string;
  supplierReference: string;
  receivedOn: string;
  notes: string;
  lines: Line[];
}

const today = () => new Date().toLocaleDateString('en-CA');
const emptyLine = (): Line => ({ itemId: '', quantity: '', unitCost: '' });
const emptyDraft = (): Draft => ({
  supplierId: '',
  supplierReference: '',
  receivedOn: today(),
  notes: '',
  lines: [emptyLine()],
});

const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    [d.supplierId, d.supplierReference, d.receivedOn, d.notes].every(
      (v) => typeof v === 'string'
    ) &&
    Array.isArray(d.lines) &&
    d.lines.length > 0 &&
    d.lines.every((l) => [l?.itemId, l?.quantity, l?.unitCost].every((v) => typeof v === 'string'))
  );
};

function validate(draft: Draft, items: CatalogItem[]): string | null {
  if (!draft.supplierId) return 'Choose a supplier.';
  if (!draft.supplierReference.trim()) return "Enter the supplier's reference.";
  if (!draft.receivedOn) return 'Choose the date received.';
  const chosen = new Set<string>();
  for (const [i, line] of draft.lines.entries()) {
    const item = items.find((x) => x.id === line.itemId);
    if (!item) return `Choose the material on line ${i + 1}.`;
    if (chosen.has(item.id)) return `${item.name} appears on two lines. Enter each material once.`;
    chosen.add(item.id);
    if (!isQuantity(line.quantity.trim(), item.uom))
      return item.uom === 'EACH'
        ? `Enter a whole number of ${item.name}.`
        : `Enter a quantity of ${item.name} above zero, with at most 4 decimal places.`;
    if (!isAmount(line.unitCost.trim(), { allowZero: true }))
      return `Enter the unit cost of ${item.name}, with at most 4 decimal places.`;
  }
  return null;
}

export function ReceiptForm({
  context,
  items,
  suppliers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  suppliers: ApiSupplier[];
}): React.ReactElement {
  const { session } = context;
  const [draft, setDraft, clear] = useDraft(session, 'receipt', emptyDraft, isDraft);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);

  const set = (key: keyof Omit<Draft, 'lines'>) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setLine = (index: number, key: keyof Line, value: string) =>
    setDraft((d) => ({
      ...d,
      lines: d.lines.map((l, i) => (i === index ? { ...l, [key]: value } : l)),
    }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const problem = validate(draft, items);
    if (problem) return setError(problem);
    const receipt = await submit(
      '/api/v1/procurement/receipts',
      {
        supplierId: draft.supplierId,
        departmentId: session.departmentId,
        supplierReference: draft.supplierReference.trim(),
        receivedOn: draft.receivedOn,
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
        lines: draft.lines.map((l) => ({
          itemId: l.itemId,
          quantity: l.quantity.trim(),
          unitCost: l.unitCost.trim(),
        })),
      },
      parseReceipt
    );
    if (!receipt) return;
    clear();
    setSaved(
      `Delivery ${receipt.number} recorded: ${formatMoney(receipt.totalAmount, receipt.currency)}.`
    );
  };

  return (
    <>
      <StaffHeading
        title="Record a delivery"
        description="Raw materials received into this store."
      />
      <Confirmation message={saved} />
      <form className="sw-panel sw-detail" onSubmit={onSubmit} noValidate>
        <Field label="Supplier">
          {(id) => (
            <select
              id={id}
              value={draft.supplierId}
              onChange={(e) => set('supplierId')(e.target.value)}
            >
              <option value="">Choose a supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Supplier reference">
          {(id) => (
            <input
              id={id}
              maxLength={100}
              value={draft.supplierReference}
              onChange={(e) => set('supplierReference')(e.target.value)}
            />
          )}
        </Field>
        <Field label="Date received">
          {(id) => (
            <input
              id={id}
              type="date"
              value={draft.receivedOn}
              onChange={(e) => set('receivedOn')(e.target.value)}
            />
          )}
        </Field>

        {draft.lines.map((line, index) => {
          const uom = items.find((x) => x.id === line.itemId)?.uom;
          return (
            <fieldset key={index} className="sw-form-fields">
              <legend>Line {index + 1}</legend>
              <Field label={`Material ${index + 1}`}>
                {(id) => (
                  <select
                    id={id}
                    value={line.itemId}
                    onChange={(e) => setLine(index, 'itemId', e.target.value)}
                  >
                    <option value="">Choose a material</option>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.uom})
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={`Quantity ${index + 1}${uom ? ` (${uom})` : ''}`}>
                {(id) => (
                  <input
                    id={id}
                    inputMode={uom === 'EACH' ? 'numeric' : 'decimal'}
                    value={line.quantity}
                    onChange={(e) => setLine(index, 'quantity', e.target.value)}
                  />
                )}
              </Field>
              <Field label={`Unit cost ${index + 1}`}>
                {(id) => (
                  <input
                    id={id}
                    inputMode="decimal"
                    value={line.unitCost}
                    onChange={(e) => setLine(index, 'unitCost', e.target.value)}
                  />
                )}
              </Field>
              {draft.lines.length > 1 && (
                <button
                  type="button"
                  className="sw-quiet"
                  onClick={() =>
                    setDraft((d) => ({ ...d, lines: d.lines.filter((_, i) => i !== index) }))
                  }
                >
                  Remove line {index + 1}
                </button>
              )}
            </fieldset>
          );
        })}
        <button
          type="button"
          className="sw-quiet"
          onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, emptyLine()] }))}
        >
          Add line
        </button>
        <Field label="Notes (optional)">
          {(id) => (
            <textarea
              id={id}
              maxLength={500}
              value={draft.notes}
              onChange={(e) => set('notes')(e.target.value)}
            />
          )}
        </Field>
        <Problem message={error} />
        <SubmitButton busy={busy} online={online}>
          Record delivery
        </SubmitButton>
      </form>
    </>
  );
}

export function ReceiptLedger({
  context,
  items,
  suppliers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  suppliers: ApiSupplier[];
}): React.ReactElement {
  const list = useList(context, '/api/v1/procurement/receipts', parseReceipt);
  const { submit, busy, error } = useSubmit(context);
  const [reversing, setReversing] = useState<{ id: string; number: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const cancel = useCallback(() => setReversing(null), []);

  const reverse = async (reason: string) => {
    if (!reversing) return;
    const result = await submit(
      `/api/v1/procurement/receipts/${reversing.id}/reverse`,
      { reason },
      parseReceipt
    );
    setReversing(null);
    if (!result) return;
    setSaved(`Reversal ${result.number} recorded.`);
    list.reload();
  };

  return (
    <>
      <StaffHeading
        title="Receiving ledger"
        description="Posted deliveries. Mistakes are reversed, never deleted."
      />
      <Confirmation message={saved} />
      <Problem message={error} />
      {reversing && (
        <ReasonDialog
          title={`Reverse ${reversing.number}`}
          confirmLabel="Confirm reversal"
          busy={busy}
          onConfirm={reverse}
          onCancel={cancel}
        />
      )}
      <ListState list={list} empty="No deliveries have been recorded yet.">
        <section className="sw-panel sw-table-scroll">
          <table className="sw-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Received</th>
                <th>Supplier</th>
                <th>Materials</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows?.map((receipt) => (
                <tr key={receipt.id}>
                  <td>{receipt.number}</td>
                  <td>{receipt.receivedOn}</td>
                  <td>{suppliers.find((s) => s.id === receipt.supplierId)?.name ?? 'Supplier'}</td>
                  <td>
                    {receipt.lines.map((line) => {
                      const item = items.find((x) => x.id === line.itemId);
                      return (
                        <div key={line.id}>
                          {formatQuantity(line.quantity)} {item?.uom} {item?.name ?? 'Material'}
                        </div>
                      );
                    })}
                  </td>
                  <td>{formatMoney(receipt.totalAmount, receipt.currency)}</td>
                  <td>
                    {receipt.reversesReceiptId
                      ? 'Reversal'
                      : receipt.status === 'REVERSED'
                        ? 'Reversed'
                        : 'Posted'}
                    {can(context.session, 'ledger:reverse') &&
                      receipt.status === 'POSTED' &&
                      !receipt.reversesReceiptId && (
                        <button
                          className="sw-quiet"
                          aria-label={`Reverse ${receipt.number}`}
                          onClick={() => setReversing(receipt)}
                        >
                          Reverse
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </ListState>
    </>
  );
}
