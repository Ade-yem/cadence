/**
 * @file Department incidents page (GET /api/v1/incidents, scoped by branch and department).
 */
import React, { useMemo, useState } from 'react';
import type { IncidentDto } from '@repo/shared';
import { parseIncident } from '../../api/operations';
import { DetailPanel, FilterBar, ListState, PageHeader, StatusChip, type ChipTone } from './kit';
import { usePagedList, type LiveContext } from './kit-hooks';

const SEVERITY_TONE: Record<IncidentDto['severity'], ChipTone> = {
  HIGH: 'danger',
  MEDIUM: 'pending',
  LOW: 'muted',
};

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

export function IncidentsPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<IncidentDto | null>(null);

  const list = usePagedList(context, '/api/v1/incidents', parseIncident, {
    page,
    pageSize: 50,
  });

  const rows = list.rows ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (i) =>
        i.type.toLowerCase().includes(q) ||
        i.subjectType.toLowerCase().includes(q) ||
        JSON.stringify(i.summary).toLowerCase().includes(q)
    );
  }, [rows, search]);

  const kicker = `${session.departmentName ?? 'Store'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Incidents"
        description="Operational discrepancies and alerts recorded for your department."
      />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter incidents"
          searchLabel="Search incidents"
          totalCount={list.pageInfo?.totalRecords ?? filtered.length}
        />

        <ListState
          list={{ rows: list.rows ? filtered : null, error: list.error, reload: list.reload }}
          empty="No open incidents in your department."
        >
          <div className="pg-list">
            {filtered.map((incident) => (
              <button
                key={incident.id}
                type="button"
                className="pg-row pg-row-btn"
                aria-label={`${label(incident.type)} · ${incident.severity}`}
                onClick={() => setSelected(incident)}
              >
                <div className="pg-row-main">
                  <p className="pg-row-title">{label(incident.type)}</p>
                  <p className="pg-row-sub">
                    {label(incident.subjectType)} ·{' '}
                    <span className="pg-mono">
                      {new Date(incident.createdAt).toLocaleString()}
                    </span>
                  </p>
                </div>
                <div className="pg-row-meta">
                  <StatusChip
                    tone={SEVERITY_TONE[incident.severity]}
                    label={label(incident.severity)}
                  />
                </div>
              </button>
            ))}
          </div>
          {list.pageInfo && list.pageInfo.totalPages > 1 ? (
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
                Page {list.pageInfo.page} of {list.pageInfo.totalPages}
              </span>
              <button
                type="button"
                className="pg-btn pg-btn-quiet"
                disabled={page >= list.pageInfo.totalPages}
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
        title={selected ? label(selected.type) : ''}
        kicker={selected ? `${selected.severity} severity` : undefined}
        subtitle={selected ? new Date(selected.createdAt).toLocaleString() : undefined}
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <StatusChip
              tone={SEVERITY_TONE[selected.severity]}
              label={`${label(selected.severity)} · ${label(selected.status)}`}
            />
            <dl className="pg-dl">
              <div>
                <dt>Subject</dt>
                <dd>{label(selected.subjectType)}</dd>
              </div>
              <div>
                <dt>Details</dt>
                <dd className="pg-mono">
                  {Object.entries(selected.summary)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(' · ') || '—'}
                </dd>
              </div>
            </dl>
          </>
        ) : null}
      </DetailPanel>
    </div>
  );
}
