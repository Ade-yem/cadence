import { useId, type ReactNode } from 'react';
import { EmptyState, ErrorState } from '../../../components/shared';

export function OperationPanel({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="min-w-0 space-y-gutter-md rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-lg"
    >
      <h2 id={heading} className="text-headline-md">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function OperationState({
  loading,
  error,
  forbidden,
  emptyTitle,
  retry,
  children,
}: {
  loading?: boolean;
  error?: string | null;
  forbidden?: boolean;
  emptyTitle?: string;
  retry: () => void;
  children?: ReactNode;
}) {
  if (loading)
    return (
      <p role="status" className="text-body-md text-on-surface-variant">
        Loading records…
      </p>
    );
  if (forbidden) {
    return (
      <ErrorState
        variant="unauthorized"
        title="Permission denied"
        description="Your account cannot view these records."
      />
    );
  }
  if (error) {
    return <ErrorState title="Could not load records" description={error} onRetry={retry} />;
  }
  if (emptyTitle) return <EmptyState variant="custom" title={emptyTitle} />;
  return children;
}

export interface Column<T> {
  heading: string;
  cell: (row: T) => ReactNode;
  numeric?: boolean;
}

export function OperationTable<T>({
  title,
  rows,
  rowKey,
  columns,
}: {
  title: string;
  rows: readonly T[];
  rowKey: (row: T) => string;
  columns: readonly Column<T>[];
}) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={title} className="w-full text-left text-body-md">
        <thead className="border-b border-outline-variant bg-surface-container-low text-label-md text-on-surface-variant">
          <tr>
            {columns.map(({ heading, numeric }) => (
              <th
                key={heading}
                scope="col"
                className={
                  numeric ? 'px-gutter-md py-gutter-sm text-right' : 'px-gutter-md py-gutter-sm'
                }
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map(({ heading, cell, numeric }) => (
                <td
                  key={heading}
                  className={
                    numeric
                      ? 'whitespace-nowrap px-gutter-md py-gutter-sm text-right font-mono tabular-nums'
                      : 'px-gutter-md py-gutter-sm'
                  }
                >
                  {cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
