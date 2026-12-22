import { useState } from 'react';
import type { InventoryBalanceDto } from '@repo/shared';
import { parseKeysetPage } from '@repo/ui/api/contracts';
import { Button } from '../../../../components/shared';
import { formatQuantity } from '../../../api/decimal';
import { parseInventoryBalance, parseInventoryMovement } from '../../../api/operations';
import { KeysetList, OffsetList } from '../OperationLists';
import { OperationTable } from '../OperationPanel';
import { RecordModal } from '../RecordModal';
import { ledgerDate, statusLabel, useOperationNames } from '../operation-data';

export default function InventoryView() {
  const { itemName, departmentName } = useOperationNames();
  const [selected, select] = useState<InventoryBalanceDto | null>(null);
  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Stock balances"
        emptyTitle="No stock balances"
        path="/api/v1/inventory/balances"
        parse={parseInventoryBalance}
        rowKey={(row) => `${row.departmentId}:${row.itemId}`}
        onRowClick={select}
        columns={[
          { heading: 'Department', cell: (row) => row.departmentName },
          {
            heading: 'Item',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => select(row)}
                aria-label={`View ${row.itemName} in ${row.departmentName}`}
              >
                {row.itemName}
              </Button>
            ),
          },
          { heading: 'Units', cell: (row) => statusLabel(row.uom) },
          { heading: 'On hand', cell: (row) => formatQuantity(row.quantity), numeric: true },
        ]}
      />
      <KeysetList
        title="Recent movements"
        emptyTitle="No stock movements"
        path="/api/v1/inventory/movements"
        parse={parseInventoryMovement}
        columns={[
          { heading: 'When', cell: (row) => ledgerDate(row.createdAt) },
          { heading: 'Department', cell: (row) => departmentName(row.departmentId) },
          { heading: 'Item', cell: (row) => itemName(row.itemId) },
          { heading: 'Movement', cell: (row) => statusLabel(row.movementType) },
          {
            heading: 'Quantity change',
            cell: (row) => `${formatQuantity(row.quantityDelta)} ${statusLabel(row.uom)}`,
            numeric: true,
          },
        ]}
      />
      {selected && (
        <RecordModal
          key={`${selected.departmentId}:${selected.itemId}`}
          title={`${selected.itemName} · ${selected.departmentName}`}
          description={`On hand: ${formatQuantity(selected.quantity)} ${statusLabel(selected.uom)}`}
          path={`/api/v1/inventory/movements?${new URLSearchParams({
            departmentId: selected.departmentId,
            itemId: selected.itemId,
            limit: '25',
          })}`}
          parse={(value) => parseKeysetPage(value, parseInventoryMovement)}
          onClose={() => select(null)}
        >
          {(movements) =>
            movements.data.length ? (
              <OperationTable
                title="Item movements"
                rows={movements.data}
                rowKey={(row) => row.id}
                columns={[
                  { heading: 'When', cell: (row) => ledgerDate(row.createdAt) },
                  { heading: 'Movement', cell: (row) => statusLabel(row.movementType) },
                  {
                    heading: 'Quantity change',
                    cell: (row) => `${formatQuantity(row.quantityDelta)} ${statusLabel(row.uom)}`,
                    numeric: true,
                  },
                ]}
              />
            ) : (
              <p className="text-body-md text-on-surface-variant">No movements recorded.</p>
            )
          }
        </RecordModal>
      )}
    </div>
  );
}
