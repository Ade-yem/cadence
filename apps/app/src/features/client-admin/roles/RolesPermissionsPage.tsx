/**
 * @file Roles & Permissions management page backed by `/api/v1/roles`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Edit2, Trash2, ShieldCheck, Lock } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import type { ClientRole } from '../types';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RoleModal, type RoleModalSubmitPayload } from './components/RoleModal';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { usePagination, paginateArray } from '../../../hooks/usePagination';

/**
 * @description Renders tenant roles and permissions directory with CRUD, search, filter, and pagination.
 * @returns {React.ReactElement} Roles & Permissions page.
 */
export function RolesPermissionsPage(): React.ReactElement {
  const {
    roles,
    actor,
    resourceStates,
    refreshRoles,
    addRole,
    updateRole,
    deleteRole,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.ROLES_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.ROLES_MANAGE);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<ClientRole | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ClientRole | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const filteredRoles = useMemo(() => {
    return roles.filter((r) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = r.name.toLowerCase().includes(q);
        const matchesCode = r.code.toLowerCase().includes(q);
        if (!matchesName && !matchesCode) return false;
      }
      if (typeFilter === 'system' && !r.isSystem) return false;
      if (typeFilter === 'custom' && r.isSystem) return false;
      return true;
    });
  }, [roles, search, typeFilter]);

  const pagination = usePagination({
    initialPage: 1,
    initialPageSize: 10,
    totalRecords: filteredRoles.length,
  });

  useEffect(() => {
    pagination.resetPage();
  }, [search, typeFilter]);

  const paginatedRoles = useMemo(() => {
    return paginateArray(filteredRoles, pagination.currentPage, pagination.pageSize).data;
  }, [filteredRoles, pagination.currentPage, pagination.pageSize]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.ROLES_VIEW} />;
  }

  const state = resourceStates.roles;
  const hasFilters = Boolean(search.trim()) || typeFilter !== 'all';

  const handleSave = async (data: RoleModalSubmitPayload) => {
    if (editingRole) {
      const res = await updateRole(editingRole.id, {
        name: data.name,
        description: data.description,
        permissions: data.permissions,
      });
      if (res.success) {
        setFeedback({ type: 'success', message: `Role "${data.name}" updated.` });
      }
      return res;
    }

    const res = await addRole({
      code: data.code,
      name: data.name,
      baseRoleKey: data.baseRoleKey,
      description: data.description,
      permissions: data.permissions,
    });
    if (res.success) {
      setFeedback({ type: 'success', message: `Custom role "${data.name}" created.` });
    }
    return res;
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const res = await deleteRole(confirmDelete.id);
    setConfirmDelete(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `Role "${confirmDelete.name}" deleted.` });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to delete role.' });
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Roles & Permissions"
        description="View system roles and configure custom permission sets for your tenant."
        action={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setEditingRole(null);
                setFeedback(null);
                setIsModalOpen(true);
              }}
              disabled={state.status === 'loading'}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-verdigris px-5 py-2.5 text-sm font-semibold text-flour shadow-xs transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:opacity-60"
            >
              <Plus className="size-4" />
              <span>Create Role</span>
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
        searchPlaceholder="Search roles by name or code..."
        statusFilter={typeFilter}
        onStatusFilterChange={setTypeFilter}
        statusOptions={[
          { label: 'All Roles', value: 'all' },
          { label: 'System Roles', value: 'system' },
          { label: 'Custom Roles', value: 'custom' },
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
              title="Roles Access Restricted"
              description={state.error || 'You lack permission to view tenant roles.'}
            />
          </div>
        ) : state.status === 'error' || state.status === 'unauthorized' ? (
          <div className="p-6">
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to Load Roles"
              description={state.error || 'Unable to retrieve roles from the API.'}
              onRetry={refreshRoles}
            />
          </div>
        ) : filteredRoles.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<ShieldCheck className="size-6" />}
            title={hasFilters ? 'No Matching Roles' : 'No Roles Configured'}
            description={
              hasFilters
                ? 'No roles match your current search or type filter.'
                : 'Create custom roles to scope permissions for your staff.'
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
                : canManage
                  ? { label: 'Create Role', onClick: () => setIsModalOpen(true) }
                  : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-flour/50 text-xs font-bold tracking-wider text-oven-black/60">
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Code</th>
                    <th className="px-5 py-3.5">Permissions</th>
                    {canManage && <th className="px-5 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {paginatedRoles.map((role) => (
                    <tr key={role.id} className="transition-colors hover:bg-flour/40">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-oven-black">{role.name}</span>
                          {role.isSystem && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-verdigris/10 px-2 py-0.5 text-[10px] font-bold text-verdigris">
                              <Lock className="size-3" /> System
                            </span>
                          )}
                        </div>
                        {role.description && (
                          <div className="mt-0.5 text-xs text-oven-black/60">{role.description}</div>
                        )}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-verdigris">{role.code}</td>
                      <td className="px-5 py-4 text-xs text-oven-black/70">
                        {role.permissions.length} permission{role.permissions.length === 1 ? '' : 's'}
                      </td>
                      {canManage && (
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={role.isSystem}
                              onClick={() => {
                                setEditingRole(role);
                                setFeedback(null);
                                setIsModalOpen(true);
                              }}
                              aria-label={`Edit ${role.name}`}
                              className="cursor-pointer rounded-xl p-2 text-oven-black/70 transition-colors hover:bg-verdigris/10 hover:text-verdigris disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Edit2 className="size-4" />
                            </button>
                            <button
                              type="button"
                              disabled={role.isSystem}
                              onClick={() => setConfirmDelete(role)}
                              aria-label={`Delete ${role.name}`}
                              className="cursor-pointer rounded-xl p-2 text-oven-black/70 transition-colors hover:bg-[#8C1D18]/10 hover:text-[#8C1D18] disabled:cursor-not-allowed disabled:opacity-40"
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

      <RoleModal
        isOpen={isModalOpen}
        role={editingRole}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Custom Role"
        message={`Are you sure you want to delete "${confirmDelete?.name ?? ''}"?`}
        confirmLabel="Delete Role"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
