/**
 * @file Reports & Audit History page backed by `/api/v1/audit-events`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { FileBarChart, Activity } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { getBusinessDisplayName } from '../business-identity';
import { describeActivity, formatRelativeTime } from '../overview/activity-copy';
import { getActivityIcon } from '../overview/activity-icons';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { usePagination, paginateArray } from '../../../hooks/usePagination';

/**
 * @description Renders tenant audit log history with search, type filter, pagination, and awaiting-API state for reconciliation/export.
 * @returns {React.ReactElement} Reports & History page.
 */
export function ReportsHistoryPage(): React.ReactElement {
  const { activity, actor, business, resourceStates, refreshActivity } = useTenant();
  const businessName = getBusinessDisplayName(business);
  const [now] = useState(() => new Date());

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.REPORTS_VIEW);

  const [activeTab, setActiveTab] = useState<'audit' | 'reconciliation'>('audit');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const describedLogs = useMemo(
    () => activity.map((log) => ({ log, ...describeActivity(log, { businessName }) })),
    [activity, businessName]
  );

  const filteredLogs = useMemo(() => {
    return describedLogs.filter(({ log, sentence, category }) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesSentence = sentence.toLowerCase().includes(q);
        const matchesActor = (log.actorName ?? '').toLowerCase().includes(q);
        if (!matchesSentence && !matchesActor) return false;
      }
      if (typeFilter !== 'all' && category !== typeFilter) return false;
      return true;
    });
  }, [describedLogs, search, typeFilter]);

  const pagination = usePagination({
    initialPage: 1,
    initialPageSize: 10,
    totalRecords: filteredLogs.length,
  });

  useEffect(() => {
    pagination.resetPage();
  }, [search, typeFilter, activeTab]);

  const paginatedLogs = useMemo(() => {
    return paginateArray(filteredLogs, pagination.currentPage, pagination.pageSize).data;
  }, [filteredLogs, pagination.currentPage, pagination.pageSize]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.REPORTS_VIEW} />;
  }

  const state = resourceStates.activity;
  const hasFilters = Boolean(search.trim()) || typeFilter !== 'all';

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Reports & Audit History"
        description="See what has changed across your business and who made each change."
      />

      <div className="flex items-center gap-2 border-b border-[#E5E0D0]">
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'audit'
              ? 'border-[#0B5C63] text-[#0B5C63]'
              : 'border-transparent text-[#10201F]/60 hover:text-[#10201F]'
          }`}
        >
          Audit Log
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reconciliation')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'reconciliation'
              ? 'border-[#0B5C63] text-[#0B5C63]'
              : 'border-transparent text-[#10201F]/60 hover:text-[#10201F]'
          }`}
        >
          Reconciliation & Exports
        </button>
      </div>

      {activeTab === 'reconciliation' ? (
        <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
          <EmptyState
            variant="no-data"
            icon={<FileBarChart className="w-6 h-6" />}
            title="Reconciliation Reports & Exports Awaiting Backend API"
            description="Shift reconciliation summaries and CSV/PDF export endpoints are not yet available on the backend API."
          />
        </div>
      ) : (
        <>
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search activity or people..."
            statusFilter={typeFilter}
            onStatusFilterChange={setTypeFilter}
            statusOptions={[
              { label: 'All activity', value: 'all' },
              { label: 'Business', value: 'business' },
              { label: 'Roles & access', value: 'roles' },
              { label: 'Products', value: 'catalog' },
              { label: 'Customers & suppliers', value: 'people' },
              { label: 'Billing', value: 'billing' },
              { label: 'Other', value: 'general' },
            ]}
          />

          <div className="bg-white rounded-2xl border border-rule shadow-2xs overflow-hidden">
            {state.status === 'loading' ? (
              <div className="p-4">
                <SkeletonTable rows={5} columns={3} />
              </div>
            ) : state.status === 'forbidden' ? (
              <div className="p-6">
                <ErrorState
                  variant="unauthorized"
                  title="Audit History Restricted"
                  description={state.error || 'You lack permission to view audit events.'}
                />
              </div>
            ) : state.status === 'error' || state.status === 'unauthorized' ? (
              <div className="p-6">
                <ErrorState
                  variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
                  title="Failed to Load Audit History"
                  description={state.error || 'Unable to retrieve audit events from the API.'}
                  onRetry={refreshActivity}
                />
              </div>
            ) : filteredLogs.length === 0 ? (
              <EmptyState
                variant={hasFilters ? 'no-search-results' : 'no-activity'}
                icon={<Activity className="w-6 h-6" />}
                title={hasFilters ? 'No Matching Audit Events' : 'No Audit Events Recorded'}
                description={
                  hasFilters
                    ? 'No audit events match your current search or filter.'
                    : 'Changes to your business will appear here as they happen.'
                }
                action={
                  hasFilters
                    ? {
                        label: 'Clear Filters',
                        onClick: () => {
                          setSearch('');
                          setTypeFilter('all');
                        },
                      }
                    : undefined
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E0D0] bg-[#F6F3EA]/50 text-xs font-bold uppercase tracking-wider text-[#10201F]/60">
                        <th className="py-3.5 px-5">What happened</th>
                        <th className="py-3.5 px-5">By</th>
                        <th className="py-3.5 px-5">When</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E0D0] text-sm">
                      {paginatedLogs.map(({ log, sentence, category }) => {
                        const time = formatRelativeTime(log.timestamp, now);
                        return (
                          <tr key={log.id} className="hover:bg-[#F6F3EA]/40 transition-colors">
                            <td className="py-4 px-5 text-[#10201F]">
                              <div className="flex items-center gap-3">
                                <span className="p-1.5 rounded-lg bg-[#F6F3EA] border border-[#D9D3C0] shrink-0" aria-hidden="true">
                                  {getActivityIcon(category)}
                                </span>
                                <span className="font-medium">{sentence}</span>
                              </div>
                            </td>
                            <td className="py-4 px-5 text-xs font-medium text-[#0B5C63]">
                              {log.actorName ?? '—'}
                            </td>
                            <td className="py-4 px-5 text-xs text-[#10201F]/60 whitespace-nowrap">
                              <time dateTime={log.timestamp} title={time.full || undefined}>
                                {time.label}
                              </time>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={pagination.currentPage}
                  totalPages={pagination.totalPages}
                  pageSize={pagination.pageSize}
                  totalRecords={pagination.totalRecords}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
