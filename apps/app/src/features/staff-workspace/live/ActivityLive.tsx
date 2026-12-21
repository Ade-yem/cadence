/**
 * @file Department activity feed: grouped by day, filterable by type, keyset-paginated.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ActivityItemDto, ActivityType } from '@repo/shared';
import { formatMoney } from '../../api/decimal';
import { parseActivityItem } from '../../api/operations';
import { FilterBar, ListState, PageHeader, StatusChip, type ChipTone } from './kit';
import { useKeysetList, type LiveContext } from './kit-hooks';

const TYPE_GROUPS: { value: string; label: string; types?: ActivityType[] }[] = [
  { value: 'ALL', label: 'All' },
  {
    value: 'DELIVERIES',
    label: 'Deliveries',
    types: ['RECEIPT_POSTED', 'RECEIPT_REVERSED'],
  },
  {
    value: 'CASH',
    label: 'Cash',
    types: ['CASH_RECORDED', 'CASH_APPROVED', 'CASH_REJECTED', 'CASH_REVERSED'],
  },
  {
    value: 'POS',
    label: 'Purchase orders',
    types: ['PO_RAISED', 'PO_CANCELLED'],
  },
  {
    value: 'STOCK',
    label: 'Counts & adjustments',
    types: ['COUNT_RECORDED', 'STOCK_ADJUSTED'],
  },
  {
    value: 'SHIFTS',
    label: 'Shifts',
    types: ['SHIFT_OPENED', 'HANDOVER_SUBMITTED', 'SHIFT_SEALED'],
  },
];

const statusTone = (status: string): ChipTone => {
  if (status === 'POSTED' || status === 'APPROVED' || status === 'SEALED' || status === 'RECORDED')
    return 'posted';
  if (status === 'PENDING_APPROVAL' || status === 'OPEN' || status === 'DRAFT_HANDOVER')
    return 'pending';
  return 'muted';
};

const targetPath = (base: string, kind: string) => {
  if (kind === 'receipt') return `${base}/records`;
  if (kind === 'purchase_order') return `${base}/purchase-orders`;
  if (kind === 'expense') return `${base}/expenses`;
  if (kind === 'count' || kind === 'adjustment') return `${base}/stock`;
  if (kind === 'shift') return `${base}/shift`;
  return base;
};

export function ActivityPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const [group, setGroup] = useState('ALL');
  const [search, setSearch] = useState('');

  const activeGroup = TYPE_GROUPS.find((g) => g.value === group);
  const feed = useKeysetList(context, '/api/v1/activity', parseActivityItem, {
    limit: 50,
    params: activeGroup?.types ? { types: activeGroup.types } : undefined,
  });

  const filtered = useMemo(() => {
    const rows = feed.rows ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.actorName.toLowerCase().includes(q) ||
        i.status.toLowerCase().includes(q)
    );
  }, [feed.rows, search]);

  const groupedByDay = useMemo(() => {
    const groups: { day: string; items: ActivityItemDto[] }[] = [];
    for (const item of filtered) {
      const day = item.occurredAt.slice(0, 10);
      const existing = groups.find((g) => g.day === day);
      if (existing) existing.items.push(item);
      else groups.push({ day, items: [item] });
    }
    return groups;
  }, [filtered]);

  const kicker = `${session.departmentName ?? 'Store'} · ${session.branchName}`;
  const base = `/workspace/${session.departmentId}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Activity"
        description="Time-ordered operational records for your department."
      />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter activity"
          searchLabel="Search activity"
          activeTab={group}
          onTabChange={setGroup}
          tabs={TYPE_GROUPS.map((g) => ({ value: g.value, label: g.label }))}
          totalCount={filtered.length}
        />

        <ListState
          list={{ rows: feed.rows ? filtered : null, error: feed.error, reload: feed.reload }}
          empty="No activity recorded yet."
        >
          <div className="pg-list">
            {groupedByDay.map(({ day, items }) => (
              <div key={day} className="pg-day-group">
                <h2 className="pg-day-heading">{day}</h2>
                {items.map((item) => (
                  <Link
                    key={`${item.type}:${item.id}`}
                    to={targetPath(base, item.target.kind)}
                    className="pg-row pg-row-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <div className="pg-row-main">
                      <p className="pg-row-title">{item.title}</p>
                      <p className="pg-row-sub">
                        <span className="pg-mono">
                          {new Date(item.occurredAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>{' '}
                        · {item.actorName}
                      </p>
                    </div>
                    <div className="pg-row-meta">
                      <StatusChip tone={statusTone(item.status)} label={item.status} />
                      {item.amount && item.currency ? (
                        <span className="pg-amount">
                          {formatMoney(item.amount, item.currency)}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                ))}
              </div>
            ))}
          </div>
          {feed.hasMore ? (
            <div className="pg-pagination">
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={feed.loadingMore}
                onClick={() => void feed.loadMore()}
              >
                {feed.loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          ) : null}
        </ListState>
      </section>
    </div>
  );
}
