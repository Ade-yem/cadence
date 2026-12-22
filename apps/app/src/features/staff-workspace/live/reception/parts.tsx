/**
 * @file Small presentational pieces shared by the Reception pages: headings, facts, record rows,
 * the order table and the customer name combobox.
 */
import React, { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import type { OrderDto } from '@repo/shared';
import { formatMoney } from '../../../api/decimal';
import { customerLabel, normalizeName, orderStage, paymentLabel, amountDue } from './model';
import type { ApiCustomer } from '@repo/ui/api/contracts';
import './reception.css';

/** Page wrapper that scopes the Reception styles. */
export function Rx({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="rx">{children}</div>;
}

export function PageTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export function SectionTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function Back({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link className="back" to={to}>
      <ArrowLeft size={16} />
      {children}
    </Link>
  );
}

export function Facts({ items }: { items: [string, React.ReactNode][] }): React.ReactElement {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <label className="search">
      <Search size={17} />
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** A table row that opens its main link when any blank part of the row is pressed. */
export function RecordRow({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <tr
      className="record-row"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button, input, select, textarea')) return;
        event.currentTarget.querySelector<HTMLElement>('[data-row-action]')?.click();
      }}
    >
      {children}
    </tr>
  );
}

/** A row whose name expands to show its facts underneath. */
export function ExpandableRow({
  label,
  subtitle,
  details,
  children,
  columns = 3,
}: {
  label: string;
  subtitle?: string | null;
  details: [string, React.ReactNode][];
  children: React.ReactNode;
  columns?: number;
}): React.ReactElement {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  return (
    <>
      <RecordRow>
        <th scope="row">
          <button
            type="button"
            className="record-link row-disclosure"
            aria-expanded={expanded}
            aria-controls={expanded ? detailId : undefined}
            data-row-action
            onClick={() => setExpanded((current) => !current)}
          >
            {label}
            <ChevronRight size={14} />
          </button>
          {subtitle && <small>{subtitle}</small>}
        </th>
        {children}
      </RecordRow>
      {expanded && (
        <tr className="record-detail" id={detailId}>
          <td colSpan={columns}>
            <Facts items={details} />
          </td>
        </tr>
      )}
    </>
  );
}

/** `22 Dec 2026` */
export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso)
  );
/** `11:42 am` */
export const formatTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true }).format(
    new Date(iso)
  );

export function OrderTable({
  orders,
  hrefFor,
}: {
  orders: readonly OrderDto[];
  hrefFor: (order: OrderDto) => string;
}): React.ReactElement {
  return (
    <div className="table-scroll">
      <table className="orders-table">
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col">Time</th>
            <th scope="col">Taken by</th>
            <th scope="col">Payment</th>
            <th scope="col">Order progress</th>
            <th scope="col" className="number">
              Total
            </th>
            <th scope="col">
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const payment = paymentLabel(order);
            const stage = orderStage(order);
            const due = amountDue(order);
            const href = hrefFor(order);
            return (
              <RecordRow key={order.id}>
                <th scope="row">
                  <Link className="record-link mono" to={href} data-row-action>
                    {order.number}
                  </Link>
                </th>
                <td>{customerLabel(order)}</td>
                <td className="muted mono">{formatTime(order.createdAt)}</td>
                <td className="taken-by">
                  <span className="mobile-field-label" aria-hidden="true">
                    Taken by
                  </span>
                  {order.createdByName ?? '—'}
                </td>
                <td className={payment === 'Paid' ? 'success-text' : 'muted'}>
                  {payment}
                  {Number(due) > 0 && order.status !== 'CANCELLED' && (
                    <small>{formatMoney(due, order.currency)} due</small>
                  )}
                </td>
                <td className={stage === 'At Reception' ? 'attention-text' : 'muted'}>{stage}</td>
                <td className="mono number">{formatMoney(order.totalAmount, order.currency)}</td>
                <td>
                  <Link className="icon-link" to={href} aria-label={`Open ${order.number}`}>
                    <ChevronRight size={17} />
                  </Link>
                </td>
              </RecordRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export interface CustomerDraft {
  name: string;
  id: string;
}
export const emptyCustomerDraft: CustomerDraft = { name: '', id: '' };

/** Searches existing customers as the cashier types; a chosen customer sets `id`. */
export function CustomerNameField({
  customers,
  draft,
  onChange,
  required = false,
}: {
  customers: readonly ApiCustomer[];
  draft: CustomerDraft;
  onChange: (draft: CustomerDraft) => void;
  required?: boolean;
}): React.ReactElement {
  const uid = useId();
  const [focused, setFocused] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = normalizeName(draft.name);

  useEffect(() => {
    if (!focused || draft.id || !query) return;
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [draft.id, focused, query]);

  const searched = focused && !draft.id && query !== '' && query === debouncedQuery;
  const matches = searched
    ? customers
        .filter((customer) => normalizeName(customer.displayName).includes(query))
        .slice(0, 6)
    : [];
  const expanded = matches.length > 0;

  const choose = (customer: ApiCustomer) => {
    onChange({ name: customer.displayName, id: customer.id });
    setActiveIndex(-1);
    setDebouncedQuery('');
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && (expanded || searched)) {
      event.preventDefault();
      setFocused(false);
      setActiveIndex(-1);
      return;
    }
    if (!expanded) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(
        event.key === 'ArrowDown'
          ? (activeIndex + 1) % matches.length
          : (Math.max(activeIndex, 0) + matches.length - 1) % matches.length
      );
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      choose(matches[activeIndex]!);
    }
  };

  return (
    <div className="customer-name-field">
      <label htmlFor={`${uid}-name`}>
        Customer name {!required && <span className="muted">(optional)</span>}
      </label>
      <div className="customer-name-input">
        <input
          id={`${uid}-name`}
          type="text"
          role="combobox"
          autoComplete="off"
          required={required}
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? `${uid}-options` : undefined}
          aria-activedescendant={
            expanded && activeIndex >= 0 ? `${uid}-option-${activeIndex}` : undefined
          }
          aria-describedby={`${uid}-hint`}
          placeholder="Enter or search for a name"
          value={draft.name}
          onChange={(event) => {
            onChange({ name: event.target.value, id: '' });
            setDebouncedQuery('');
            setActiveIndex(-1);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setActiveIndex(-1);
          }}
          onKeyDown={onKeyDown}
        />
        {expanded && (
          <ul
            id={`${uid}-options`}
            className="customer-options"
            role="listbox"
            aria-label="Matching customers"
          >
            {matches.map((customer, index) => (
              <li
                id={`${uid}-option-${index}`}
                key={customer.id}
                role="option"
                aria-selected={activeIndex === index}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(customer)}
              >
                <strong>{customer.displayName}</strong>
                <small>{customer.phone ?? 'No phone on file'}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id={`${uid}-hint`} className="field-hint muted">
        {required
          ? 'Select an existing customer or enter a name for a new credit account.'
          : 'Leave blank for a walk-in customer.'}
      </p>
    </div>
  );
}
