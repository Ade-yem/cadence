import { useState } from 'react';
import { formatMoney } from '../../../api/decimal';
import { parsePurchaseOrder, parseReceipt } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { statusLabel, useOperationNames } from '../operation-data';

export default function ProcurementView() {
  const { departmentName } = useOperationNames();
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE'));

  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Receipts"
        emptyTitle="No receipts"
        path="/api/v1/procurement/receipts"
        parse={parseReceipt}
        columns={[
          { heading: 'Receipt', cell: (row) => row.number },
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
        columns={[
          { heading: 'Purchase order', cell: (row) => row.number },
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
    </div>
  );
}
