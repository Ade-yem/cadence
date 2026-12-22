import { useState } from 'react';
import { Modal, ModalFacts, ModalSection } from '@repo/ui/component/Modal';
import { parseCustomer, type ApiCustomer } from '@repo/ui/api/contracts';
import type { CustomerLedgerDto } from '@repo/shared';
import { Button } from '../../../../components/shared';
import { formatMoney } from '../../../api/decimal';
import { parseCustomerLedger, parseOrder } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { RecordModal } from '../RecordModal';
import { ledgerDate, statusLabel } from '../operation-data';
import { OrderDetailBody } from './OrderDetailBody';

type Entry = CustomerLedgerDto['data'][number];

function CustomerLedger({ customer, close }: { customer: ApiCustomer; close: () => void }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [entry, openEntry] = useState<Entry | null>(null);
  const [orderId, openOrder] = useState<string | null>(null);
  const cursor = cursors.at(-1);
  const query = new URLSearchParams({ limit: '50' });
  if (cursor) query.set('cursor', cursor);

  return (
    <>
      <RecordModal
        title={`Ledger for ${customer.displayName}`}
        path={`/api/v1/customers/${encodeURIComponent(customer.id)}/ledger?${query}`}
        parse={parseCustomerLedger}
        size="xl"
        onClose={close}
      >
        {(ledger) => {
          const currency = customer.currency ?? ledger.data[0]?.currency;
          const amount = (value: string) => (currency ? formatMoney(value, currency) : '—');
          return (
            <div className="space-y-gutter-md">
              <ModalFacts
                items={[
                  { label: 'Balance', value: amount(ledger.balance) },
                  { label: '0–7 days', value: amount(ledger.aging.days0to7) },
                  { label: '8–14 days', value: amount(ledger.aging.days8to14) },
                  { label: '15–30 days', value: amount(ledger.aging.days15to30) },
                  { label: 'Over 30 days', value: amount(ledger.aging.over30) },
                ]}
              />
              {ledger.data.length ? (
                <OperationTable
                  title="Customer ledger entries"
                  rows={ledger.data}
                  rowKey={(row) => row.id}
                  onRowClick={openEntry}
                  columns={[
                    {
                      heading: 'When',
                      cell: (row) => (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEntry(row)}
                          aria-label={`View entry ${ledgerDate(row.createdAt)}`}
                        >
                          {ledgerDate(row.createdAt)}
                        </Button>
                      ),
                    },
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
      </RecordModal>
      {entry && (
        <RecordModalEntry
          entry={entry}
          close={() => openEntry(null)}
          viewOrder={(id) => openOrder(id)}
        />
      )}
      {orderId && (
        <RecordModal
          key={orderId}
          title="Order"
          path={`/api/v1/orders/${encodeURIComponent(orderId)}`}
          parse={parseOrder}
          onClose={() => openOrder(null)}
        >
          {(order) => <OrderDetailBody order={order} />}
        </RecordModal>
      )}
    </>
  );
}

function RecordModalEntry({
  entry,
  close,
  viewOrder,
}: {
  entry: Entry;
  close: () => void;
  viewOrder: (orderId: string) => void;
}) {
  return (
    <Modal open onClose={close} title={`Ledger entry · ${statusLabel(entry.entryType)}`} size="sm">
      <ModalSection title="Entry">
        <ModalFacts
          items={[
            { label: 'Amount', value: formatMoney(entry.amount, entry.currency) },
            { label: 'Running balance', value: formatMoney(entry.runningBalance, entry.currency) },
            { label: 'When', value: ledgerDate(entry.createdAt) },
          ]}
        />
        {entry.orderId && (
          <Button size="sm" variant="secondary" onClick={() => viewOrder(entry.orderId!)}>
            View order
          </Button>
        )}
      </ModalSection>
    </Modal>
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
        onRowClick={select}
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
