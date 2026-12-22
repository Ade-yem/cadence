/**
 * @file Reception credit: customer accounts with what they owe, the credit activity across
 * accounts, and one customer's ledger with repayment.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Plus } from 'lucide-react';
import { getCurrencySymbol, type CustomerLedgerDto } from '@repo/shared';
import type { ApiCustomer } from '@repo/ui/api/contracts';
import { formatMoney, isAmount, scaled } from '../../../api/decimal';
import { parseCustomerLedger, parseRepayment } from '../../../api/operations';
import { Confirmation, Problem } from '../kit';
import { can, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import { normalizeName } from './model';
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
const BUCKETS = [
  ['days0to7', '0–7 days'],
  ['days8to14', '8–14 days'],
  ['days15to30', '15–30 days'],
  ['over30', 'Over 30 days'],
] as const;

type Ledgers = Record<string, CustomerLedgerDto | 'error'>;

/** Each customer's ledger, loaded together so the table can show what everyone owes. */
export function useLedgers({ api, scope, session }: LiveContext, customers: ApiCustomer[]) {
  const [ledgers, setLedgers] = useState<Ledgers | null>(null);
  const allowed = can(session, 'customers:ledger:read');
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    Promise.all(
      customers.map(async (customer) => {
        try {
          const value = await api.request(`/api/v1/customers/${customer.id}/ledger`, { scope });
          return [customer.id, parseCustomerLedger(value)] as const;
        } catch {
          return [customer.id, 'error'] as const;
        }
      })
    ).then((entries) => {
      if (active) setLedgers(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [api, scope, customers, allowed]);
  return ledgers;
}

export function CreditListPage({
  context,
  customers,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
}): React.ReactElement {
  const base = `/workspace/${context.session.departmentId}`;
  const ledgers = useLedgers(context, customers);
  const [query, setQuery] = useState('');
  const visible = customers.filter((customer) =>
    normalizeName(`${customer.displayName} ${customer.phone ?? ''}`).includes(normalizeName(query))
  );
  const balanceOf = (customer: ApiCustomer) => {
    const ledger = ledgers?.[customer.id];
    return ledger && ledger !== 'error'
      ? formatMoney(ledger.balance, customer.currency ?? undefined)
      : '—';
  };
  const activity = useMemo(
    () =>
      visible
        .flatMap((customer) => {
          const ledger = ledgers?.[customer.id];
          return ledger && ledger !== 'error'
            ? ledger.data.map((entry) => ({ ...entry, customer }))
            : [];
        })
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [visible, ledgers]
  );

  return (
    <Rx>
      <PageTitle title="Credit" />
      <section className="panel order-panel" aria-label="Customer accounts">
        <div className="table-toolbar">
          <SearchField
            label="Search customers"
            placeholder="Customer name or phone"
            value={query}
            onChange={setQuery}
          />
        </div>
        <div className="table-scroll">
          <table className="customers-table">
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col">Phone</th>
                <th scope="col" className="number">
                  Outstanding
                </th>
                <th scope="col" className="number">
                  Credit limit
                </th>
                <th scope="col">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((customer) => (
                <RecordRow key={customer.id}>
                  <th scope="row">
                    <Link
                      className="record-link"
                      to={`${base}/credits/${customer.id}`}
                      data-row-action
                    >
                      {customer.displayName}
                    </Link>
                  </th>
                  <td className="mono muted">{customer.phone ?? '—'}</td>
                  <td className="mono number">
                    <span className="mobile-field-label" aria-hidden="true">
                      Outstanding
                    </span>
                    {balanceOf(customer)}
                  </td>
                  <td className="mono number muted">
                    <span className="mobile-field-label" aria-hidden="true">
                      Credit limit
                    </span>
                    {customer.creditCeiling
                      ? formatMoney(customer.creditCeiling, customer.currency ?? undefined)
                      : '—'}
                  </td>
                  <td>
                    <Link
                      className="icon-link"
                      to={`${base}/credits/${customer.id}`}
                      aria-label={`Open ${customer.displayName}`}
                    >
                      <ChevronRight size={17} />
                    </Link>
                  </td>
                </RecordRow>
              ))}
            </tbody>
          </table>
        </div>
        {visible.length === 0 && <p className="empty">No customers found.</p>}
      </section>
      <section className="panel padded credit-activity">
        <SectionTitle title="Credit activity" />
        {activity.length === 0 ? (
          <p className="empty left">No credit activity yet.</p>
        ) : (
          <table className="line-table">
            <thead>
              <tr>
                <th scope="col">Transaction</th>
                <th scope="col">Customer</th>
                <th scope="col">Date</th>
                <th scope="col" className="number">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {activity.map((entry) => (
                <tr key={entry.id} className="record-row">
                  <th scope="row">{ENTRY_LABEL[entry.entryType]}</th>
                  <td>{entry.customer.displayName}</td>
                  <td className="mono muted">{formatDate(entry.createdAt)}</td>
                  <td className="mono number">{formatMoney(entry.amount, entry.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Rx>
  );
}

export function CustomerPage({
  context,
  customers,
  id,
}: {
  context: LiveContext;
  customers: ApiCustomer[];
  id: string;
}): React.ReactElement {
  const { api, scope, session } = context;
  const base = `/workspace/${session.departmentId}`;
  const customer = customers.find((item) => item.id === id);
  const [view, setView] = useState<{ data: CustomerLedgerDto | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [repaying, setRepaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [tenderType, setTenderType] = useState<'CASH' | 'TRANSFER'>('CASH');
  const [reference, setReference] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const { submit, busy, error, setError } = useSubmit(context);
  const online = useOnline();
  const currency = customer?.currency ?? 'NGN';

  useEffect(() => {
    let active = true;
    api
      .request(`/api/v1/customers/${id}/ledger`, { scope })
      .then((value) => active && setView({ data: parseCustomerLedger(value), error: null }))
      .catch(
        (err: unknown) =>
          active &&
          setView({
            data: null,
            error: err instanceof Error ? err.message : 'Could not load the account.',
          })
      );
    return () => {
      active = false;
    };
  }, [api, scope, id, attempt]);

  if (!customer)
    return (
      <Rx>
        <Back to={`${base}/credits`}>Credit</Back>
        <p role="alert" className="message error">
          That customer is not available to your department.
        </p>
      </Rx>
    );
  if (view.error)
    return (
      <Rx>
        <Back to={`${base}/credits`}>Credit</Back>
        <Problem message={view.error} />
      </Rx>
    );
  if (!view.data) return <p role="status">Loading account…</p>;
  const ledger = view.data;
  const owes = scaled(ledger.balance) > 0n;
  const canRepay = can(session, 'repayments:create');

  const repay = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    const value = amount.trim();
    if (!isAmount(value)) return setError('Enter an amount above zero.');
    if (scaled(value) > scaled(ledger.balance))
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
    setRepaying(false);
    setSaved(
      `Repayment recorded. ${customer.displayName} now owes ${formatMoney(receipt.balance, currency)}.`
    );
    setAttempt((a) => a + 1);
  };

  return (
    <Rx>
      <Back to={`${base}/credits`}>Credit</Back>
      <PageTitle title={customer.displayName}>
        {canRepay && owes && !repaying && (
          <button className="button primary" onClick={() => setRepaying(true)}>
            <Plus size={18} />
            Record repayment
          </button>
        )}
      </PageTitle>
      <Confirmation message={saved} />
      <div className="split">
        <section className="panel padded">
          <SectionTitle title="Credit activity" />
          {ledger.data.length === 0 ? (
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
                {ledger.data.map((entry) => (
                  <RecordRow key={entry.id}>
                    <th scope="row">
                      {entry.orderId ? (
                        <Link
                          className="record-link"
                          data-row-action
                          to={`${base}/records/${entry.orderId}?from=credit&customer=${customer.id}`}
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
        <section className="panel padded">
          <SectionTitle title={repaying ? 'Record repayment' : 'Account balance'} />
          {repaying ? (
            <form className="stack" onSubmit={repay} noValidate>
              <div className="fields-inline">
                <label>
                  Amount received ({getCurrencySymbol(currency)})
                  <input
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label>
                  Received as
                  <select
                    value={tenderType}
                    onChange={(e) => setTenderType(e.target.value as 'CASH' | 'TRANSFER')}
                  >
                    <option value="CASH">Cash</option>
                    <option value="TRANSFER">Bank transfer</option>
                  </select>
                </label>
              </div>
              {tenderType === 'TRANSFER' && (
                <label>
                  Transfer reference
                  <input
                    maxLength={100}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="message error">
                  {error}
                </p>
              )}
              <button className="button primary wide" type="submit" disabled={busy || !online}>
                {busy ? 'Saving…' : 'Save repayment'}
              </button>
              <button
                type="button"
                className="button outline wide"
                onClick={() => setRepaying(false)}
              >
                Back to balance
              </button>
            </form>
          ) : (
            <>
              <div className="account-balance">
                {formatMoney(ledger.balance, currency)}
                <small>Outstanding balance</small>
              </div>
              <Facts
                items={[
                  [
                    'Credit limit',
                    customer.creditCeiling ? formatMoney(customer.creditCeiling, currency) : '—',
                  ],
                  ['Contact phone', customer.phone ?? '—'],
                  ...BUCKETS.map(
                    ([key, label]) =>
                      [label, formatMoney(ledger.aging[key], currency)] as [string, string]
                  ),
                ]}
              />
            </>
          )}
        </section>
      </div>
    </Rx>
  );
}
