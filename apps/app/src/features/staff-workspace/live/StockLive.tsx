/**
 * @file Raw-material stock balances and movement history for the Manager workspace.
 */
import React, { useMemo, useState } from 'react';
import type { InventoryBalanceDto } from '@repo/shared';
import { formatQuantity } from '../../api/decimal';
import { parseInventoryBalance, parseInventoryMovement } from '../../api/operations';
import { DetailPanel, FilterBar, ListState, PageHeader, StatusChip } from './kit';
import { can, useKeysetList, usePagedList, type LiveContext } from './kit-hooks';

const movementLabel = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

const signedQuantity = (delta: string) => {
  const formatted = formatQuantity(delta);
  return delta.startsWith('-') ? formatted : `+${formatted}`;
};

export function StockPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const canMovements = can(session, 'inventory:movements:read');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<InventoryBalanceDto | null>(null);

  const balances = usePagedList(context, '/api/v1/inventory/balances', parseInventoryBalance, {
    page,
    pageSize: 50,
    params: {
      departmentId: session.departmentId,
      itemType: 'RAW_MATERIAL',
    },
  });

  const movements = useKeysetList(context, '/api/v1/inventory/movements', parseInventoryMovement, {
    limit: 50,
    params: selected ? { departmentId: selected.departmentId, itemId: selected.itemId } : undefined,
    enabled: canMovements && selected !== null,
  });

  const rows = balances.rows ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.itemName.toLowerCase().includes(q));
  }, [rows, search]);

  const kicker = `${session.departmentName ?? 'Manager workspace'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Raw-material stock"
        description="On-hand balances derived from recorded stock movements."
      />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter materials"
          searchLabel="Search materials"
          totalCount={balances.pageInfo?.totalRecords ?? filtered.length}
        />

        <ListState
          list={{
            rows: balances.rows ? filtered : null,
            error: balances.error,
            reload: balances.reload,
          }}
          empty="No raw-material balances recorded yet."
        >
          <div className="pg-list">
            {filtered.map((item) => (
              <button
                key={`${item.departmentId}:${item.itemId}`}
                type="button"
                className="pg-row pg-row-btn"
                aria-label={`${item.itemName} · ${formatQuantity(item.quantity)} ${item.uom}`}
                onClick={() => setSelected(item)}
              >
                <div className="pg-row-main">
                  <p className="pg-row-title">{item.itemName}</p>
                  <p className="pg-row-sub">{item.departmentName}</p>
                </div>
                <div className="pg-row-meta">
                  <span className="pg-amount">{formatQuantity(item.quantity)}</span>
                  <span className="pg-mono">{item.uom}</span>
                </div>
              </button>
            ))}
          </div>
          {balances.pageInfo && balances.pageInfo.totalPages > 1 ? (
            <div className="pg-pagination">
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pg-mono">
                Page {balances.pageInfo.page} of {balances.pageInfo.totalPages}
              </span>
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={page >= balances.pageInfo.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </ListState>
      </section>

      <DetailPanel
        open={selected !== null}
        title={selected ? selected.itemName : ''}
        kicker={selected ? selected.departmentName : undefined}
        subtitle={
          selected ? `On hand: ${formatQuantity(selected.quantity)} ${selected.uom}` : undefined
        }
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <dl className="pg-dl">
              <div>
                <dt>On hand</dt>
                <dd className="pg-mono">{formatQuantity(selected.quantity)}</dd>
              </div>
              <div>
                <dt>Unit</dt>
                <dd className="pg-mono">{selected.uom}</dd>
              </div>
            </dl>

            {canMovements ? (
              <div className="pg-wrap" style={{ gap: '12px' }}>
                <h3 className="pg-card-title">Movement history</h3>
                <ListState
                  list={{ rows: movements.rows, error: movements.error, reload: movements.reload }}
                  empty="No movements recorded for this material."
                >
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th>Movement</th>
                        <th>When</th>
                        <th className="is-num">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(movements.rows ?? []).map((mov) => (
                        <tr key={mov.id}>
                          <td>
                            <StatusChip
                              tone={mov.quantityDelta.startsWith('-') ? 'muted' : 'posted'}
                              label={movementLabel(mov.movementType)}
                            />
                          </td>
                          <td className="pg-mono">
                            {new Date(mov.createdAt).toLocaleDateString()}
                          </td>
                          <td className="is-num">{signedQuantity(mov.quantityDelta)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {movements.hasMore ? (
                    <button
                      type="button"
                      className="pg-btn pg-btn-quiet"
                      disabled={movements.loadingMore}
                      onClick={() => void movements.loadMore()}
                    >
                      {movements.loadingMore ? 'Loading…' : 'Load more'}
                    </button>
                  ) : null}
                </ListState>
              </div>
            ) : null}
          </>
        ) : null}
      </DetailPanel>
    </div>
  );
}
