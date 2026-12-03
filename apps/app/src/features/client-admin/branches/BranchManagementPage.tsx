/**
 * @file Branch Management page backed by `/api/v1/branches`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Store } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { StatusBadge } from '../components/StatusBadge';
import { BranchModal } from './components/BranchModal';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { usePagination, paginateArray } from '../../../hooks/usePagination';
import type { CreateBranchInput } from '../services/client-admin-api';

/**
 * @description Renders the tenant Branch Management page with loading, error, empty, and pagination states.
 * @returns {React.ReactElement} Branch Management page.
 */
export function BranchManagementPage(): React.ReactElement {
  const {
    branches,
    subscription,
    actor,
    resourceStates,
    refreshBranches,
    addBranch,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_MANAGE);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = b.name.toLowerCase().includes(q);
        const matchesCode = b.code.toLowerCase().includes(q);
        if (!matchesName && !matchesCode) return false;
      }
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      return true;
    });
  }, [branches, search, statusFilter]);

  const pagination = usePagination({
    initialPage: 1,
    initialPageSize: 10,
    totalRecords: filteredBranches.length,
  });

  useEffect(() => {
    pagination.resetPage();
  }, [search, statusFilter]);

  const paginatedBranches = useMemo(() => {
    return paginateArray(filteredBranches, pagination.currentPage, pagination.pageSize).data;
  }, [filteredBranches, pagination.currentPage, pagination.pageSize]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.BRANCHES_VIEW} />;
  }

  if (subscription && (!subscription.isMultiBranchSupported || subscription.maxBranches <= 1)) {
    return (
      <SubscriptionGate
        featureName="Multi-Branch Management"
        requiredTier="Growth or Enterprise"
        description="Your current subscription tier is restricted to a single primary branch. Upgrade your plan to register additional branch locations."
      />
    );
  }

  const state = resourceStates.branches;
  const maxBranchesReached = subscription ? branches.length >= subscription.maxBranches : false;
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  const handleSaveBranch = async (data: CreateBranchInput) => {
    const res = await addBranch(data);
    if (res.success) {
      setFeedback(`Branch "${data.name}" created.`);
    }
    return res;
  };

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Branch Locations"
        description="Directory of physical and operational branch locations for your tenant."
        action={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setIsModalOpen(true);
              }}
              disabled={maxBranchesReached || state.status === 'loading'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-verdigris hover:bg-verdigris-lift text-flour text-sm font-semibold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              <span>Add Branch</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className="px-4 py-3 rounded-2xl bg-[#EBF3E8] border border-[#CBE2C4] text-[#3F7A2A] text-xs font-semibold"
        >
          {feedback}
        </div>
      )}

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search branches by name or code..."
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        statusOptions={[
          { label: 'All Statuses', value: 'all' },
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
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
              title="Branch Access Restricted"
              description={state.error || 'You lack permission to view branches.'}
            />
          </div>
        ) : state.status === 'error' || state.status === 'unauthorized' ? (
          <div className="p-6">
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to Load Branches"
              description={state.error || 'Could not retrieve branches from the API.'}
              onRetry={refreshBranches}
            />
          </div>
        ) : filteredBranches.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<Store className="w-6 h-6" />}
            title={hasFilters ? 'No Matching Branches' : 'No Branches Registered'}
            description={
              hasFilters
                ? 'No branch locations match your current search or status filter.'
                : 'Register your first physical or operational branch location to begin organizing departments and staff.'
            }
            action={
              hasFilters
                ? {
                    label: 'Clear Filters',
                    onClick: () => {
                      setSearch('');
                      setStatusFilter('all');
                    },
                  }
                : canManage
                  ? { label: 'Add Branch', onClick: () => setIsModalOpen(true) }
                  : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-[#F6F3EA]/50 text-xs font-bold uppercase tracking-wider text-[#10201F]/60">
                    <th className="py-3.5 px-5">Branch</th>
                    <th className="py-3.5 px-5">Code</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {paginatedBranches.map((branch) => (
                    <tr key={branch.id} className="hover:bg-[#F6F3EA]/40 transition-colors">
                      <td className="py-4 px-5 font-semibold text-[#10201F]">{branch.name}</td>
                      <td className="py-4 px-5 font-mono text-xs text-[#0B5C63]">{branch.code}</td>
                      <td className="py-4 px-5">
                        <StatusBadge status={branch.status} />
                      </td>
                      <td className="py-4 px-5 text-xs text-[#10201F]/60">
                        {branch.createdAt ? branch.createdAt.slice(0, 10) : '—'}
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

      <BranchModal
        isOpen={isModalOpen}
        branch={null}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveBranch}
      />
    </div>
  );
}
