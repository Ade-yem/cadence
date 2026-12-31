/** @file Page structure: heading, panels, tabs and filter bar. */
import React, { useId } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { Link } from 'react-router';
import { IconButton } from './actions.js';

export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  back?: { to: string; label: string };
  actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <header className="cd-page-header">
      {back && (
        <Link to={back.to} className="cd-back">
          <ChevronLeft size={18} aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div>
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="cd-actions">{actions}</div>}
      </div>
    </header>
  );
}

/** A bordered block. Tables and lists sit edge to edge; set `padded` for text and forms. */
export function Panel({
  title,
  aside,
  padded = false,
  children,
}: {
  title?: string;
  /** Right side of the panel heading: a link, a status or a count. */
  aside?: React.ReactNode;
  padded?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  const id = useId();
  return (
    <section className="cd-panel" aria-labelledby={title ? id : undefined}>
      {title && (
        <header>
          <h2 id={id}>{title}</h2>
          {aside}
        </header>
      )}
      {padded ? <div className="cd-pad">{children}</div> : children}
    </section>
  );
}

/** A titled part of a panel or drawer, such as "Materials used" in a record. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  const id = useId();
  return (
    <section className="cd-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** Work on the left, summary and submit on the right. One column on a phone. */
export function Columns({
  even = false,
  children,
}: {
  even?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return <div className={`cd-columns${even ? ' is-even' : ''}`}>{children}</div>;
}

/** One panel in two parts: the lines to fill in, and what to know and do about them beside it. */
export function PanelSplit({
  side,
  children,
}: {
  side: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cd-split">
      <div>{children}</div>
      <div className="cd-pad">{side}</div>
    </div>
  );
}

export interface TabItem {
  value: string;
  label: string;
  count?: number;
}
/** Switches the list below between statuses or kinds. Buttons, because the page stays the same. */
export function FilterTabs({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly TabItem[];
  value: string;
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <div className="cd-tabs" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={item.value === value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined && <span>{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Two or three pages that belong together, such as orders and deliveries. Each has its address. */
export function PageTabs({
  label,
  items,
  current,
}: {
  label: string;
  items: readonly { to: string; label: string }[];
  /** The `to` of the page on screen. */
  current: string;
}): React.ReactElement {
  return (
    <nav className="cd-tabs" aria-label={label}>
      {items.map((item) => (
        <Link key={item.to} to={item.to} aria-current={item.to === current ? 'page' : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function FilterBar({
  count,
  children,
}: {
  /** For example "7 orders". Announced when it changes. */
  count?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cd-filter-bar">
      {children}
      {count && (
        <span className="cd-count" aria-live="polite">
          {count}
        </span>
      )}
    </div>
  );
}

/** Products with a quantity to type. `headings` name the four columns on a wide screen. */
export function ProductLines({
  headings,
  children,
}: {
  headings: readonly [string, string, string, string];
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cd-lines">
      <div className="cd-line is-headings" aria-hidden="true">
        {headings.map((heading, index) => (
          <span key={heading} className={index % 2 ? 'is-numeric' : undefined}>
            {heading}
          </span>
        ))}
      </div>
      <ul>{children}</ul>
    </div>
  );
}

export function ProductLine({
  name,
  detail,
  price,
  amount,
  unavailable = false,
  children,
}: {
  name: string;
  detail?: React.ReactNode;
  price: string;
  /** Left out until a quantity is entered. */
  amount?: string | null;
  unavailable?: boolean;
  /** The quantity field. */
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <li className={`cd-line${unavailable ? ' is-unavailable' : ''}`}>
      <div>
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
      </div>
      <span className="cd-line-price">{price}</span>
      <div className="cd-line-quantity">{children}</div>
      <span className="cd-line-amount">{amount ?? <span aria-hidden="true">–</span>}</span>
    </li>
  );
}

/**
 * How the columns of a line are shared out: `use` is an item, a field, a figure and a field;
 * `make` is an item and two fields; `count` is a name, a figure, a field and a figure; `check` is a
 * name and a field; `order` is an item, a quantity, a cost and the amount they come to.
 */
export type LineLayout = 'use' | 'make' | 'count' | 'check' | 'order';

/** Several of the same thing to fill in, one line each. The headings show on a wide screen. */
export function FormLines({
  layout,
  headings,
  children,
}: {
  layout: LineLayout;
  headings?: readonly { label: string; numeric?: boolean }[];
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={`cd-form-lines is-${layout}`}>
      {headings && (
        <div className="cd-form-line is-headings" aria-hidden="true">
          {headings.map(({ label, numeric }) => (
            <span key={label} className={numeric ? 'is-numeric' : undefined}>
              {label}
            </span>
          ))}
        </div>
      )}
      <ul>{children}</ul>
    </div>
  );
}

export function FormLine({
  onRemove,
  removeLabel,
  children,
}: {
  /** Adds a remove button at the end of the line. */
  onRemove?: () => void;
  removeLabel?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <li className="cd-form-line">
      {children}
      {onRemove && (
        <IconButton
          label={removeLabel ?? 'Remove line'}
          icon={<X size={18} aria-hidden="true" />}
          onClick={onRemove}
        />
      )}
    </li>
  );
}

/** One column of a line. The heading repeats above it on a phone, where the heading row is hidden. */
export function LineCell({
  heading,
  figure = false,
  numeric = false,
  strong = false,
  children,
}: {
  heading: string;
  /** Text rather than a field. */
  figure?: boolean;
  numeric?: boolean;
  /** The figure to act on, such as how many to pack. */
  strong?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      className={`cd-line-cell${figure ? ' is-figure' : ''}${numeric ? ' is-numeric' : ''}${strong ? ' is-strong' : ''}`}
      data-heading={heading}
    >
      {children}
    </div>
  );
}

/** Keeps a running total in view on a phone, where the summary panel is below the fold. */
export function TotalBar({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="cd-total-bar" aria-hidden="true">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
