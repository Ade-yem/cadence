import { formatQuantity } from '../../../api/decimal';
import { parseInventoryBalance, parseInventoryMovement } from '../../../api/operations';
import { KeysetList, OffsetList } from '../OperationLists';
import { ledgerDate, statusLabel, useOperationNames } from '../operation-data';

export default function InventoryView() {
  const { itemName, departmentName } = useOperationNames();
  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Stock balances"
        emptyTitle="No stock balances"
        path="/api/v1/inventory/balances"
        parse={parseInventoryBalance}
        rowKey={(row) => `${row.departmentId}:${row.itemId}`}
        columns={[
          { heading: 'Department', cell: (row) => row.departmentName },
          { heading: 'Item', cell: (row) => row.itemName },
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
    </div>
  );
}
