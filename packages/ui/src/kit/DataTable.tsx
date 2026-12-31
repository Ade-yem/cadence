/**
 * @file The one table. Loading, empty and failed states are built in, so a page cannot forget one.
 * On a phone each row becomes a two-line entry; `phone` says where a column goes.
 */
import React from 'react';
import { Link } from 'react-router';
import { Button } from './actions.js';
import { EmptyMessage } from './display.js';

export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => React.ReactNode;
  /** Right-aligned figures. */
  numeric?: boolean;
  /** title: top left. value: top right. detail: bottom left. status: bottom right. Default hidden. */
  phone?: 'title' | 'value' | 'detail' | 'status';
  /** Shown before the value on a phone, where the column heading is not visible. */
  phoneLabel?: string;
}

export interface DataTableProps<Row> {
  /** Names the table for screen readers, for example "Orders". */
  label: string;
  columns: readonly Column<Row>[];
  /** `null` while the first page loads. */
  rows: readonly Row[] | null;
  rowKey: (row: Row) => string;
  error?: string | null;
  onRetry?: () => void;
  empty: { title: string; text?: string; action?: React.ReactNode };
  /** Opens the row's own page. The first column becomes the link; `null` leaves a row plain. */
  rowLink?: (row: Row) => string | null;
  /** Opens the row in a panel. The first column becomes the button. */
  onOpen?: (row: Row) => void;
  /** Ruled off under the last row, for example the order total. */
  total?: { label: string; value: string };
}

const LOADING_ROWS = [0, 1, 2, 3, 4];

export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  error,
  onRetry,
  empty,
  rowLink,
  onOpen,
  total,
}: DataTableProps<Row>): React.ReactElement {
  if (error)
    return (
      <div role="alert">
        <EmptyMessage
          title={`Couldn’t load ${label.toLowerCase()}`}
          action={onRetry && <Button onClick={onRetry}>Try again</Button>}
        >
          {error}
        </EmptyMessage>
      </div>
    );
  if (rows && rows.length === 0)
    return (
      <EmptyMessage title={empty.title} action={empty.action}>
        {empty.text}
      </EmptyMessage>
    );
  const cellClass = (column: Column<Row>) =>
    `on-${column.phone ?? 'hidden'}${column.numeric ? ' is-numeric' : ''}`;
  const content = (column: Column<Row>, row: Row, first: boolean) => {
    const value = column.cell(row);
    const to = first && rowLink?.(row);
    if (to) return <Link to={to}>{value}</Link>;
    if (first && onOpen)
      return (
        <button type="button" className="cd-row-open" onClick={() => onOpen(row)}>
          {value}
        </button>
      );
    return value;
  };
  return (
    <>
      {!rows && (
        <p role="status" className="sr-only">
          Loading {label.toLowerCase()}…
        </p>
      )}
      <table className="cd-table" aria-label={label} aria-busy={!rows || undefined}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={column.numeric ? 'is-numeric' : undefined}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows
            ? rows.map((row) => (
                <tr key={rowKey(row)} className={onOpen || rowLink?.(row) ? 'is-open' : undefined}>
                  {columns.map((column, index) => (
                    <td
                      key={column.key}
                      className={cellClass(column)}
                      data-phone-label={column.phoneLabel}
                    >
                      {content(column, row, index === 0)}
                    </td>
                  ))}
                </tr>
              ))
            : LOADING_ROWS.map((n) => (
                <tr key={n} aria-hidden="true">
                  {columns.map((column) => (
                    <td key={column.key} className={cellClass(column)}>
                      <span className="cd-skeleton" />
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
        {total && rows && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={columns.length - 1}>
                {total.label}
              </th>
              <td className="is-numeric">{total.value}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </>
  );
}

/** Previous and Next for a list the server pages. Hidden while everything fits on one page. */
export function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}): React.ReactElement | null {
  if (total <= pageSize) return null;
  const last = Math.min(page * pageSize, total);
  return (
    <nav className="cd-pager" aria-label="Pages">
      <span aria-live="polite">
        {(page - 1) * pageSize + 1} to {last} of {total}
      </span>
      <div>
        <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button disabled={last >= total} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
