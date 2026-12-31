/** @file Read-only pieces: statuses, notices, totals and histories. */
import React from 'react';
import { CircleAlert, Clock3, Info, TriangleAlert } from 'lucide-react';

export type Tone = 'neutral' | 'done' | 'waiting' | 'problem';

/** Status in words. The colour repeats the words and never replaces them. */
export function Status({
  tone = 'neutral',
  children,
}: {
  tone?: Tone;
  children: React.ReactNode;
}): React.ReactElement {
  return <span className={`cd-status is-${tone}`}>{children}</span>;
}

/** A message that stays on the page. A problem interrupts screen readers; the rest wait. */
export function Notice({
  tone = 'neutral',
  title,
  action,
  children,
}: {
  tone?: Exclude<Tone, 'done'>;
  title: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}): React.ReactElement {
  const Icon = { neutral: Info, waiting: TriangleAlert, problem: CircleAlert }[tone];
  return (
    <div className={`cd-notice is-${tone}`} role={tone === 'problem' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Says who is on shift, with the button that hands it over. */
export function ShiftLine({
  action,
  children,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cd-shift-line">
      <Clock3 size={18} aria-hidden="true" />
      <strong>{children}</strong>
      {action}
    </div>
  );
}

/** A figure that came out less than it should. The words or the minus sign say so too. */
export function Shortfall({ children }: { children: React.ReactNode }): React.ReactElement {
  return <span className="cd-shortfall">{children}</span>;
}

/** What a list says when it is empty, has no match or could not load. */
export function EmptyMessage({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cd-empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export interface BalancePart {
  label: string;
  value: React.ReactNode;
  /** How this part joins the ones before it. */
  sign?: '+' | '−' | '=';
  /** `total` is the result; `off` is a difference that needs explaining. */
  kind?: 'total' | 'off';
}
const SPOKEN = { '+': 'plus', '−': 'minus', '=': 'equals' } as const;

/** The balance line: a figure and the sums that produced it. Use wherever cash or stock must add up. */
export function BalanceLine({ parts }: { parts: readonly BalancePart[] }): React.ReactElement {
  return (
    <dl className="cd-balance">
      {parts.map(({ label, value, sign, kind }) => (
        <div key={label} className={kind && `is-${kind}`}>
          <dt>
            {sign && (
              <>
                <span className="cd-sign" aria-hidden="true">
                  {sign}
                </span>
                <span className="sr-only">{SPOKEN[sign]} </span>
              </>
            )}
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Label and value pairs, one per line. Mark the last as `total` to rule it off. */
export function Facts({
  items,
}: {
  items: readonly { label: React.ReactNode; value: React.ReactNode; total?: boolean }[];
}): React.ReactElement {
  return (
    <dl className="cd-facts">
      {items.map(({ label, value, total }, index) => (
        <div key={index} className={total ? 'is-total' : undefined}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface WorkItem {
  id: string;
  title: string;
  detail?: React.ReactNode;
  action?: React.ReactNode;
}
/** What is waiting for this person, each with the button that deals with it. */
export function WorkList({ items }: { items: readonly WorkItem[] }): React.ReactElement {
  return (
    <ul className="cd-work">
      {items.map((item) => (
        <li key={item.id}>
          <div>
            <strong>{item.title}</strong>
            {item.detail && <span>{item.detail}</span>}
          </div>
          {item.action}
        </li>
      ))}
    </ul>
  );
}

export function HistoryList({
  items,
}: {
  items: readonly { id: string; at: string; time: string; text: React.ReactNode }[];
}): React.ReactElement {
  return (
    <ol className="cd-history">
      {items.map((item) => (
        <li key={item.id}>
          <time dateTime={item.at}>{item.time}</time>
          <div>{item.text}</div>
        </li>
      ))}
    </ol>
  );
}

/** Accessible usage bar showing current count against a plan limit (e.g. "7 of 20"). */
export function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}): React.ReactElement {
  const safeLimit = Math.max(limit, 1);
  const ratio = Math.min(Math.max(used / safeLimit, 0), 1);
  const percent = Math.round(ratio * 100);
  const isAtLimit = used >= limit;
  const isNearLimit = !isAtLimit && ratio >= 0.8;
  const tone = isAtLimit ? 'problem' : isNearLimit ? 'waiting' : 'neutral';

  return (
    <div className={`cd-usage is-${tone}`}>
      <div className="cd-usage-head">
        <span>{label}</span>
        <span>
          <strong>{used}</strong> of {limit}
        </span>
      </div>
      <div
        className="cd-usage-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <div className="cd-usage-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** A report headline figure paired with its previous-period comparison. */
export function PeriodFigure({
  label,
  value,
  previous,
}: {
  label: string;
  value: React.ReactNode;
  previous?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 space-y-1">
      <div className="text-xs text-on-surface-variant">{label}</div>
      <div className="font-mono text-xl font-semibold text-on-surface">{value}</div>
      {previous !== undefined && (
        <div className="text-xs text-on-surface-variant">Previous period: {previous}</div>
      )}
    </div>
  );
}

export interface BarChartDatum {
  label: string;
  value: number;
  displayValue: string;
}

/**
 * Single-series plain-element bar chart paired with an accessible data table (ADM-06.6).
 */
export function BarChart({
  title,
  data,
  valueLabel = 'Value',
}: {
  title: string;
  data: readonly BarChartDatum[];
  valueLabel?: string;
}): React.ReactElement {
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  return (
    <figure className="space-y-4">
      <figcaption className="text-sm font-semibold text-on-surface">{title}</figcaption>
      <div className="space-y-2" aria-hidden="true">
        {data.map((d) => {
          const width = Math.max(2, Math.round((Math.abs(d.value) / max) * 100));
          return (
            <div key={d.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3">
              <span className="truncate text-xs text-on-surface-variant">{d.label}</span>
              <div className="h-3 rounded bg-surface-container">
                <div className="h-3 rounded bg-primary" style={{ width: `${width}%` }} />
              </div>
              <span className="font-mono text-xs text-on-surface">{d.displayValue}</span>
            </div>
          );
        })}
      </div>
      <table className="w-full text-left text-xs border-t border-outline-variant">
        <thead>
          <tr className="border-b border-outline-variant text-on-surface-variant">
            <th className="py-2 pr-3 font-medium">Item</th>
            <th className="py-2 text-right font-medium">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label} className="border-b border-outline-variant/60">
              <td className="py-1.5 pr-3">{d.label}</td>
              <td className="py-1.5 text-right font-mono">{d.displayValue}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
