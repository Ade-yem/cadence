/**
 * @file Reception customers: the directory (every row opens the customer) and one customer's
 * profile with contact details, credit standing, order history and credit history.
 */
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight, Plus } from 'lucide-react';
import type { ApiCustomer } from '@repo/ui/api/contracts';
import { parseCustomer } from '@repo/ui/api/contracts';
import { Modal } from '@repo/ui/component/Modal';
import { formatMoney, scaled, unscaled } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { Problem } from '../kit';
import { can, useList, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import { useLedgers } from './CreditPages';
import { normalizeName, orderStage, paymentLabel } from './model';
import {
  Back,
  Facts,
  PageTitle,
  RecordRow,
  Rx,
  SearchField,
  SectionTitle,
  formatDate,
} from './parts';

const ENTRY_LABEL = {
  DEBT_CHARGE: 'Credit sale',
  REPAYMENT: 'Repayment',
  REVERSAL: 'Cancelled sale',
} as const;

const money = (value: string | null, currency: string | null) =>
  value === null ? '—' : formatMoney(value, currency ?? undefined);

function AddCustomer({
  context,
  currency,
  onClose,
}: {
  context: LiveContext;
  currency: string | null;
  onClose: () => void;
}): React.ReactElement {
  const navigate = useNavigate();
  const base = `/workspace/${context.session.departmentId}`;
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError('Enter the customer’s name.');
    if (!phone.trim()) return setError('Enter a phone number.');
    const created = await submit(
      '/api/v1/customers',
      {
        displayName: name.trim(),
        phone: phone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(currency ? { currency } : {}),
      },
      parseCustomer
    );
    if (!created) return;
    context.refreshData?.();
    onClose();
    navigate(`${base}/customers/${created.id}`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add customer"
      busy={busy}
      footer={
        <>
          <button type="button" className="button outline" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="rx-add-customer"
            className="button primary"
            disabled={busy || !online}
          >
            {busy ? 'Saving…' : 'Save customer'}
          </button>
        </>
      }
    >
      <div className="rx">
        <form id="rx-add-customer" className="stack" onSubmit={save} noValidate>
          <label>
            Customer name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </label>
          <label>
            Phone
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </label>
          <label>
            Email (optional)
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
          </label>
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
        </form>
      </div>
    </Modal>
  );
}

export function CustomersPage({
  context,
  customers,
  currency,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
  currency: string | null;
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const readsContact = can(session, 'customers:contact:read');
  const readsLedger = can(session, 'customers:ledger:read');
  const ledgers = useLedgers(context, customers);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const visible = customers.filter((c) =>
    normalizeName(`${c.displayName} ${c.phone ?? ''} ${c.externalReference ?? ''}`).includes(
      normalizeName(query)
    )
  );
  const owes = (c: ApiCustomer) => {
    const ledger = ledgers?.[c.id];
    return ledger && ledger !== 'error' ? money(ledger.balance, c.currency) : '—';
  };

  return (
    <Rx>
      <PageTitle title="Customers">
        {can(session, 'customers:manage') && (
          <button className="button primary" onClick={() => setAdding(true)}>
            <Plus size={18} />
            Add customer
          </button>
        )}
      </PageTitle>
      <section className="panel order-panel" aria-label="Customer directory">
        <div className="table-toolbar">
          <SearchField
            label="Search customers"
            placeholder="Name, phone or reference"
            value={query}
            onChange={setQuery}
          />
          <span className="muted mono">
            {visible.length} {visible.length === 1 ? 'customer' : 'customers'}
          </span>
        </div>
        {visible.length === 0 ? (
          <p className="empty">No matching customers.</p>
        ) : (
          <div className="table-scroll">
            <table className="customers-table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Reference</th>
                  {readsContact && <th scope="col">Phone</th>}
                  <th scope="col" className="number">
                    Credit limit
                  </th>
                  {readsLedger && (
                    <th scope="col" className="number">
                      Owes
                    </th>
                  )}
                  <th scope="col">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((c) => (
                  <RecordRow key={c.id}>
                    <th scope="row">
                      <Link
                        className="record-link"
                        to={`${base}/customers/${c.id}`}
                        data-row-action
                      >
                        {c.displayName}
                      </Link>
                    </th>
                    <td className="mono muted">{c.externalReference ?? '—'}</td>
                    {readsContact && <td className="mono muted">{c.phone ?? c.email ?? '—'}</td>}
                    <td className="mono number">{money(c.creditCeiling, c.currency)}</td>
                    {readsLedger && <td className="mono number">{owes(c)}</td>}
                    <td>
                      <Link
                        className="icon-link"
                        to={`${base}/customers/${c.id}`}
                        aria-label={`Open ${c.displayName}`}
                      >
                        <ChevronRight size={17} />
                      </Link>
                    </td>
                  </RecordRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {adding && (
        <AddCustomer context={context} currency={currency} onClose={() => setAdding(false)} />
      )}
    </Rx>
  );
}

export function CustomerProfilePage({
  context,
  customers,
  id,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
  id: string;
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const customer = customers.find((c) => c.id === id);
  const readsLedger = can(session, 'customers:ledger:read');
  const readsContact = can(session, 'customers:contact:read');
  const orders = useList(context, '/api/v1/orders', parseOrder, can(session, 'orders:read'));
  const subject = useMemo(() => (customer ? [customer] : []), [customer]);
  const ledgers = useLedgers(context, subject);

  if (!customer)
    return (
      <Rx>
        <Back to={`${base}/customers`}>Customers</Back>
        <p role="alert" className="message error">
          That customer is not available to your department.
        </p>
      </Rx>
    );

  const theirOrders = (orders.rows ?? []).filter((o) => o.customerId === customer.id);
  const ledger = ledgers?.[customer.id];
  const account = ledger && ledger !== 'error' ? ledger : null;
  const currency = customer.currency;
  const ceiling = customer.creditCeiling;
  const available =
    account && ceiling !== null
      ? formatMoney(
          scaled(ceiling) > scaled(account.balance)
            ? unscaled(scaled(ceiling) - scaled(account.balance))
            : '0.0000',
          currency ?? undefined
        )
      : '—';
  const unpaid = theirOrders.filter((o) => paymentLabel(o) !== 'Paid').length;

  return (
    <Rx>
      <Back to={`${base}/customers`}>Customers</Back>
      <PageTitle title={customer.displayName}>
        {can(session, 'orders:create') && (
          <Link className="button primary" to={`${base}/orders/new`}>
            <Plus size={18} />
            New order
          </Link>
        )}
      </PageTitle>

      <div className="split">
        <div className="stack-lg">
          <section className="panel padded" aria-label="Order history">
            <SectionTitle title="Order history" />
            <Problem message={orders.error} />
            {theirOrders.length === 0 ? (
              <p className="empty">
                {orders.rows === null ? 'Loading orders…' : 'No orders for this customer yet.'}
              </p>
            ) : (
              <div className="table-scroll">
                <table className="line-table">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Date</th>
                      <th scope="col">Payment</th>
                      <th scope="col">Progress</th>
                      <th scope="col" className="number">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {theirOrders.map((o) => (
                      <RecordRow key={o.id}>
                        <th scope="row">
                          <Link
                            className="record-link mono"
                            data-row-action
                            to={`${base}/records/${o.id}`}
                          >
                            {o.number}
                          </Link>
                        </th>
                        <td className="mono muted">{formatDate(o.createdAt)}</td>
                        <td className={paymentLabel(o) === 'Paid' ? 'success-text' : 'muted'}>
                          {paymentLabel(o)}
                        </td>
                        <td className="muted">{orderStage(o)}</td>
                        <td className="mono number">{formatMoney(o.totalAmount, o.currency)}</td>
                      </RecordRow>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {readsLedger && (
            <section className="panel padded" aria-label="Credit history">
              <SectionTitle title="Credit history" />
              {!account ? (
                <p className="empty left">{ledger === 'error' ? 'Could not load.' : 'Loading…'}</p>
              ) : account.data.length === 0 ? (
                <p className="empty left">No credit activity yet.</p>
              ) : (
                <table className="line-table">
                  <thead>
                    <tr>
                      <th scope="col">Transaction</th>
                      <th scope="col">Date</th>
                      <th scope="col" className="number">
                        Amount
                      </th>
                      <th scope="col" className="number">
                        Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {account.data.map((entry) => (
                      <RecordRow key={entry.id}>
                        <th scope="row">
                          {entry.orderId ? (
                            <Link
                              className="record-link"
                              data-row-action
                              to={`${base}/records/${entry.orderId}`}
                            >
                              {ENTRY_LABEL[entry.entryType]}
                            </Link>
                          ) : (
                            ENTRY_LABEL[entry.entryType]
                          )}
                        </th>
                        <td className="mono muted">{formatDate(entry.createdAt)}</td>
                        <td className="mono number">
                          {entry.entryType === 'REPAYMENT' ? '−' : '+'}
                          {formatMoney(entry.amount.replace('-', ''), entry.currency)}
                        </td>
                        <td className="mono number">
                          {formatMoney(entry.runningBalance, entry.currency)}
                        </td>
                      </RecordRow>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
        </div>

        <aside className="stack-lg">
          <section className="panel padded" aria-label="Customer details">
            <SectionTitle title="Details" />
            <Facts
              items={[
                ['Status', customer.status.charAt(0) + customer.status.slice(1).toLowerCase()],
                ['Reference', customer.externalReference ?? '—'],
                ...(readsContact
                  ? ([
                      ['Phone', customer.phone ?? '—'],
                      ['Email', customer.email ?? '—'],
                    ] as [string, string][])
                  : []),
                ['Orders', String(theirOrders.length)],
                ['Orders not fully paid', String(unpaid)],
              ]}
            />
          </section>
          {readsLedger && (
            <section className="panel padded" aria-label="Credit standing">
              <SectionTitle title="Credit standing" />
              <Facts
                items={[
                  ['Credit limit', money(ceiling, currency)],
                  ['Owes now', account ? money(account.balance, currency) : '—'],
                  ['Credit left', available],
                ]}
              />
              <Link className="button outline wide" to={`${base}/credits/${customer.id}`}>
                Credit account and repayment
              </Link>
            </section>
          )}
        </aside>
      </div>
    </Rx>
  );
}
