/** @file Deliveries: what suppliers brought, and one delivery in a panel, where it can be reversed. */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { ProcurementReceiptDto } from '@repo/shared';
import {
  Button,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  ModalFooter,
  Notice,
  Pager,
  Panel,
  SearchField,
  Section,
  SelectField,
  Status,
} from '@repo/ui/kit';
import { formatMoney } from '../../../api/decimal';
import { parseReceipt } from '../../../api/operations';
import { DATE_OPTIONS, dateOnly, dayKey, fromDate, measure, whenExactly } from '../common';
import {
  can,
  useDebounced,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { ReasonDialog } from '../ReasonDialog';
import { goodsText } from './model';
import { PurchasingHeader, base } from './purchasing';

const PAGE_SIZE = 25;

function DeliveryStatus({ receipt }: { receipt: ProcurementReceiptDto }) {
  return receipt.status === 'REVERSED' ? (
    <Status tone="problem">Reversed</Status>
  ) : (
    <Status tone="done">Received</Status>
  );
}

function DeliveryDrawer({
  context,
  id,
  onClose,
  onChanged,
}: {
  context: LiveContext;
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const path = `/api/v1/procurement/receipts/${encodeURIComponent(id)}`;
  const { data: receipt, error, reload } = useResource(context, path, parseReceipt);
  const [reversing, setReversing] = useState(false);
  const reverse = useSubmit(context);
  if (reversing && receipt)
    return (
      <ReasonDialog
        title={`Reverse ${receipt.number}?`}
        message={`${goodsText(receipt.lines)} leaves the store. The delivery stays in the records, marked reversed.`}
        placeholder="For example: recorded twice"
        confirmLabel="Reverse delivery"
        keepLabel="Keep delivery"
        busy={reverse.busy}
        error={
          reverse.errorCode === 'STOCK_INSUFFICIENT'
            ? 'Some of this has been used already, so there is not enough left in the store to take it back.'
            : reverse.error
        }
        onClose={() => setReversing(false)}
        onConfirm={async (reason) => {
          const done = await reverse.submit(`${path}/reverse`, { reason }, parseReceipt);
          if (!done) return;
          toast.success(`${receipt.number} reversed`);
          onChanged();
        }}
      />
    );
  return (
    <Modal
      open
      placement="side"
      title={receipt?.number ?? 'Delivery'}
      description={receipt ? `${receipt.supplierName}, ${dateOnly(receipt.receivedOn)}` : undefined}
      onClose={onClose}
      footer={
        receipt?.status === 'POSTED' &&
        !receipt.reversesReceiptId &&
        can(context.session, 'ledger:reverse') && (
          <ModalFooter>
            <Button onClick={() => setReversing(true)}>Reverse delivery</Button>
          </ModalFooter>
        )
      }
    >
      {!receipt ? (
        error ? (
          <Notice
            tone="problem"
            title="Couldn’t load this delivery"
            action={<Button onClick={reload}>Try again</Button>}
          >
            {error}
          </Notice>
        ) : (
          <p role="status">Loading the delivery…</p>
        )
      ) : (
        <>
          <Facts
            items={[
              { label: 'Status', value: <DeliveryStatus receipt={receipt} /> },
              {
                label: 'Purchase order',
                value: receipt.purchaseOrderId ? (
                  <Link to={`${base(context)}/purchase-orders?order=${receipt.purchaseOrderId}`}>
                    {receipt.purchaseOrderNumber}
                  </Link>
                ) : (
                  'None'
                ),
              },
              { label: 'Supplier’s reference', value: receipt.supplierReference },
              {
                label: 'Recorded',
                value: `${receipt.createdByName}, ${whenExactly(receipt.createdAt)}`,
              },
              ...(receipt.reversalReason
                ? [{ label: 'Why it was reversed', value: receipt.reversalReason }]
                : []),
            ]}
          />
          <Section title="Items">
            <Facts
              items={[
                ...receipt.lines.map((line) => ({
                  label: `${line.itemName}, ${measure(line.quantity, line.uom)} at ${formatMoney(line.unitCost, receipt.currency)}`,
                  value: formatMoney(line.lineTotal, receipt.currency),
                })),
                {
                  label: 'Total',
                  value: formatMoney(receipt.totalAmount, receipt.currency),
                  total: true,
                },
              ]}
            />
          </Section>
          {receipt.notes && (
            <Section title="Notes">
              <p>{receipt.notes}</p>
            </Section>
          )}
        </>
      )}
    </Modal>
  );
}

export function DeliveriesPage({ context }: { context: LiveContext }): React.ReactElement {
  const [params, setParams] = useAddress();
  const openId = params.get('delivery');
  const [query, setQuery] = useState('');
  const [date, setDate] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${date}|${search}`);
  const list = usePagedList(context, '/api/v1/procurement/receipts', parseReceipt, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(() => {
      const from = fromDate(date);
      return {
        deliveriesOnly: 'true',
        search: search || undefined,
        from: from && dayKey(new Date(from)),
      };
    }, [search, date]),
  });
  return (
    <>
      <PurchasingHeader context={context} tab="deliveries" />
      <Panel>
        <FilterBar>
          <SearchField
            label="Delivery number, supplier or reference"
            value={query}
            onChange={setQuery}
          />
          <SelectField
            label="Date"
            hideLabel
            value={date}
            onChange={setDate}
            options={DATE_OPTIONS}
          />
        </FilterBar>
        <DataTable
          label="Deliveries"
          rows={list.rows}
          rowKey={(receipt) => receipt.id}
          onOpen={(receipt) => setParams({ delivery: receipt.id })}
          error={list.error}
          onRetry={list.reload}
          empty={
            search || date
              ? {
                  title: search ? `Nothing matches “${search}”` : 'Nothing arrived then',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setDate('');
                      }}
                    >
                      Show all deliveries
                    </Button>
                  ),
                }
              : {
                  title: 'No deliveries yet',
                  text: 'Record one when goods arrive. Stock goes up as soon as you save.',
                }
          }
          columns={[
            {
              key: 'delivery',
              header: 'Delivery',
              phone: 'title',
              cell: (receipt) => (
                <>
                  {receipt.number}
                  <small>{receipt.supplierName}</small>
                </>
              ),
            },
            {
              key: 'items',
              header: 'Items',
              phone: 'detail',
              cell: (receipt) => goodsText(receipt.lines),
            },
            {
              key: 'reference',
              header: 'Supplier’s reference',
              cell: (receipt) => receipt.supplierReference,
            },
            {
              key: 'received',
              header: 'Received',
              cell: (receipt) => dateOnly(receipt.receivedOn),
            },
            {
              key: 'status',
              header: 'Status',
              phone: 'status',
              cell: (receipt) => <DeliveryStatus receipt={receipt} />,
            },
            {
              key: 'total',
              header: 'Total',
              numeric: true,
              phone: 'value',
              cell: (receipt) => formatMoney(receipt.totalAmount, receipt.currency),
            },
          ]}
        />
        {list.pageInfo && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={setPage}
          />
        )}
      </Panel>
      {openId && (
        <DeliveryDrawer
          key={openId}
          context={context}
          id={openId}
          onClose={() => setParams({ delivery: null })}
          onChanged={() => {
            setParams({ delivery: null });
            list.reload();
          }}
        />
      )}
    </>
  );
}
