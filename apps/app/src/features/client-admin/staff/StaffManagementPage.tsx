/**
 * @file Staff Management page backed by `/api/v1/staff`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Edit2, Power, Trash2, Users } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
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
import { usePagination, paginateArray } from '../../../hooks/usePagination';

/**
 * @description Renders tenant staff directory with add, access update, status toggle, removal, and pagination.
 * @returns {React.ReactElement} Staff Management page.
 */
export function StaffManagementPage(): React.ReactElement {
  const {
    staff,
    subscription,
    actor,
    resourceStates,
    refreshStaff,
    addStaff,
    updateStaff,
    updateStaffStatus,
    deleteStaff,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_MANAGE);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ClientStaffMember | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<ClientStaffMember | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredStaff = useMemo(() => {
    return staff.filter((s) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = s.fullName.toLowerCase().includes(q);
        const matchesEmail = s.email.toLowerCase().includes(q);
        const matchesRole = s.roleName.toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesRole) return false;
      }
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      return true;
    });
  }, [staff, search, statusFilter]);

  const pagination = usePagination({
    initialPage: 1,
    initialPageSize: 10,
    totalRecords: filteredStaff.length,
  });

  useEffect(() => {
    pagination.resetPage();
  }, [search, statusFilter]);

  const paginatedStaff = useMemo(() => {
    return paginateArray(filteredStaff, pagination.currentPage, pagination.pageSize).data;
  }, [filteredStaff, pagination.currentPage, pagination.pageSize]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.STAFF_VIEW} />;
  }

  const state = resourceStates.staff;
  const maxStaffReached = subscription ? staff.length >= subscription.maxStaff : false;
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

    const res = await addStaff(data);
    if (res.success) {
      setFeedback({ type: 'success', message: 'Staff membership added.' });
    }
    return res;
  };

  const handleToggleStatus = async (member: ClientStaffMember) => {
    setBusyId(member.id);
    setFeedback(null);
    const nextStatus = member.status === 'active' ? 'INACTIVE' : 'ACTIVE';
    const res = await updateStaffStatus(member.id, nextStatus);
    setBusyId(null);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `${member.fullName} marked ${nextStatus.toLowerCase()}.`,
      });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to update staff status.' });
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
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-verdigris px-5 py-2.5 text-sm font-semibold text-flour shadow-xs transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="size-4" />
              <span>Add Staff</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${feedback.type === 'success'
            ? 'border-[#CBE2C4] bg-[#EBF3E8] text-status-balanced'
            : 'border-[#8C1D18]/20 bg-[#8C1D18]/10 text-[#8C1D18]'
            }`}
        >
          {feedback.message}
        </div>
      )}

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search staff by name, email, or role..."
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        statusOptions={[
          { label: 'All Statuses', value: 'all' },
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
          { label: 'Suspended', value: 'suspended' },
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-rule bg-white shadow-2xs">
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
              onRetry={refreshStaff}
            />
          </div>
        ) : filteredStaff.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<Users className="size-6" />}
            title={hasFilters ? 'No Matching Staff' : 'No Staff Members Found'}
            description={
              hasFilters
                ? 'No staff memberships match your search or status filter.'
                : 'Add staff memberships to assign operational roles across your branches and departments.'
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
                  ? { label: 'Add Staff', onClick: () => setIsModalOpen(true) }
                  : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-flour/50 text-xs font-bold tracking-wider text-oven-black/60">
                    <th className="px-5 py-3.5">Staff Member</th>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Status</th>
                    {canManage && <th className="px-5 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {paginatedStaff.map((member) => (
                    <tr key={member.id} className="transition-colors hover:bg-flour/40">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-oven-black">{member.fullName}</div>
                        <div className="text-xs text-oven-black/60">{member.email || member.staffId}</div>
                      </td>
                      <td className="px-5 py-4 text-xs font-semibold text-verdigris">{member.roleName}</td>
                      <td className="px-5 py-4">
                        <StatusBadge status={member.status} />
                      </td>
                      {canManage && (
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaff(member);
                                setFeedback(null);
                                setIsModalOpen(true);
                              }}
                              aria-label={`Edit ${member.fullName}`}
                              className="cursor-pointer rounded-xl p-2 text-oven-black/70 transition-colors hover:bg-verdigris/10 hover:text-verdigris"
                            >
                              <Edit2 className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(member)}
                              disabled={busyId === member.id}
                              aria-label={`Toggle status for ${member.fullName}`}
                              className="cursor-pointer rounded-xl p-2 text-oven-black/70 transition-colors hover:bg-[#A9501A]/10 hover:text-[#A9501A] disabled:opacity-50"
                            >
                              <Power className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(member)}
                              disabled={busyId === member.id}
                              aria-label={`Remove ${member.fullName}`}
                              className="cursor-pointer rounded-xl p-2 text-oven-black/70 transition-colors hover:bg-[#8C1D18]/10 hover:text-[#8C1D18] disabled:opacity-50"
                            >
                              <Trash2 className="size-4" />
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
