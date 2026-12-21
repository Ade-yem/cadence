/**
 * @file Reception: create orders, take split payments, and manage customer credit.
 */
import React, { useCallback, useEffect, useState } from 'react';
import type { CustomerLedgerDto, OrderDto } from '@repo/shared';
import type { ApiCustomer, CatalogItem } from '@repo/ui/api/contracts';
import {
  formatMoney,
  formatQuantity,
  isAmount,
  isQuantity,
  scaled,
  unscaled,
} from '../../api/decimal';
import {
  parseAvailability,
  parseCustomerLedger,
  parseDepartmentChoices,
  parseOrder,
  parseRepayment,
} from '../../api/operations';
import { ConfirmPanel } from './ConfirmPanel';
import { StaffHeading } from '../StaffPages';
import { TenderInputs } from './TenderInputs';
import { emptyTenders, readTenders, type TenderDraft } from './tenders';
import { Confirmation, Field, ListState, Problem, ReasonDialog, SubmitButton } from './kit';
import { can, useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

const PAYMENT_LABEL: Record<OrderDto['paymentStatus'], string> = {
  UNPAID: 'not yet paid',
  PARTIALLY_PAID: 'part paid',
  PAID: 'paid',
  CREDIT_OUTSTANDING: 'approved on credit',
};
const STATUS_LABEL: Record<OrderDto['status'], string> = {
  PENDING_SETTLEMENT: 'Awaiting payment',
  PAID_PENDING_DISPATCH: 'Paid, not sent',
  CREDIT_APPROVED_PENDING_DISPATCH: 'Credit approved, not sent',
  PUSHED: 'With Dispatch',
  FULFILLED: 'Fulfilled',
  CANCELLED: 'Cancelled',
};
const UNPUSHED: OrderDto['status'][] = [
  'PENDING_SETTLEMENT',
  'PAID_PENDING_DISPATCH',
  'CREDIT_APPROVED_PENDING_DISPATCH',
];

interface Line {
  itemId: string;
  quantity: string;
}
interface Draft {
  customerId: string;
  lines: Line[];
  tenders: TenderDraft;
}
const emptyDraft = (): Draft => ({
  customerId: '',
  lines: [{ itemId: '', quantity: '' }],
  tenders: emptyTenders(),
});
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    typeof d.customerId === 'string' &&
    Array.isArray(d.lines) &&
    d.lines.length > 0 &&
    d.lines.every((l) => typeof l?.itemId === 'string' && typeof l?.quantity === 'string') &&
    !!d.tenders &&
    [d.tenders.cash, d.tenders.transfer, d.tenders.reference, d.tenders.debt].every(
      (v) => typeof v === 'string'
    )
  );
};

/** Exact estimate for the cashier; the server's total is the record. */
function estimate(lines: Line[], products: CatalogItem[]): bigint | null {
  let total = 0n;
  for (const line of lines) {
    const product = products.find((p) => p.id === line.itemId);
    if (!product?.sellingPrice || !isQuantity(line.quantity.trim(), product.uom)) return null;
    total += (scaled(line.quantity.trim()) * scaled(product.sellingPrice) + 5_000n) / 10_000n;
  }
  return total;
}

/** Finished stock on hand in Dispatch, summed by product. Advisory: fulfilment is what enforces it. */
function useAvailability({ api, scope, session }: LiveContext): Map<string, bigint> | null {
  const [totals, setTotals] = useState<Map<string, bigint> | null>(null);
  const allowed = can(session, 'inventory:availability:read');
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api
      .request('/api/v1/inventory/availability', { scope })
      .then((value) => {
        const next = new Map<string, bigint>();
        for (const row of parseAvailability(value).items)
          next.set(row.itemId, (next.get(row.itemId) ?? 0n) + scaled(row.quantity));
        if (active) setTotals(next);
      })
      .catch(() => {
        /* The order can still be taken without the stock hint. */
      });
    return () => {
      active = false;
    };
  }, [api, scope, allowed]);
  return totals;
}

export function OrderForm({
  context,
  items,
  customers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  customers: ApiCustomer[];
}): React.ReactElement {
  const { session } = context;
  const products = items.filter((i) => i.sellingPrice && i.currency);
  const canPay = can(session, 'payments:create');
  const [draft, setDraft, clear] = useDraft(session, 'order', emptyDraft, isDraft);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);
  const available = useAvailability(context);
  const total = estimate(draft.lines, products);
  const currency = products[0]?.currency ?? 'NGN';

  const setLine = (index: number, patch: Partial<Line>) =>
    setDraft((d) => ({
      ...d,
      lines: d.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const seen = new Set<string>();
    for (const [i, line] of draft.lines.entries()) {
      const product = products.find((p) => p.id === line.itemId);
      if (!product) return setError(`Choose the product on line ${i + 1}.`);
      if (seen.has(product.id))
        return setError(`${product.name} is on two lines. Enter each product once.`);
      seen.add(product.id);
      if (!isQuantity(line.quantity.trim(), product.uom))
        return setError(`Enter how many ${product.name}.`);
    }
    const read = readTenders(canPay ? draft.tenders : emptyTenders(), {
      outstanding: estimate(draft.lines, products)!,
      hasCustomer: Boolean(draft.customerId),
    });
    if ('problem' in read) return setError(read.problem);
    const order = await submit(
      '/api/v1/orders',
      {
        departmentId: session.departmentId,
        lines: draft.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity.trim() })),
        ...(draft.customerId ? { customerId: draft.customerId } : {}),
        ...(read.tenders.length ? { tenders: read.tenders } : {}),
      },
      parseOrder
    );
    if (!order) return;
    clear();
    setSaved(
      `${order.number} created for ${formatMoney(order.totalAmount, order.currency)}, ${PAYMENT_LABEL[order.paymentStatus]}.`
    );
  };

  return (
    <>
      <StaffHeading title="New order" description="Choose products and take payment." />
      <Confirmation message={saved} />
      <form className="sw-panel sw-detail" onSubmit={onSubmit} noValidate>
        <Field label="Customer">
          {(id) => (
            <select
              id={id}
              value={draft.customerId}
              onChange={(e) => setDraft((d) => ({ ...d, customerId: e.target.value }))}
            >
              <option value="">Walk-in customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          )}
        </Field>
        {draft.lines.map((line, index) => (
          <fieldset key={index} className="sw-form-fields">
            <legend>Line {index + 1}</legend>
            <Field label={`Product ${index + 1}`}>
              {(id) => (
                <select
                  id={id}
                  value={line.itemId}
                  onChange={(e) => setLine(index, { itemId: e.target.value })}
                >
                  <option value="">Choose a product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}, {formatMoney(p.sellingPrice!, p.currency!)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={`Quantity ${index + 1}`}>
              {(id) => (
                <input
                  id={id}
                  inputMode="numeric"
                  value={line.quantity}
                  onChange={(e) => setLine(index, { quantity: e.target.value })}
                />
              )}
            </Field>
            {available && line.itemId && (
              <p className="sw-muted">
                {formatQuantity(unscaled(available.get(line.itemId) ?? 0n))} available in Dispatch.
                {isAmount(line.quantity.trim()) &&
                  scaled(line.quantity.trim()) > (available.get(line.itemId) ?? 0n) && (
                    <strong> That is more than is available.</strong>
                  )}
              </p>
            )}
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
        ))}
        <button
          type="button"
          className="sw-quiet"
          onClick={() =>
            setDraft((d) => ({ ...d, lines: [...d.lines, { itemId: '', quantity: '' }] }))
          }
        >
          Add product
        </button>
        {total !== null && <p>Estimated total: {formatMoney(unscaled(total), currency)}</p>}
        {canPay && (
          <TenderInputs
            value={draft.tenders}
            onChange={(tenders) => setDraft((d) => ({ ...d, tenders }))}
          />
        )}
        <Problem message={error} />
        <SubmitButton busy={busy} online={online}>
          Create order
        </SubmitButton>
      </form>
    </>
  );
}

function PaymentForm({
  context,
  order,
  onDone,
  onClose,
}: {
  context: LiveContext;
  order: OrderDto;
  onDone: (order: OrderDto) => void;
  onClose: () => void;
}): React.ReactElement {
  const [draft, setDraft] = useState(emptyTenders);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const outstanding = scaled(order.totalAmount) - scaled(order.paidAmount);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const read = readTenders(draft, { outstanding, hasCustomer: Boolean(order.customerId) });
    if ('problem' in read) return setError(read.problem);
    if (!read.tenders.length) return setError('Enter an amount.');
    const result = await submit(
      `/api/v1/orders/${order.id}/payments`,
      { tenders: read.tenders },
      parseOrder
    );
    if (result) onDone(result);
  };

  return (
    <form
      className="sw-panel sw-detail"
      aria-label={`Payment for ${order.number}`}
      onSubmit={onSubmit}
      noValidate
    >
      <h2>Payment for {order.number}</h2>
      <p>{formatMoney(unscaled(outstanding), order.currency)} to pay.</p>
      <TenderInputs value={draft} onChange={setDraft} allowCredit={Boolean(order.customerId)} />
      <Problem message={error} />
      <SubmitButton busy={busy} online={online}>
        Record payment
      </SubmitButton>
      <button type="button" className="sw-quiet" onClick={onClose}>
        Close
      </button>
    </form>
  );
}

export function OrderList({ context }: { context: LiveContext }): React.ReactElement {
  const list = useList(context, '/api/v1/orders', parseOrder);
  const cancellation = useSubmit(context);
  const [paying, setPaying] = useState<OrderDto | null>(null);
  const [cancelling, setCancelling] = useState<OrderDto | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const closeDialog = useCallback(() => setCancelling(null), []);
  const push = useSubmit(context);
  const [pushing, setPushing] = useState<{
    order: OrderDto;
    choices: { id: string; name: string }[];
    target: string;
  } | null>(null);
  const closePush = useCallback(() => setPushing(null), []);

  const startPush = async (order: OrderDto) => {
    try {
      const choices = parseDepartmentChoices(
        await context.api.request('/api/v1/orders/dispatch-departments', { scope: context.scope })
      );
      if (!choices.length)
        return push.setError('There is no active dispatch department to send this to.');
      push.setError(null);
      setPushing({ order, choices, target: choices.length === 1 ? choices[0]!.id : '' });
    } catch (err) {
      push.setError(err instanceof Error ? err.message : 'Could not load dispatch departments.');
    }
  };
  const confirmPush = async () => {
    if (!pushing) return;
    if (!pushing.target) return push.setError('Choose a dispatch department.');
    const current = pushing;
    setPushing(null);
    const result = await push.submit(
      `/api/v1/orders/${current.order.id}/push`,
      { dispatchDepartmentId: current.target },
      parseOrder
    );
    if (result) done(`${result.number} sent to Dispatch.`);
  };

  const done = (message: string) => {
    setSaved(message);
    setPaying(null);
    list.reload();
  };
  const cancel = async (reason: string) => {
    if (!cancelling) return;
    const result = await cancellation.submit(
      `/api/v1/orders/${cancelling.id}/cancel`,
      { reason },
      parseOrder
    );
    setCancelling(null);
    if (result) done(`${result.number} cancelled.`);
  };

  return (
    <>
      <StaffHeading
        title="Orders & payments"
        description="Every order, what has been paid and where it is."
      />
      <Confirmation message={saved} />
      <Problem message={cancellation.error} />
      <Problem message={push.error} />
      {pushing && (
        <ConfirmPanel
          title={`Send ${pushing.order.number}`}
          confirmLabel="Push to Dispatch"
          onConfirm={confirmPush}
          onCancel={closePush}
        >
          {pushing.choices.length > 1 ? (
            <Field label="Dispatch department">
              {(id) => (
                <select
                  id={id}
                  value={pushing.target}
                  onChange={(e) => setPushing({ ...pushing, target: e.target.value })}
                >
                  <option value="">Choose</option>
                  {pushing.choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : (
            <p>
              {pushing.choices[0]!.name} will see this order. It can no longer be changed or
              cancelled here.
            </p>
          )}
        </ConfirmPanel>
      )}
      {cancelling && (
        <ReasonDialog
          title={`Cancel ${cancelling.number}`}
          confirmLabel="Confirm cancellation"
          busy={cancellation.busy}
          onConfirm={cancel}
          onCancel={closeDialog}
        />
      )}
      {paying && (
        <PaymentForm
          context={context}
          order={paying}
          onClose={() => setPaying(null)}
          onDone={(order) => done(`${order.number} is now ${PAYMENT_LABEL[order.paymentStatus]}.`)}
        />
      )}
      <ListState list={list} empty="No orders yet.">
        <section className="sw-panel sw-table-scroll">
          <table className="sw-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows?.map((order) => {
                const outstanding = scaled(order.totalAmount) - scaled(order.paidAmount);
                const open = UNPUSHED.includes(order.status);
                return (
                  <tr key={order.id}>
                    <td>{order.number}</td>
                    <td>{order.customerName ?? 'Walk-in'}</td>
                    <td>
                      {order.items.map((i) => (
                        <div key={i.itemId}>
                          {formatQuantity(i.quantity)} {i.name}
                        </div>
                      ))}
                    </td>
                    <td>
                      {formatMoney(order.totalAmount, order.currency)}
                      {open && outstanding > 0n && (
                        <div>{formatMoney(unscaled(outstanding), order.currency)} outstanding</div>
                      )}
                    </td>
                    <td>
                      {STATUS_LABEL[order.status]}
                      {open && outstanding > 0n && can(context.session, 'payments:create') && (
                        <button
                          className="sw-quiet"
                          aria-label={`Take payment for ${order.number}`}
                          onClick={() => setPaying(order)}
                        >
                          Take payment
                        </button>
                      )}
                      {(order.status === 'PAID_PENDING_DISPATCH' ||
                        order.status === 'CREDIT_APPROVED_PENDING_DISPATCH') &&
                        can(context.session, 'orders:push') && (
                          <button
                            className="sw-primary"
                            aria-label={`Push ${order.number} to Dispatch`}
                            onClick={() => void startPush(order)}
                          >
                            Push to Dispatch
                          </button>
                        )}
                      {open && can(context.session, 'orders:cancel') && (
                        <button
                          className="sw-quiet"
                          aria-label={`Cancel ${order.number}`}
                          onClick={() => setCancelling(order)}
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </ListState>
    </>
  );
}

const ENTRY_LABEL = {
  DEBT_CHARGE: 'Credit sale',
  REPAYMENT: 'Repayment',
  REVERSAL: 'Cancelled sale',
} as const;
const BUCKETS = [
  ['days0to7', '0–7 days'],
  ['days8to14', '8–14 days'],
  ['days15to30', '15–30 days'],
  ['over30', 'Over 30 days'],
] as const;

function CustomerAccount({
  context,
  customer,
}: {
  context: LiveContext;
  customer: ApiCustomer;
}): React.ReactElement {
  const { api, scope, session } = context;
  const [view, setView] = useState<{ data: CustomerLedgerDto | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState('');
  const [tenderType, setTenderType] = useState<'CASH' | 'TRANSFER'>('CASH');
  const [reference, setReference] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const currency = customer.currency ?? 'NGN';

  useEffect(() => {
    let active = true;
    api
      .request(`/api/v1/customers/${customer.id}/ledger`, { scope })
      .then((value) => {
        if (active) setView({ data: parseCustomerLedger(value), error: null });
      })
      .catch((err: unknown) => {
        if (active)
          setView({
            data: null,
            error: err instanceof Error ? err.message : 'Could not load the account.',
          });
      });
    return () => {
      active = false;
    };
  }, [api, scope, customer.id, attempt]);

  const repay = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const value = amount.trim();
    if (!isAmount(value)) return setError('Enter an amount above zero.');
    if (scaled(value) > scaled(view.data!.balance))
      return setError('This is more than the customer owes.');
    if (tenderType === 'TRANSFER' && !reference.trim())
      return setError('Enter the transfer reference.');
    const receipt = await submit(
      `/api/v1/customers/${customer.id}/repayments`,
      {
        departmentId: session.departmentId,
        amount: value,
        tenderType,
        ...(tenderType === 'TRANSFER' ? { bankReference: reference.trim() } : {}),
      },
      parseRepayment
    );
    if (!receipt) return;
    setAmount('');
    setReference('');
    setSaved(
      `Repayment recorded. ${customer.displayName} now owes ${formatMoney(receipt.balance, currency)}.`
    );
    setAttempt((a) => a + 1);
  };

  if (view.error) return <Problem message={view.error} />;
  if (!view.data) return <p role="status">Loading account…</p>;
  const data = view.data;

  return (
    <>
      <Confirmation message={saved} />
      <section className="sw-panel sw-detail">
        <h2>
          {customer.displayName} owes {formatMoney(data.balance, currency)}
        </h2>
        <dl>
          {BUCKETS.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{formatMoney(data.aging[key], currency)}</dd>
            </div>
          ))}
        </dl>
      </section>
      {can(session, 'repayments:create') && scaled(data.balance) > 0n && (
        <form className="sw-panel sw-detail" onSubmit={repay} noValidate>
          <Field label="Amount received">
            {(id) => (
              <input
                id={id}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label="Received as">
            {(id) => (
              <select
                id={id}
                value={tenderType}
                onChange={(e) => setTenderType(e.target.value as 'CASH' | 'TRANSFER')}
              >
                <option value="CASH">Cash</option>
                <option value="TRANSFER">Bank transfer</option>
              </select>
            )}
          </Field>
          {tenderType === 'TRANSFER' && (
            <Field label="Transfer reference">
              {(id) => (
                <input
                  id={id}
                  maxLength={100}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              )}
            </Field>
          )}
          <Problem message={error} />
          <SubmitButton busy={busy} online={online}>
            Record repayment
          </SubmitButton>
        </form>
      )}
      <section className="sw-panel sw-table-scroll">
        <table className="sw-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Entry</th>
              <th>Amount</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.createdAt.slice(0, 10)}</td>
                <td>{ENTRY_LABEL[entry.entryType]}</td>
                <td>{formatMoney(entry.amount, entry.currency)}</td>
                <td>{formatMoney(entry.runningBalance, entry.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export function CreditPage({
  context,
  customers,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
}): React.ReactElement {
  const [customerId, setCustomerId] = useState('');
  const customer = customers.find((c) => c.id === customerId);
  return (
    <>
      <StaffHeading
        title="Customer credit"
        description="What each customer owes, and repayments."
      />
      <section className="sw-panel sw-detail">
        <Field label="Customer">
          {(id) => (
            <select id={id} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Choose a customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          )}
        </Field>
      </section>
      {customer && <CustomerAccount key={customer.id} context={context} customer={customer} />}
    </>
  );
}
