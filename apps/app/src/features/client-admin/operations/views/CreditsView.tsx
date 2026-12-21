import { useState } from 'react';
import { parseCustomer, type ApiCustomer } from '@repo/ui/api/contracts';
import { Button } from '../../../../components/shared';
import { formatMoney } from '../../../api/decimal';
import { parseCustomerLedger } from '../../../api/operations';
import { OperationDetail } from '../OperationDetail';
import { OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { ledgerDate, statusLabel } from '../operation-data';

function CustomerLedger({ customer, close }: { customer: ApiCustomer; close: () => void }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const query = new URLSearchParams({ limit: '50' });
  if (cursor) query.set('cursor', cursor);

  return (
    <OperationDetail
      key={cursor ?? 'first'}
      title={`Ledger for ${customer.displayName}`}
      path={`/api/v1/customers/${encodeURIComponent(customer.id)}/ledger?${query}`}
      parse={parseCustomerLedger}
      onClose={close}
    >
      {(ledger) => {
        const currency = customer.currency ?? ledger.data[0]?.currency;
        const amount = (value: string) => (currency ? formatMoney(value, currency) : '—');
        const figures = [
          ['Balance', ledger.balance],
          ['0–7 days', ledger.aging.days0to7],
          ['8–14 days', ledger.aging.days8to14],
          ['15–30 days', ledger.aging.days15to30],
          ['Over 30 days', ledger.aging.over30],
        ];
        return (
          <div className="space-y-gutter-md">
            <dl className="flex flex-wrap gap-gutter-lg rounded-lg bg-surface-container-low p-gutter-md">
              {figures.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-label-md text-on-surface-variant">{label}</dt>
                  <dd className="font-mono tabular-nums">{amount(value)}</dd>
                </div>
              ))}
            </dl>
            {ledger.data.length ? (
              <OperationTable
                title="Customer ledger entries"
                rows={ledger.data}
                rowKey={(row) => row.id}
                columns={[
                  { heading: 'When', cell: (row) => ledgerDate(row.createdAt) },
                  { heading: 'Entry', cell: (row) => statusLabel(row.entryType) },
                  {
                    heading: 'Amount',
                    cell: (row) => formatMoney(row.amount, row.currency),
                    numeric: true,
                  },
                  {
                    heading: 'Running balance',
                    cell: (row) => formatMoney(row.runningBalance, row.currency),
                    numeric: true,
                  },
                ]}
              />
            ) : (
              <p className="text-body-md text-on-surface-variant">No ledger entries</p>
            )}
            <div className="flex gap-gutter-sm">
              {cursor && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setCursors(cursors.slice(0, -1))}
                >
                  Previous entries
                </Button>
              )}
              {ledger.page.nextCursor && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const next = ledger.page.nextCursor;
                    if (next) setCursors([...cursors, next]);
                  }}
                >
                  Next entries
                </Button>
              )}
            </div>
          </div>
        );
      }}
    </OperationDetail>
  );
}

export default function CreditsView() {
  const [customer, select] = useState<ApiCustomer | null>(null);
  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Customers"
        emptyTitle="No customers"
        path="/api/v1/customers"
        parse={parseCustomer}
        columns={[
          {
            heading: 'Customer',
            cell: (row) => (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => select(row)}
                aria-label={`View ${row.displayName}`}
              >
                {row.displayName}
              </Button>
            ),
          },
          { heading: 'Status', cell: (row) => statusLabel(row.status) },
          {
            heading: 'Credit ceiling',
            cell: (row) =>
              row.creditCeiling !== null && row.currency
                ? formatMoney(row.creditCeiling, row.currency)
                : '—',
            numeric: true,
          },
        ]}
      />
      {customer && (
        <CustomerLedger key={customer.id} customer={customer} close={() => select(null)} />
      )}
    </div>
  );
}
