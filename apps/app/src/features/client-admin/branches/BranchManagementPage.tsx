/**
 * @file Branch Management page backed by `/api/v1/branches`.
 */

import React, { useState, useCallback } from 'react';
import { Plus, Store } from 'lucide-react';
import { useTenant } from '../context/tenant-context';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { StatusBadge } from '../components/StatusBadge';
import { BranchModal } from './components/BranchModal';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { Link } from 'react-router';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { ClientBranch } from '../types';
import { useServerList } from '../../../hooks/useServerList';
import { fetchBranchesPage } from '../services/client-admin-api';
import type { CreateBranchInput, UpdateBranchDto } from '../services/client-admin-api';

/**
 * @description Renders the tenant Branch Management page with loading, error, empty, and pagination states.
 * @returns {React.ReactElement} Branch Management page.
 */
export function BranchManagementPage(): React.ReactElement {
  const {
    branches,
    subscription,
    actor,
    addBranch,
    updateBranch,
    staff,
    api,
    businessId,
    revisions,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_MANAGE);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; upgrade?: boolean } | null>(null);
  const [editing, setEditing] = useState<ClientBranch | null>(null);
  const [deactivating, setDeactivating] = useState<ClientBranch | null>(null);
  const canSeePlan = Boolean(actor?.permissions.includes('subscription:read'));

  const fetchPage = useCallback(
    (query: Parameters<typeof fetchBranchesPage>[2]) => fetchBranchesPage(api, businessId, query),
    [api, businessId]
  );
  const list = useServerList({
    fetchPage,
    search,
    status: statusFilter === 'all' ? undefined : statusFilter.toUpperCase(),
    revision: revisions.branches,
    enabled: canView,
    errorMessage: 'Failed to load branches.',
  });

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.BRANCHES_VIEW} />;
  }

  if (
    subscription &&
    (subscription.isMultiBranchSupported === false ||
      (subscription.maxBranches !== null && subscription.maxBranches <= 1))
  ) {
    return (
      <SubscriptionGate
        featureName="Multi-Branch Management"
        requiredTier="Growth or Enterprise"
        description="Your current subscription tier is restricted to a single primary branch. Upgrade your plan to register additional branch locations."
      />
    );
  }

  const state = { status: list.status, error: list.error };
  const maxBranchesReached =
    subscription?.maxBranches != null &&
    (subscription.usage?.branches ?? branches.length) >= subscription.maxBranches;
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  const handleSaveBranch = async (data: CreateBranchInput) => {
    const res = await addBranch(data);
    if (res.success) {
      setFeedback({ text: `Branch "${data.name}" created.` });
    }
    return res;
  };

  const handleUpdate = async (patch: UpdateBranchDto) => {
    if (!editing) return { success: false };
    const res = await updateBranch(editing.id, patch);
    if (res.success) setFeedback({ text: `Branch "${patch.name ?? editing.name}" updated.` });
    return res;
  };

  const setStatus = async (branch: ClientBranch, status: 'ACTIVE' | 'INACTIVE') => {
    setFeedback(null);
    const res = await updateBranch(branch.id, { status });
    if (res.success) {
      setFeedback({
        text: `Branch "${branch.name}" ${status === 'ACTIVE' ? 'reactivated' : 'deactivated'}.`,
      });
    } else {
      setFeedback({
        text:
          res.code === 'INVALID_STATUS_TRANSITION' && status === 'INACTIVE'
            ? 'You cannot deactivate your only active branch.'
            : (res.error ?? 'Failed to update the branch.'),
        upgrade: res.code === 'PLAN_LIMIT_REACHED',
      });
    }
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
                setEditing(null);
                setIsModalOpen(true);
              }}
              disabled={maxBranchesReached || state.status === 'loading'}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-verdigris px-5 py-2.5 text-sm font-semibold text-flour shadow-xs transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="size-4" />
              <span>Add Branch</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className="rounded-2xl border border-[#CBE2C4] bg-[#EBF3E8] px-4 py-3 text-xs font-semibold text-status-balanced"
        >
          {feedback.text}{' '}
          {feedback.upgrade && canSeePlan && (
            <Link to="/business/profile" className="underline">
              View plan
            </Link>
          )}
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

      <div className="overflow-hidden rounded-2xl border border-rule bg-white shadow-2xs">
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
              onRetry={list.reload}
            />
          </div>
        ) : list.rows.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<Store className="size-6" />}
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
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-flour/50 text-xs font-bold tracking-wider text-oven-black/60">
                    <th className="py-3.5 px-5">Branch</th>
                    <th className="py-3.5 px-5">Code</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5">Created</th>
                    {canManage && <th className="py-3.5 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {list.rows.map((branch) => (
                    <tr key={branch.id} className="hover:bg-flour/40 transition-colors">
                      <td className="py-4 px-5 font-semibold text-oven-black">{branch.name}</td>
                      <td className="py-4 px-5 font-mono text-xs text-verdigris">{branch.code}</td>
                      <td className="py-4 px-5">
                        <StatusBadge status={branch.status} />
                      </td>
                      <td className="px-5 py-4 text-xs text-oven-black/60">
                        {branch.createdAt ? branch.createdAt.slice(0, 10) : 'no date'}
                      </td>
                      {canManage && (
                        <td className="py-4 px-5 text-right text-xs font-semibold space-x-3">
                          <button
                            type="button"
                            aria-label={`Edit ${branch.name}`}
                            onClick={() => {
                              setFeedback(null);
                              setEditing(branch);
                              setIsModalOpen(true);
                            }}
                            className="text-verdigris hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          {branch.status === 'active' ? (
                            <button
                              type="button"
                              aria-label={`Deactivate ${branch.name}`}
                              onClick={() => setDeactivating(branch)}
                              className="text-copper hover:underline cursor-pointer"
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Reactivate ${branch.name}`}
                              onClick={() => void setStatus(branch, 'ACTIVE')}
                              className="text-verdigris hover:underline cursor-pointer"
                            >
                              Reactivate
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={list.page}
              totalPages={list.totalPages}
              pageSize={list.pageSize}
              totalRecords={list.totalRecords}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
            />
          </>
        )}
      </div>

      <BranchModal
        isOpen={isModalOpen}
        branch={editing}
        staff={staff}
        onClose={() => setIsModalOpen(false)}
        onCreate={handleSaveBranch}
        onUpdate={handleUpdate}
      />

      <ConfirmDialog
        isOpen={Boolean(deactivating)}
        title="Deactivate Branch"
        message={`${deactivating?.name ?? 'This branch'} will no longer be selectable for work. You can reactivate it later.`}
        confirmLabel="Deactivate"
        variant="warning"
        onConfirm={() => {
          const branch = deactivating;
          setDeactivating(null);
          if (branch) void setStatus(branch, 'INACTIVE');
        }}
        onCancel={() => setDeactivating(null)}
      />
    </div>
  );
}
