/**
 * @file Production workspace: record batches and review them. Quantities only, never money.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { WASTE_REASONS, type ProductionOptionsDto, type WasteReason } from '@repo/shared';
import { formatQuantity, isQuantity } from '../../api/decimal';
import { parseBatch, parseProductionOptions } from '../../api/operations';
import { Plus, Trash2 } from 'lucide-react';
import { PageTitle, Rx, SearchField, SectionTitle, formatDate } from './reception/parts';
import { Confirmation, Field, ListState, Problem, SubmitButton } from './kit';
import { useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

interface Used {
  itemId: string;
  quantity: string;
}
interface Made extends Used {
  expectedQuantity: string;
}
interface Wasted extends Used {
  reason: WasteReason;
}
interface Draft {
  sourceDepartmentId: string;
  destinationDepartmentId: string;
  materials: Used[];
  outputs: Made[];
  waste: Wasted[];
  notes: string;
}

const emptyDraft = (): Draft => ({
  sourceDepartmentId: '',
  destinationDepartmentId: '',
  materials: [{ itemId: '', quantity: '' }],
  outputs: [{ itemId: '', quantity: '', expectedQuantity: '' }],
  waste: [],
  notes: '',
});

const strings = (row: unknown, keys: string[]) =>
  !!row && keys.every((k) => typeof (row as Record<string, unknown>)[k] === 'string');
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    strings(d, ['sourceDepartmentId', 'destinationDepartmentId', 'notes']) &&
    Array.isArray(d.materials) &&
    d.materials.every((r) => strings(r, ['itemId', 'quantity'])) &&
    Array.isArray(d.outputs) &&
    d.outputs.every((r) => strings(r, ['itemId', 'quantity', 'expectedQuantity'])) &&
    Array.isArray(d.waste) &&
    d.waste.every((r) => strings(r, ['itemId', 'quantity', 'reason']))
  );
};

function useOptions({ api, scope }: LiveContext) {
  const [state, setState] = useState<{ data: ProductionOptionsDto | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .request('/api/v1/production/options', { scope })
      .then((value) => {
        if (active) setState({ data: parseProductionOptions(value), error: null });
      })
      .catch((err: unknown) => {
        if (active)
          setState({
            data: null,
            error: err instanceof Error ? err.message : 'Could not load choices.',
          });
      });
    return () => {
      active = false;
    };
  }, [api, scope, attempt]);
  return { ...state, reload: useCallback(() => setAttempt((a) => a + 1), []) };
}

type Item = ProductionOptionsDto['materials'][number];

function validate(draft: Draft, options: ProductionOptionsDto): string | null {
  if (!draft.sourceDepartmentId) return 'Choose the store the materials came from.';
  if (!draft.destinationDepartmentId) return 'Choose the dispatch department.';
  const check = (rows: Used[], items: Item[], what: string): string | null => {
    const seen = new Set<string>();
    for (const row of rows) {
      const item = items.find((i) => i.id === row.itemId);
      if (!item) return `Choose every ${what}.`;
      if (seen.has(item.id)) return `${item.name} is listed twice.`;
      seen.add(item.id);
      if (!isQuantity(row.quantity.trim(), item.uom))
        return item.uom === 'EACH'
          ? `Enter a whole number of ${item.name}.`
          : `Enter a quantity of ${item.name} above zero.`;
    }
    return null;
  };
  const problem =
    check(draft.materials, options.materials, 'material') ??
    check(draft.outputs, options.products, 'product');
  if (problem) return problem;
  for (const row of draft.outputs) {
    const item = options.products.find((i) => i.id === row.itemId)!;
    if (row.expectedQuantity.trim() && !isQuantity(row.expectedQuantity.trim(), item.uom))
      return `The expected number of ${item.name} is not valid.`;
  }
  const all = [...options.materials, ...options.products];
  for (const row of draft.waste) {
    const item = all.find((i) => i.id === row.itemId);
    if (!item) return 'Choose what was wasted.';
    if (!isQuantity(row.quantity.trim(), item.uom))
      return `Enter how much ${item.name} was wasted.`;
  }
  return null;
}

const itemOptions = (items: Item[]) =>
  items.map((item) => (
    <option key={item.id} value={item.id}>
      {item.name} ({item.uom})
    </option>
  ));

export function BatchForm({ context }: { context: LiveContext }): React.ReactElement {
  const options = useOptions(context);
  const [draft, setDraft, clear] = useDraft(context.session, 'batch', emptyDraft, isDraft);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);
  const heading = <PageTitle title="Record a batch" />;

  if (options.error)
    return (
      <Rx>
        {heading}
        <Problem message={options.error} />
        <button className="button primary" onClick={options.reload}>
          Retry
        </button>
      </Rx>
    );
  if (!options.data)
    return (
      <Rx>
        {heading}
        <p role="status">Loading choices…</p>
      </Rx>
    );
  const data = options.data;
  // With only one choice there is nothing to ask.
  const source = draft.sourceDepartmentId || (data.stores.length === 1 ? data.stores[0]!.id : '');
  const destination =
    draft.destinationDepartmentId || (data.dispatch.length === 1 ? data.dispatch[0]!.id : '');

  const change = <K extends 'materials' | 'outputs' | 'waste'>(
    key: K,
    index: number,
    patch: Partial<Draft[K][number]>
  ) =>
    setDraft((d) => ({
      ...d,
      [key]: d[key].map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  const add = <K extends 'materials' | 'outputs' | 'waste'>(key: K, row: Draft[K][number]) =>
    setDraft((d) => ({ ...d, [key]: [...d[key], row] }));
  const remove = (key: 'materials' | 'outputs' | 'waste', index: number) =>
    setDraft((d) => ({ ...d, [key]: d[key].filter((_, i) => i !== index) }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const complete = { ...draft, sourceDepartmentId: source, destinationDepartmentId: destination };
    const problem = validate(complete, data);
    if (problem) return setError(problem);
    const batch = await submit(
      '/api/v1/production/batches',
      {
        departmentId: context.session.departmentId,
        sourceDepartmentId: source,
        destinationDepartmentId: destination,
        materials: draft.materials.map((r) => ({ itemId: r.itemId, quantity: r.quantity.trim() })),
        outputs: draft.outputs.map((r) => ({
          itemId: r.itemId,
          quantity: r.quantity.trim(),
          ...(r.expectedQuantity.trim() ? { expectedQuantity: r.expectedQuantity.trim() } : {}),
        })),
        ...(draft.waste.length
          ? {
              waste: draft.waste.map((r) => ({
                itemId: r.itemId,
                quantity: r.quantity.trim(),
                reason: r.reason,
              })),
            }
          : {}),
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      },
      parseBatch
    );
    if (!batch) return;
    clear();
    setSaved(
      `Batch ${batch.number} recorded. Transfer ${batch.transfer.number} is waiting for Dispatch.`
    );
  };

  const location = (
    label: string,
    value: string,
    choices: { id: string; name: string }[],
    key: 'sourceDepartmentId' | 'destinationDepartmentId'
  ) => (
    <Field label={label}>
      {(id) => (
        <select
          id={id}
          value={value}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
        >
          <option value="">Choose</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  const removeButton = (key: 'materials' | 'outputs' | 'waste', i: number, label: string) => (
    <button
      type="button"
      className="link-button remove-row"
      aria-label={label}
      onClick={() => remove(key, i)}
    >
      <Trash2 size={16} aria-hidden="true" />
      Remove
    </button>
  );
  const addButton = (label: string, onClick: () => void) => (
    <button type="button" className="button outline" onClick={onClick}>
      <Plus size={16} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <Rx>
      {heading}
      <Confirmation message={saved} />
      <form className="split" onSubmit={onSubmit} noValidate>
        <div className="stack-lg">
          <fieldset className="panel padded fieldset-panel">
            <legend>
              <SectionTitle title="Materials used" />
            </legend>
            {draft.materials.map((row, i) => (
              <div className="row-fields" key={i}>
                <Field label={`Material ${i + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      value={row.itemId}
                      onChange={(e) => change('materials', i, { itemId: e.target.value })}
                    >
                      <option value="">Choose a material</option>
                      {itemOptions(data.materials)}
                    </select>
                  )}
                </Field>
                <Field label={`Material quantity ${i + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      inputMode="decimal"
                      value={row.quantity}
                      onChange={(e) => change('materials', i, { quantity: e.target.value })}
                    />
                  )}
                </Field>
                {draft.materials.length > 1 &&
                  removeButton('materials', i, `Remove material ${i + 1}`)}
              </div>
            ))}
            {addButton('Add material', () => add('materials', { itemId: '', quantity: '' }))}
          </fieldset>

          <fieldset className="panel padded fieldset-panel">
            <legend>
              <SectionTitle title="Goods produced" />
            </legend>
            {draft.outputs.map((row, i) => (
              <div className="row-fields" key={i}>
                <Field label={`Product ${i + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      value={row.itemId}
                      onChange={(e) => change('outputs', i, { itemId: e.target.value })}
                    >
                      <option value="">Choose a product</option>
                      {itemOptions(data.products)}
                    </select>
                  )}
                </Field>
                <Field label={`Produced ${i + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      inputMode="numeric"
                      value={row.quantity}
                      onChange={(e) => change('outputs', i, { quantity: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={`Expected ${i + 1} (optional)`}>
                  {(id) => (
                    <input
                      id={id}
                      inputMode="numeric"
                      value={row.expectedQuantity}
                      onChange={(e) => change('outputs', i, { expectedQuantity: e.target.value })}
                    />
                  )}
                </Field>
                {draft.outputs.length > 1 && removeButton('outputs', i, `Remove product ${i + 1}`)}
              </div>
            ))}
            {addButton('Add product', () =>
              add('outputs', { itemId: '', quantity: '', expectedQuantity: '' })
            )}
          </fieldset>

          <fieldset className="panel padded fieldset-panel">
            <legend>
              <SectionTitle title="Waste" />
            </legend>
            {draft.waste.length === 0 && <p className="empty left">No waste to record.</p>}
            {draft.waste.map((row, i) => (
              <div className="row-fields" key={i}>
                <Field label={`Waste item ${i + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      value={row.itemId}
                      onChange={(e) => change('waste', i, { itemId: e.target.value })}
                    >
                      <option value="">Choose an item</option>
                      {itemOptions([...data.materials, ...data.products])}
                    </select>
                  )}
                </Field>
                <Field label={`Waste quantity ${i + 1}`}>
                  {(id) => (
                    <input
                      id={id}
                      inputMode="decimal"
                      value={row.quantity}
                      onChange={(e) => change('waste', i, { quantity: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={`Waste reason ${i + 1}`}>
                  {(id) => (
                    <select
                      id={id}
                      value={row.reason}
                      onChange={(e) =>
                        change('waste', i, { reason: e.target.value as WasteReason })
                      }
                    >
                      {WASTE_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r.replace('_', ' ').toLowerCase()}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {removeButton('waste', i, `Remove waste ${i + 1}`)}
              </div>
            ))}
            {addButton('Add waste', () =>
              add('waste', { itemId: '', quantity: '', reason: 'BURNT' })
            )}
          </fieldset>
        </div>

        <aside className="panel padded sticky stack">
          <SectionTitle title="Batch details" />
          {location('Materials from', source, data.stores, 'sourceDepartmentId')}
          {location('Send output to', destination, data.dispatch, 'destinationDepartmentId')}
          <Field label="Notes (optional)">
            {(id) => (
              <textarea
                id={id}
                maxLength={500}
                value={draft.notes}
                onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
              />
            )}
          </Field>
          <Problem message={error} />
          <SubmitButton busy={busy} online={online}>
            Record batch
          </SubmitButton>
        </aside>
      </form>
    </Rx>
  );
}

const TRANSFER_STATE = {
  PENDING: 'Waiting for Dispatch',
  ACCEPTED: 'Accepted',
  ACCEPTED_WITH_DISCREPANCY: 'Accepted with a difference',
  CANCELLED: 'Cancelled',
} as const;

const TRANSFER_FILTERS = [
  ['All', null],
  ['Waiting', 'PENDING'],
  ['Accepted', 'ACCEPTED'],
  ['With a difference', 'ACCEPTED_WITH_DISCREPANCY'],
  ['Cancelled', 'CANCELLED'],
] as const;

export function BatchHistory({ context }: { context: LiveContext }): React.ReactElement {
  const list = useList(context, '/api/v1/production/batches', parseBatch);
  const options = useOptions(context);
  const [filter, setFilter] = useState<(typeof TRANSFER_FILTERS)[number][0]>('All');
  const [query, setQuery] = useState('');
  const name = (itemId: string) =>
    [...(options.data?.materials ?? []), ...(options.data?.products ?? [])].find(
      (i) => i.id === itemId
    )?.name ?? 'Item';
  const wanted = TRANSFER_FILTERS.find(([label]) => label === filter)![1];
  const rows = (list.rows ?? []).filter(
    (batch) =>
      (wanted === null || batch.transfer.status === wanted) &&
      batch.number.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <Rx>
      <PageTitle title="Batch records" />
      <ListState list={list} empty="No batches have been recorded yet.">
        <section className="panel order-panel" aria-label="Recorded batches">
          <div className="table-toolbar">
            <div className="filters" role="group" aria-label="Filter batches">
              {TRANSFER_FILTERS.map(([label]) => (
                <button
                  key={label}
                  aria-pressed={filter === label}
                  onClick={() => setFilter(label)}
                >
                  {label}
                </button>
              ))}
            </div>
            <SearchField
              label="Search batches"
              placeholder="Batch number"
              value={query}
              onChange={setQuery}
            />
          </div>
          {rows.length === 0 ? (
            <p className="empty">No matching batches.</p>
          ) : (
            <div className="table-scroll">
              <table className="orders-table batch-table">
                <thead>
                  <tr>
                    <th scope="col">Batch</th>
                    <th scope="col">Produced</th>
                    <th scope="col">Used</th>
                    <th scope="col">Waste</th>
                    <th scope="col">Transfer</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((batch) => (
                    <tr key={batch.id}>
                      <th scope="row">
                        <span className="mono">{batch.number}</span>
                        {batch.status === 'REVERSED' && <small> (reversed)</small>}
                        <small className="muted">{formatDate(batch.createdAt)}</small>
                      </th>
                      <td>
                        {batch.outputs.map((o) => (
                          <div key={o.itemId}>
                            {formatQuantity(o.quantity)} {name(o.itemId)}
                            {o.yieldVariancePercent !== null && (
                              <small className="muted">
                                {formatQuantity(o.yieldVariancePercent)}% against expected
                              </small>
                            )}
                          </div>
                        ))}
                      </td>
                      <td>
                        {batch.materials.map((m) => (
                          <div key={m.itemId}>
                            {formatQuantity(m.quantity)} {name(m.itemId)}
                          </div>
                        ))}
                      </td>
                      <td className="muted">
                        {batch.waste.length === 0
                          ? '—'
                          : batch.waste.map((w) => (
                              <div key={`${w.itemId}-${w.reason}`}>
                                {formatQuantity(w.quantity)} {name(w.itemId)}
                                <small>{w.reason.replace('_', ' ').toLowerCase()}</small>
                              </div>
                            ))}
                      </td>
                      <td
                        className={batch.transfer.status === 'PENDING' ? 'attention-text' : 'muted'}
                      >
                        {TRANSFER_STATE[batch.transfer.status]}
                        <small className="mono">{batch.transfer.number}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </ListState>
    </Rx>
  );
}
