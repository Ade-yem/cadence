/**
 * @file Older presentational pieces the Dispatch, Production and directory pages still use. New
 * pages are built from `@repo/ui/kit`.
 */
import React, { useId, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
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

/** `9:14 am` */
export const formatTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true }).format(
    new Date(iso)
  );
