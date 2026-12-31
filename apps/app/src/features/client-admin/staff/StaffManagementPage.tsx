/**
 * @file Staff Management page backed by `/api/v1/staff`.
 */

import React, { useState, useCallback } from 'react';
import { Plus, Edit2, KeyRound, Power, Trash2, Users } from 'lucide-react';
import { useTenant } from '../context/tenant-context';
import type { ClientStaffMember } from '../types';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StaffModal, type StaffModalSubmitPayload } from './components/StaffModal';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { InvitationsPanel } from './components/InvitationsPanel';
import { useServerList } from '../../../hooks/useServerList';
import { fetchStaffPage, sendStaffPasswordLink } from '../services/client-admin-api';

/**
 * @description Renders tenant staff directory with add, access update, status toggle, removal, and pagination.
 * @returns {React.ReactElement} Staff Management page.
 */
export function StaffManagementPage(): React.ReactElement {
  const {
    subscription,
    actor,
    addStaff,
    updateStaff,
    updateStaffStatus,
    deleteStaff,
    api,
    businessId,
    revisions,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_MANAGE);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ClientStaffMember | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<ClientStaffMember | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchPage = useCallback(
    (query: Parameters<typeof fetchStaffPage>[2]) => fetchStaffPage(api, businessId, query),
    [api, businessId]
  );
  const list = useServerList({
    fetchPage,
    search,
    status: statusFilter === 'all' ? undefined : statusFilter.toUpperCase(),
    revision: revisions.staff,
    enabled: canView,
    errorMessage: 'Failed to load staff members.',
  });

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.STAFF_VIEW} />;
  }

  const state = { status: list.status, error: list.error };
  const maxStaffReached =
    subscription?.maxStaff != null && (subscription.usage?.staff ?? 0) >= subscription.maxStaff;
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  const handleSave = async (data: StaffModalSubmitPayload) => {
    if (editingStaff) {
      const res = await updateStaff(editingStaff.id, {
        roleKey: data.roleKey,
        branchIds: data.branchIds,
        departmentIds: data.departmentIds,
      });
      if (res.success) {
        setFeedback({ type: 'success', message: `Updated access for ${editingStaff.fullName}.` });
      }
      return res;
    }

    const res = await addStaff(
      {
        email: data.email,
        displayName: data.displayName,
        ...(data.username ? { username: data.username } : {}),
        roleKey: data.roleKey,
        branchIds: data.branchIds,
        departmentIds: data.departmentIds,
      },
      data.idempotencyKey
    );
    if (res.success) {
      setFeedback({ type: 'success', message: 'Invitation sent. They join once they accept it.' });
    }
    return res;
  };

  const handleToggleStatus = async (member: ClientStaffMember) => {
    setBusyId(member.id);
    setFeedback(null);
    const nextStatus = member.status === 'active' ? 'SUSPENDED' : 'ACTIVE';
    const res = await updateStaffStatus(member.id, nextStatus);
    setBusyId(null);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `${member.fullName} ${nextStatus === 'SUSPENDED' ? 'paused' : 'restored'}.`,
      });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to update staff status.' });
    }
  };

  const handleSendPasswordLink = async (member: ClientStaffMember) => {
    setBusyId(member.id);
    setFeedback(null);
    try {
      await sendStaffPasswordLink(api, businessId, member.id);
      setFeedback({
        type: 'success',
        message: `Password reset link sent to ${member.fullName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not send password reset link.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmRemove) return;
    setBusyId(confirmRemove.id);
    const res = await deleteStaff(confirmRemove.id);
    setBusyId(null);
    setConfirmRemove(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `Removed ${confirmRemove.fullName} from tenant.` });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to remove staff member.' });
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Staff Management"
        description="Manage tenant staff memberships, role assignments, and branch/department scopes."
        action={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setEditingStaff(null);
                setFeedback(null);
                setIsModalOpen(true);
              }}
              disabled={maxStaffReached || state.status === 'loading'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-verdigris hover:bg-verdigris-lift text-flour text-sm font-semibold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              <span>Invite Staff</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-2xl text-xs font-semibold border ${
            feedback.type === 'success'
              ? 'bg-[#EBF3E8] border-[#CBE2C4] text-status-balanced'
              : 'bg-[#8C1D18]/10 border-[#8C1D18]/20 text-[#8C1D18]'
          }`}
        >
          {feedback.message}
        </div>
      )}

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search staff by name..."
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        statusOptions={[
          { label: 'All Statuses', value: 'all' },
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
          { label: 'Suspended', value: 'suspended' },
        ]}
      />

      <div className="bg-white rounded-2xl border border-rule shadow-2xs overflow-hidden">
        {state.status === 'loading' ? (
          <div className="p-4">
            <SkeletonTable rows={5} columns={5} />
          </div>
        ) : state.status === 'forbidden' ? (
          <div className="p-6">
            <ErrorState
              variant="unauthorized"
              title="Staff Directory Restricted"
              description={state.error || 'You lack permission to view staff memberships.'}
            />
          </div>
        ) : state.status === 'error' || state.status === 'unauthorized' ? (
          <div className="p-6">
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to Load Staff"
              description={state.error || 'Unable to retrieve staff memberships from the API.'}
              onRetry={list.reload}
            />
          </div>
        ) : list.rows.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<Users className="w-6 h-6" />}
            title={hasFilters ? 'No Matching Staff' : 'No Staff Members Found'}
            description={
              hasFilters
                ? 'No staff memberships match your search or status filter.'
                : 'Invite staff to assign operational roles across your branches and departments.'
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
                  ? { label: 'Invite Staff', onClick: () => setIsModalOpen(true) }
                  : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-flour/50 text-xs font-bold tracking-wider text-oven-black/60">
                    <th className="py-3.5 px-5">Staff Member</th>
                    <th className="py-3.5 px-5">Role</th>
                    <th className="py-3.5 px-5">Last sign-in</th>
                    <th className="py-3.5 px-5">Status</th>
                    {canManage && <th className="py-3.5 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {list.rows.map((member) => (
                    <tr key={member.id} className="hover:bg-flour/40 transition-colors">
                      <td className="py-4 px-5">
                        <div className="font-semibold text-oven-black">{member.fullName}</div>
                        <div className="text-xs text-oven-black/60">
                          {member.email || member.staffId}
                        </div>
                      </td>
                      <td className="py-4 px-5 text-xs font-semibold text-verdigris">
                        {member.roleName}
                      </td>
                      <td className="py-4 px-5 text-xs text-oven-black/70">
                        {member.lastSignInAt
                          ? new Date(member.lastSignInAt).toLocaleString()
                          : 'Never'}
                      </td>
                      <td className="py-4 px-5">
                        <StatusBadge status={member.status} />
                      </td>
                      {canManage && (
                        <td className="py-4 px-5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaff(member);
                                setFeedback(null);
                                setIsModalOpen(true);
                              }}
                              aria-label={`Edit access for ${member.fullName}`}
                              className="p-2 rounded-xl text-oven-black/70 hover:text-verdigris hover:bg-verdigris/10 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSendPasswordLink(member)}
                              disabled={busyId === member.id}
                              aria-label={`Send password link to ${member.fullName}`}
                              className="p-2 rounded-xl text-oven-black/70 hover:text-verdigris hover:bg-verdigris/10 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(member)}
                              disabled={busyId === member.id}
                              aria-label={`Toggle status for ${member.fullName}`}
                              className="p-2 rounded-xl text-oven-black/70 hover:text-copper hover:bg-copper/10 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Power className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(member)}
                              disabled={busyId === member.id}
                              aria-label={`Remove ${member.fullName}`}
                              className="p-2 rounded-xl text-oven-black/70 hover:text-[#8C1D18] hover:bg-[#8C1D18]/10 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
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

      <InvitationsPanel canManage={canManage} />

      <StaffModal
        isOpen={isModalOpen}
        staffMember={editingStaff}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmRemove)}
        title="Remove Staff Membership"
        message={`Are you sure you want to remove ${confirmRemove?.fullName ?? 'this staff member'} from the tenant?`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmRemove(null)}
      />
    </div>
  );
}
