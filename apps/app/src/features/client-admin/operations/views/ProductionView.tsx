import { useState } from 'react';
import type { ProductionBatchDto } from '@repo/shared';
import { ModalFacts, ModalSection } from '@repo/ui/component/Modal';
import { Button } from '../../../../components/shared';
import { formatQuantity } from '../../../api/decimal';
import { parseBatch } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { RecordModal } from '../RecordModal';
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
        onRowClick={select}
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
          {
            heading: 'Transfer',
            cell: (row) => (row.transfer ? statusLabel(row.transfer.status) : 'Not sent'),
          },
        ]}
      />
      {selected && (
        <RecordModal
          key={selected.id}
          title={`Batch ${selected.number}`}
          path={`/api/v1/production/batches/${encodeURIComponent(selected.id)}`}
          parse={parseBatch}
          onClose={() => select(null)}
        >
          {(batch) => (
            <div className="divide-y divide-outline-variant">
              <ModalSection title="Movement">
                <ModalFacts
                  items={[
                    { label: 'From', value: departmentName(batch.sourceDepartmentId) },
                    {
                      label: 'To',
                      value: batch.destinationDepartmentId
                        ? departmentName(batch.destinationDepartmentId)
                        : 'Not sent yet',
                    },
                    {
                      label: 'Transfer',
                      value: batch.transfer
                        ? `${batch.transfer.number} · ${statusLabel(batch.transfer.status)}`
                        : 'Not sent yet',
                    },
                    { label: 'Status', value: statusLabel(batch.status) },
                  ]}
                />
                {batch.reversalReason && (
                  <p className="text-body-md">Reversed: {batch.reversalReason}</p>
                )}
              </ModalSection>
              <ModalSection title="Materials used">
                <OperationTable
                  title="Batch materials"
                  rows={batch.materials}
                  rowKey={(row) => row.itemId}
                  columns={[
                    { heading: 'Material', cell: (row) => itemName(row.itemId) },
                    {
                      heading: 'Quantity',
                      cell: (row) => formatQuantity(row.quantity),
                      numeric: true,
                    },
                  ]}
                />
              </ModalSection>
              <ModalSection title="Output and yield">
                <OperationTable
                  title="Batch output"
                  rows={batch.outputs}
                  rowKey={(row) => row.itemId}
                  columns={[
                    { heading: 'Output', cell: (row) => itemName(row.itemId) },
                    {
                      heading: 'Actual',
                      cell: (row) => formatQuantity(row.quantity),
                      numeric: true,
                    },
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
              </ModalSection>
              <ModalSection title="Waste">
                {batch.waste.length ? (
                  <OperationTable
                    title="Batch waste"
                    rows={batch.waste}
                    rowKey={(row) => `${row.itemId}:${row.reason}`}
                    columns={[
                      { heading: 'Waste', cell: (row) => itemName(row.itemId) },
                      { heading: 'Reason', cell: (row) => statusLabel(row.reason) },
                      { heading: 'Note', cell: (row) => row.note ?? '—' },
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
              </ModalSection>
            </div>
          )}
        </RecordModal>
      )}
    </div>
  );
}
