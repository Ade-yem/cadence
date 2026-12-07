/**
 * @file Reports & Audit History page backed by `/api/v1/audit-events`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { FileBarChart, Activity } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { usePagination, paginateArray } from '../../../hooks/usePagination';

/**
 * @description Renders tenant audit log history with search, type filter, pagination, and awaiting-API state for reconciliation/export.
 * @returns {React.ReactElement} Reports & History page.
 */
export function ReportsHistoryPage(): React.ReactElement {
  const { activity, actor, resourceStates, refreshActivity } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.REPORTS_VIEW);

  const [activeTab, setActiveTab] = useState<'audit' | 'reconciliation'>('audit');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const filteredLogs = useMemo(() => {
    return activity.filter((log) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesTitle = log.title.toLowerCase().includes(q);
        const matchesDesc = log.description.toLowerCase().includes(q);
        const matchesActor = log.actorName.toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc && !matchesActor) return false;
      }
      if (typeFilter !== 'all' && log.type !== typeFilter) return false;
      return true;
    });
  }, [activity, search, typeFilter]);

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
        description="Inspect tenant audit events and operational history."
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
            searchPlaceholder="Search audit events by action, description, or actor..."
            statusFilter={typeFilter}
            onStatusFilterChange={setTypeFilter}
            statusOptions={[
              { label: 'All Events', value: 'all' },
              { label: 'Branches', value: 'branch' },
              { label: 'Departments', value: 'department' },
              { label: 'Staff', value: 'staff' },
              { label: 'Roles', value: 'role' },
              { label: 'Operations', value: 'operation' },
            ]}
          />

          <div className="bg-white rounded-2xl border border-rule shadow-2xs overflow-hidden">
            {state.status === 'loading' ? (
              <div className="p-4">
                <SkeletonTable rows={5} columns={4} />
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
                    : 'Tenant audit events will appear here as administrative actions occur.'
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
                        <th className="py-3.5 px-5">Event</th>
                        <th className="py-3.5 px-5">Details</th>
                        <th className="py-3.5 px-5">Actor</th>
                        <th className="py-3.5 px-5">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E0D0] text-sm">
                      {paginatedLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#F6F3EA]/40 transition-colors">
                          <td className="py-4 px-5 font-semibold text-[#10201F]">{log.title}</td>
                          <td className="py-4 px-5 text-xs text-[#10201F]/70">{log.description}</td>
                          <td className="py-4 px-5 text-xs font-medium text-[#0B5C63]">{log.actorName}</td>
                          <td className="py-4 px-5 text-xs text-[#10201F]/60 font-mono">
                            {log.timestamp}
                          </td>
                        </tr>
                      ))}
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
