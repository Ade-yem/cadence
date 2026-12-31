/** @file Raising a purchase order and recording a delivery: the same lines, with costs. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_CURRENCY, getCurrencySymbol, type PurchaseOrderDto } from '@repo/shared';
import type { ApiSupplier, CatalogItem } from '@repo/ui/api/contracts';
import {
  Button,
  ButtonLink,
  Columns,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  LineCell,
  MoneyField,
  Notice,
  PageHeader,
  Panel,
  SelectField,
  TextAreaField,
  TextField,
} from '@repo/ui/kit';
import { formatMoney, formatQuantity, scaled } from '../../../api/decimal';
import { parsePurchaseOrder, parsePurchasingSummary, parseReceipt } from '../../../api/operations';
import { dayKey, measure, unitOf } from '../common';
import { useDraft, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import {
  checkCosts,
  isCostRow,
  newCostRow,
  stillToCome,
  type CostLine,
  type CostRow,
} from './model';
import { base } from './purchasing';

type Material = NonNullable<CostLine['item']>;

interface Draft {
  rows: CostRow[];
  supplierId: string;
  date: string;
  text: string;
}
const emptyDraft = (): Draft => ({ rows: [newCostRow()], supplierId: '', date: '', text: '' });
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft | null;
  return (
    !!d &&
    Array.isArray(d.rows) &&
    d.rows.every(isCostRow) &&
    [d.supplierId, d.date, d.text].every((v) => typeof v === 'string')
  );
};

function CostLines({
  rows,
  lines,
  items,
  currency,
  checked,
  onChange,
  toCome,
}: {
  rows: readonly CostRow[];
  lines: readonly CostLine[];
  items: readonly Material[];
  currency: string;
  checked: boolean;
  onChange: (rows: CostRow[]) => void;
  /** Against an order: its materials only, each with what is still to come. */
  toCome?: Record<string, string>;
}) {
  const change = (index: number, patch: Partial<CostRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <>
      <FormLines
        layout="order"
        headings={[
          { label: 'Material' },
          { label: toCome ? 'Arrived' : 'Quantity' },
          { label: 'Unit cost' },
          { label: 'Amount', numeric: true },
        ]}
      >
        {rows.map((row, index) => {
          const { item, errors, amount } = lines[index]!;
          const name = item?.name ?? `material ${index + 1}`;
          const left = toCome?.[row.itemId];
          const over = left !== undefined && errors.quantity?.startsWith('Only');
          return (
            <FormLine
              key={toCome ? row.itemId : index}
              onRemove={
                !toCome && rows.length > 1
                  ? () => onChange(rows.filter((_, i) => i !== index))
                  : undefined
              }
              removeLabel={`Remove ${name}`}
            >
              {toCome ? (
                <strong>
                  {name}
                  <small>{measure(left ?? '0', item?.uom ?? '')} still to come</small>
                </strong>
              ) : (
                <SelectField
                  label={`Material ${index + 1}`}
                  hideLabel
                  placeholder="Choose a material"
                  options={items.map((i) => ({ value: i.id, label: i.name }))}
                  value={row.itemId}
                  onChange={(itemId) => change(index, { itemId })}
                  error={checked || errors.item?.startsWith('This') ? errors.item : null}
                />
              )}
              <LineCell heading={toCome ? 'Arrived' : 'Quantity'}>
                <TextField
                  label={toCome ? `${name} arrived` : `Quantity of ${name}`}
                  hideLabel
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={toCome ? 'Count' : '0'}
                  unit={item && unitOf(item.uom)}
                  value={row.quantity}
                  onChange={(quantity) => change(index, { quantity })}
                  error={checked || over ? errors.quantity : null}
                />
              </LineCell>
              <LineCell heading="Unit cost">
                <MoneyField
                  label={`Unit cost of ${name}`}
                  hideLabel
                  symbol={getCurrencySymbol(currency)}
                  value={row.unitCost}
                  onChange={(unitCost) => change(index, { unitCost })}
                  error={checked ? errors.unitCost : null}
                />
              </LineCell>
              <LineCell heading="Amount" figure numeric>
                {amount === null ? '–' : formatMoney(amount, currency)}
              </LineCell>
            </FormLine>
          );
        })}
      </FormLines>
      {!toCome && (
        <div className="cd-pad">
          <Button
            tone="plain"
            icon={<Plus size={18} aria-hidden="true" />}
            onClick={() => onChange([...rows, newCostRow()])}
          >
            Add material
          </Button>
        </div>
      )}
    </>
  );
}

function SupplierField({
  context,
  suppliers,
  value,
  onChange,
  error,
}: {
  context: LiveContext;
  suppliers: readonly ApiSupplier[];
  value: string;
  onChange: (id: string) => void;
  error: string | null;
}) {
  return (
    <SelectField
      label="Supplier"
      placeholder="Choose a supplier"
      options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
      value={value}
      onChange={onChange}
      error={error}
      hint={
        suppliers.length ? undefined : (
          <>
            You have none yet. <Link to={`${base(context)}/suppliers`}>Add a supplier</Link>
          </>
        )
      }
    />
  );
}

function NoMaterials({ context }: { context: LiveContext }) {
  return (
    <EmptyMessage
      title="No materials set up"
      action={
        <ButtonLink to={`${base(context)}/catalogue?view=materials`}>Open the catalogue</ButtonLink>
      }
    >
      Add what you buy to the catalogue first.
    </EmptyMessage>
  );
}

interface FormProps {
  context: LiveContext;
  items: readonly CatalogItem[];
  suppliers: readonly ApiSupplier[];
}
const currencyOf = (items: readonly CatalogItem[]) =>
  items.find((item) => item.currency)?.currency ?? DEFAULT_CURRENCY;
const bodyLines = (rows: readonly CostRow[], cost: 'unitCost' | 'expectedUnitCost') =>
  rows
    .filter((row) => scaled(row.quantity.trim()) > 0n)
    .map((row) => ({
      itemId: row.itemId,
      quantity: row.quantity.trim(),
      [cost]: row.unitCost.trim(),
    }));

export function RaiseOrderPage({ context, items, suppliers }: FormProps): React.ReactElement {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wanted = params.get('item');
  const [draft, setDraft, clear] = useDraft(context.session, 'purchase-order', emptyDraft, isDraft);
  useEffect(() => {
    // Opened from a low material: that material is added to whatever was already typed.
    if (!wanted) return;
    setDraft((d) =>
      d.rows.some((row) => row.itemId === wanted)
        ? d
        : {
            ...d,
            rows: [...d.rows.filter((row) => row.itemId), { ...newCostRow(), itemId: wanted }],
          }
    );
  }, [wanted, setDraft]);
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const currency = currencyOf(items);
  const form = checkCosts(draft.rows, items);
  const supplier = suppliers.some((s) => s.id === draft.supplierId);
  const today = dayKey(new Date());
  const late = draft.date !== '' && draft.date < today;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!form.ok || !supplier || late) return;
    const order = await submit(
      '/api/v1/procurement/purchase-orders',
      {
        supplierId: draft.supplierId,
        departmentId: context.session.departmentId,
        ...(draft.date ? { expectedOn: draft.date } : {}),
        ...(draft.text.trim() ? { notes: draft.text.trim() } : {}),
        lines: bodyLines(draft.rows, 'expectedUnitCost'),
      },
      parsePurchaseOrder
    );
    if (!order) return;
    clear();
    toast.success(`${order.number} raised`);
    void navigate(`${base(context)}/purchase-orders`);
  };

  return (
    <>
      <PageHeader
        title="Raise purchase order"
        back={{ to: `${base(context)}/purchase-orders`, label: 'Purchasing' }}
      />
      <form onSubmit={save} noValidate aria-label="Raise purchase order">
        <Columns>
          <Panel title="Materials">
            {items.length === 0 ? (
              <NoMaterials context={context} />
            ) : (
              <CostLines
                rows={draft.rows}
                lines={form.lines}
                items={items}
                currency={currency}
                checked={checked}
                onChange={(rows) => setDraft((d) => ({ ...d, rows }))}
              />
            )}
          </Panel>
          <Panel title="Order" padded>
            <div className="cd-form">
              <SupplierField
                context={context}
                suppliers={suppliers}
                value={draft.supplierId}
                onChange={(supplierId) => setDraft((d) => ({ ...d, supplierId }))}
                error={checked && !supplier ? 'Choose who you are buying from' : null}
              />
              <TextField
                label="Expected"
                optional
                type="date"
                min={today}
                value={draft.date}
                onChange={(date) => setDraft((d) => ({ ...d, date }))}
                error={late ? 'This day has passed' : null}
              />
              <TextAreaField
                label="Notes"
                optional
                maxLength={500}
                value={draft.text}
                onChange={(text) => setDraft((d) => ({ ...d, text }))}
              />
              <Facts
                items={[
                  {
                    label: 'Total',
                    value: form.total === null ? '–' : formatMoney(form.total, currency),
                    total: true,
                  },
                ]}
              />
              {error && <Notice tone="problem" title={error} />}
              <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                Raise purchase order
              </Button>
            </div>
          </Panel>
        </Columns>
      </form>
    </>
  );
}

const DELIVERY_TEXT = 'Enter what arrived, not what was ordered.';

/** The order's own lines, ready to be counted against. */
const rowsFor = (order: PurchaseOrderDto): CostRow[] =>
  order.lines
    .filter((line) => scaled(stillToCome(line)) > 0n)
    .map((line) => ({
      itemId: line.itemId,
      quantity: '',
      unitCost: formatQuantity(line.expectedUnitCost),
    }));

function DeliveryForm({
  context,
  items,
  suppliers,
  order,
  choices,
  onOrder,
}: FormProps & {
  order: PurchaseOrderDto | null;
  choices: { value: string; label: string }[];
  onOrder: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [draft, setDraft, clear] = useDraft(
    context.session,
    order ? `delivery:${order.id}` : 'delivery',
    () => (order ? { ...emptyDraft(), rows: rowsFor(order) } : emptyDraft()),
    isDraft
  );
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const today = dayKey(new Date());
  const date = draft.date || today;
  const currency = order?.currency ?? currencyOf(items);
  const toCome = order
    ? Object.fromEntries(order.lines.map((line) => [line.itemId, stillToCome(line)]))
    : undefined;
  const known: Material[] = order
    ? order.lines.map((line) => ({ id: line.itemId, name: line.itemName, uom: line.uom }))
    : [...items];
  // The order may have moved on since this was drafted.
  const rows = order
    ? rowsFor(order).map((row) => draft.rows.find((r) => r.itemId === row.itemId) ?? row)
    : draft.rows;
  const form = checkCosts(rows, known, toCome);
  const supplierId = order?.supplierId ?? draft.supplierId;
  const supplier = Boolean(order) || suppliers.some((s) => s.id === supplierId);
  const nothing = Boolean(order) && form.total !== null && !form.ok;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!form.ok || !supplier || !draft.text.trim() || date > today) return;
    const receipt = await submit(
      '/api/v1/procurement/receipts',
      {
        supplierId,
        departmentId: context.session.departmentId,
        ...(order ? { purchaseOrderId: order.id } : {}),
        supplierReference: draft.text.trim(),
        receivedOn: date,
        lines: bodyLines(rows, 'unitCost'),
      },
      parseReceipt
    );
    if (!receipt) return;
    clear();
    toast.success(`${receipt.number} recorded`);
    void navigate(`${base(context)}/deliveries`);
  };

  return (
    <form onSubmit={save} noValidate aria-label="Record delivery">
      <Columns>
        <Panel title="What arrived">
          {!order && items.length === 0 ? (
            <NoMaterials context={context} />
          ) : (
            <CostLines
              rows={rows}
              lines={form.lines}
              items={known}
              currency={currency}
              checked={checked}
              toCome={toCome}
              onChange={(next) => setDraft((d) => ({ ...d, rows: next }))}
            />
          )}
        </Panel>
        <Panel title="Delivery" padded>
          <div className="cd-form">
            <SelectField
              label="Purchase order"
              value={order?.id ?? ''}
              onChange={onOrder}
              placeholder="No purchase order"
              options={choices}
            />
            {!order && (
              <SupplierField
                context={context}
                suppliers={suppliers}
                value={draft.supplierId}
                onChange={(id) => setDraft((d) => ({ ...d, supplierId: id }))}
                error={checked && !supplier ? 'Choose who delivered it' : null}
              />
            )}
            <TextField
              label="Supplier’s reference"
              hint="On the invoice or waybill"
              maxLength={100}
              value={draft.text}
              onChange={(text) => setDraft((d) => ({ ...d, text }))}
              error={
                checked && !draft.text.trim()
                  ? 'Enter the number on the supplier’s invoice or waybill'
                  : null
              }
            />
            <TextField
              label="Date received"
              type="date"
              max={today}
              value={date}
              onChange={(value) => setDraft((d) => ({ ...d, date: value }))}
              error={date > today ? 'This day has not come yet' : null}
            />
            <Facts
              items={[
                {
                  label: 'Total',
                  value: form.total === null ? '–' : formatMoney(form.total, currency),
                  total: true,
                },
              ]}
            />
            {checked && nothing && (
              <Notice tone="problem" title="Nothing arrived, so there is nothing to record" />
            )}
            {error && <Notice tone="problem" title={error} />}
            <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
              Record delivery
            </Button>
          </div>
        </Panel>
      </Columns>
    </form>
  );
}

export function RecordDeliveryPage(props: FormProps): React.ReactElement {
  const { context } = props;
  const [params, setParams] = useSearchParams();
  const orderId = params.get('order') ?? '';
  const [now] = useState(() => new Date().toISOString());
  const owed = useResource(
    context,
    `/api/v1/procurement/purchase-orders/summary?from=${encodeURIComponent(now)}`,
    parsePurchasingSummary
  );
  const chosen = useResource(
    context,
    `/api/v1/procurement/purchase-orders/${encodeURIComponent(orderId)}`,
    parsePurchaseOrder,
    Boolean(orderId)
  );
  const order = orderId ? chosen.data : null;
  const closed = order && !['OPEN', 'PARTIALLY_RECEIVED'].includes(order.status);
  const choices = new Map(
    (owed.data?.toCome ?? []).map((line) => [
      line.purchaseOrderId,
      `${line.number}, ${line.supplierName}`,
    ])
  );
  if (order && !closed) choices.set(order.id, `${order.number}, ${order.supplierName}`);
  const pick = (id: string) => setParams(id ? { order: id } : {}, { replace: true });

  return (
    <>
      <PageHeader
        title="Record delivery"
        description={DELIVERY_TEXT}
        back={{ to: `${base(context)}/deliveries`, label: 'Purchasing' }}
      />
      {owed.error && (
        <Notice
          tone="problem"
          title="Couldn’t load your purchase orders"
          action={<Button onClick={owed.reload}>Try again</Button>}
        >
          You can still record a delivery without one.
        </Notice>
      )}
      {orderId && chosen.error ? (
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the purchase order"
              action={<Button onClick={chosen.reload}>Try again</Button>}
            >
              {chosen.error}
            </EmptyMessage>
          </div>
        </Panel>
      ) : closed ? (
        <Panel>
          <EmptyMessage
            title={`${order.number} is closed`}
            action={<Button onClick={() => pick('')}>Record without an order</Button>}
          >
            Everything on it has arrived, or the rest was cancelled.
          </EmptyMessage>
        </Panel>
      ) : orderId && !order ? (
        <p role="status">Loading the purchase order…</p>
      ) : (
        <DeliveryForm
          key={orderId}
          {...props}
          order={order}
          choices={[...choices].map(([value, label]) => ({ value, label }))}
          onOrder={pick}
        />
      )}
    </>
  );
}
