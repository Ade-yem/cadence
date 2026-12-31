/** @file Every movement of one item in one department, newest first, in a panel. */
import React, { useMemo } from 'react';
import type { InventoryBalanceDto } from '@repo/shared';
import { Button, DataTable, Modal, Notice } from '@repo/ui/kit';
import { parseStockHistory } from '../../api/operations';
import { measure, whenExactly } from './common';
import { changeText, deltaText } from './dispatch/model';
import { useKeysetList, type LiveContext } from './kit-hooks';

export function StockMovements({
  context,
  item,
  place,
  footer,
  onClose,
}: {
  context: LiveContext;
  item: Pick<InventoryBalanceDto, 'departmentId' | 'itemId' | 'itemName' | 'uom' | 'quantity'>;
  /** Where it is, such as "Dispatch". */
  place: string;
  footer?: React.ReactNode;
  onClose: () => void;
}): React.ReactElement {
  const { departmentId, itemId, uom } = item;
  const list = useKeysetList(context, '/api/v1/inventory/history', parseStockHistory, {
    limit: 20,
    params: useMemo(() => ({ departmentId, itemId }), [departmentId, itemId]),
  });
  return (
    <Modal
      open
      placement="side"
      title={item.itemName}
      description={`${measure(item.quantity, uom)} on hand in ${place}`}
      onClose={onClose}
      footer={footer}
    >
      <DataTable
        label="Movements"
        rows={list.rows}
        rowKey={(row) => row.id}
        error={list.rows ? null : list.error}
        onRetry={list.reload}
        empty={{ title: 'Nothing has moved yet' }}
        columns={[
          {
            key: 'what',
            header: 'Movement',
            phone: 'title',
            cell: (row) => (
              <>
                {changeText(row.movementType, row.sourceNumber)}
                <small>
                  {row.createdByName}, {whenExactly(row.createdAt)}
                </small>
              </>
            ),
          },
          {
            key: 'change',
            header: 'Change',
            numeric: true,
            phone: 'value',
            cell: (row) => deltaText(row.quantityDelta, uom),
          },
          {
            key: 'balance',
            header: 'Balance',
            numeric: true,
            phone: 'status',
            cell: (row) => `${measure(row.balance, uom)}\u00a0left`,
          },
        ]}
      />
      {list.rows && list.error && <Notice tone="problem" title={list.error} />}
      {list.hasMore && (
        <div className="cd-pad">
          <Button busy={list.loadingMore} busyLabel="Loading…" onClick={() => void list.loadMore()}>
            Show older movements
          </Button>
        </div>
      )}
    </Modal>
  );
}
