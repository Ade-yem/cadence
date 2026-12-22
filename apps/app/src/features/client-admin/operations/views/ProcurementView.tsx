import { useState } from 'react';
import type { ProcurementReceiptDto, PurchaseOrderDto } from '@repo/shared';
import { ModalFacts, ModalSection } from '@repo/ui/component/Modal';
import { Button } from '../../../../components/shared';
import { formatMoney, formatQuantity } from '../../../api/decimal';
import { parsePurchaseOrder, parseReceipt } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { RecordModal } from '../RecordModal';
import { ledgerDate, statusLabel, useOperationNames } from '../operation-data';

export default function ProcurementView() {
  const { departmentName, itemName } = useOperationNames();
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [receipt, selectReceipt] = useState<ProcurementReceiptDto | null>(null);
  const [order, selectOrder] = useState<PurchaseOrderDto | null>(null);

  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Receipts"
        emptyTitle="No receipts"
        path="/api/v1/procurement/receipts"
        parse={parseReceipt}
        onRowClick={selectReceipt}
        columns={[
          {
            heading: 'Receipt',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => selectReceipt(row)}
                aria-label={`View ${row.number}`}
              >
                {row.number}
              </Button>
            ),
          },
          { heading: 'Supplier reference', cell: (row) => row.supplierReference },
          { heading: 'Department', cell: (row) => departmentName(row.departmentId) },
          { heading: 'Received', cell: (row) => row.receivedOn },
          { heading: 'Status', cell: (row) => statusLabel(row.status) },
          {
            heading: 'Total',
            cell: (row) => formatMoney(row.totalAmount, row.currency),
            numeric: true,
          },
        ]}
      />
      <OffsetList
        title="Purchase orders"
        emptyTitle="No purchase orders"
        path="/api/v1/procurement/purchase-orders"
        parse={parsePurchaseOrder}
        onRowClick={selectOrder}
        columns={[
          {
            heading: 'Purchase order',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => selectOrder(row)}
                aria-label={`View ${row.number}`}
              >
                {row.number}
              </Button>
            ),
          },
          { heading: 'Department', cell: (row) => departmentName(row.departmentId) },
          { heading: 'Expected', cell: (row) => row.expectedOn ?? '—' },
          {
            heading: 'Status',
            cell: (row) => (
              <div className="flex items-center gap-gutter-sm">
                {statusLabel(row.status)}
                {(row.status === 'OPEN' || row.status === 'PARTIALLY_RECEIVED') &&
                  row.expectedOn &&
                  row.expectedOn < today && (
                    <span className="rounded-full bg-tertiary-container px-gutter-sm py-gutter-xs text-label-md text-on-tertiary-container">
                      Overdue
                    </span>
                  )}
              </div>
            ),
          },
        ]}
      />
      {receipt && (
        <RecordModal
          key={receipt.id}
          title={`Receipt ${receipt.number}`}
          path={`/api/v1/procurement/receipts/${encodeURIComponent(receipt.id)}`}
          parse={parseReceipt}
          onClose={() => selectReceipt(null)}
        >
          {(data) => (
            <div className="divide-y divide-outline-variant">
              <ModalSection title="Receipt">
                <ModalFacts
                  items={[
                    { label: 'Status', value: statusLabel(data.status) },
                    { label: 'Supplier reference', value: data.supplierReference },
                    { label: 'Department', value: departmentName(data.departmentId) },
                    { label: 'Received on', value: data.receivedOn },
                    { label: 'Total', value: formatMoney(data.totalAmount, data.currency) },
                    { label: 'Notes', value: data.notes ?? '—' },
                  ]}
                />
                {data.reversalReason && (
                  <p className="text-body-md">Reversed: {data.reversalReason}</p>
                )}
                {data.reversesReceiptId && (
                  <p className="text-body-md">This entry reverses an earlier receipt.</p>
                )}
              </ModalSection>
              <ModalSection title="Lines">
                <OperationTable
                  title="Receipt lines"
                  rows={data.lines}
                  rowKey={(row) => row.id}
                  columns={[
                    { heading: 'Item', cell: (row) => itemName(row.itemId) },
                    {
                      heading: 'Quantity',
                      cell: (row) => formatQuantity(row.quantity),
                      numeric: true,
                    },
                    {
                      heading: 'Unit cost',
                      cell: (row) => formatMoney(row.unitCost, data.currency),
                      numeric: true,
                    },
                    {
                      heading: 'Line total',
                      cell: (row) => formatMoney(row.lineTotal, data.currency),
                      numeric: true,
                    },
                  ]}
                />
              </ModalSection>
            </div>
          )}
        </RecordModal>
      )}
      {order && (
        <RecordModal
          key={order.id}
          title={`Purchase order ${order.number}`}
          path={`/api/v1/procurement/purchase-orders/${encodeURIComponent(order.id)}`}
          parse={parsePurchaseOrder}
          onClose={() => selectOrder(null)}
        >
          {(data) => (
            <div className="divide-y divide-outline-variant">
              <ModalSection title="Order">
                <ModalFacts
                  items={[
                    { label: 'Status', value: statusLabel(data.status) },
                    { label: 'Department', value: departmentName(data.departmentId) },
                    { label: 'Expected', value: data.expectedOn ?? '—' },
                    { label: 'Raised', value: ledgerDate(data.createdAt) },
                    { label: 'Notes', value: data.notes ?? '—' },
                  ]}
                />
                {data.cancelReason && (
                  <p className="text-body-md">Cancelled: {data.cancelReason}</p>
                )}
              </ModalSection>
              <ModalSection title="Lines">
                <OperationTable
                  title="Purchase order lines"
                  rows={data.lines}
                  rowKey={(row) => row.id}
                  columns={[
                    { heading: 'Item', cell: (row) => itemName(row.itemId) },
                    {
                      heading: 'Ordered',
                      cell: (row) => formatQuantity(row.orderedQuantity),
                      numeric: true,
                    },
                    {
                      heading: 'Received',
                      cell: (row) => formatQuantity(row.receivedQuantity),
                      numeric: true,
                    },
                    {
                      heading: 'Expected unit cost',
                      cell: (row) => formatMoney(row.expectedUnitCost, data.currency),
                      numeric: true,
                    },
                  ]}
                />
              </ModalSection>
              <ModalSection title="Receipts">
                {data.receipts?.length ? (
                  <OperationTable
                    title="Purchase order receipts"
                    rows={data.receipts}
                    rowKey={(row) => row.id}
                    columns={[
                      { heading: 'Receipt', cell: (row) => row.number },
                      { heading: 'Received', cell: (row) => row.receivedOn },
                      { heading: 'Status', cell: (row) => statusLabel(row.status) },
                      {
                        heading: 'Total',
                        cell: (row) => formatMoney(row.totalAmount, row.currency),
                        numeric: true,
                      },
                    ]}
                  />
                ) : (
                  <p className="text-body-md text-on-surface-variant">Nothing received yet.</p>
                )}
              </ModalSection>
            </div>
          )}
        </RecordModal>
      )}
    </div>
  );
}
