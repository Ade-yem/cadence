import { useState } from 'react';
import type { ProductionBatchDto } from '@repo/shared';
import { Button } from '../../../../components/shared';
import { formatQuantity } from '../../../api/decimal';
import { parseBatch } from '../../../api/operations';
import { OperationDetail } from '../OperationDetail';
import { OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { ledgerDate, statusLabel, useOperationNames } from '../operation-data';

export default function ProductionView() {
  const [selected, select] = useState<ProductionBatchDto | null>(null);
  const { itemName, departmentName } = useOperationNames();
  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Batches"
        emptyTitle="No batches"
        path="/api/v1/production/batches"
        parse={parseBatch}
        columns={[
          {
            heading: 'Batch',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => select(row)}
                aria-label={`View ${row.number}`}
              >
                {row.number}
              </Button>
            ),
          },
          { heading: 'Department', cell: (row) => departmentName(row.departmentId) },
          { heading: 'Recorded', cell: (row) => ledgerDate(row.createdAt) },
          { heading: 'Status', cell: (row) => statusLabel(row.status) },
          {
            heading: 'Yield variance',
            cell: (row) => (
              <ul>
                {row.outputs.map((output) => (
                  <li key={output.itemId}>
                    {itemName(output.itemId)} ·{' '}
                    {output.yieldVariance === null ? '—' : formatQuantity(output.yieldVariance)}
                  </li>
                ))}
              </ul>
            ),
          },
          { heading: 'Transfer', cell: (row) => statusLabel(row.transfer.status) },
        ]}
      />
      {selected && (
        <OperationDetail
          key={selected.id}
          title={`Batch ${selected.number}`}
          path={`/api/v1/production/batches/${encodeURIComponent(selected.id)}`}
          parse={parseBatch}
          onClose={() => select(null)}
        >
          {(batch) => (
            <div className="space-y-gutter-md">
              <p>
                {departmentName(batch.sourceDepartmentId)} →{' '}
                {departmentName(batch.destinationDepartmentId)}
              </p>
              <p>
                {batch.transfer.number} · {statusLabel(batch.transfer.status)}
              </p>
              <OperationTable
                title="Batch output"
                rows={batch.outputs}
                rowKey={(row) => row.itemId}
                columns={[
                  { heading: 'Output', cell: (row) => itemName(row.itemId) },
                  { heading: 'Actual', cell: (row) => formatQuantity(row.quantity), numeric: true },
                  {
                    heading: 'Expected',
                    cell: (row) =>
                      row.expectedQuantity === null ? '—' : formatQuantity(row.expectedQuantity),
                    numeric: true,
                  },
                  {
                    heading: 'Variance',
                    cell: (row) =>
                      row.yieldVariance === null ? '—' : formatQuantity(row.yieldVariance),
                    numeric: true,
                  },
                ]}
              />
              {batch.waste.length ? (
                <OperationTable
                  title="Batch waste"
                  rows={batch.waste}
                  rowKey={(row) => `${row.itemId}:${row.reason}`}
                  columns={[
                    { heading: 'Waste', cell: (row) => itemName(row.itemId) },
                    { heading: 'Reason', cell: (row) => statusLabel(row.reason) },
                    {
                      heading: 'Quantity',
                      cell: (row) => formatQuantity(row.quantity),
                      numeric: true,
                    },
                  ]}
                />
              ) : (
                <p className="text-body-md text-on-surface-variant">No waste recorded.</p>
              )}
            </div>
          )}
        </OperationDetail>
      )}
    </div>
  );
}
