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
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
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
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-verdigris hover:bg-verdigris-lift text-flour text-sm font-semibold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>Create Role</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-2xl text-xs font-semibold border ${
            feedback.type === 'success'
              ? 'bg-[#EBF3E8] border-[#CBE2C4] text-[#3F7A2A]'
              : 'bg-[#8C1D18]/10 border-[#8C1D18]/20 text-[#8C1D18]'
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

      <div className="bg-white rounded-2xl border border-rule shadow-2xs overflow-hidden">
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
            icon={<ShieldCheck className="w-6 h-6" />}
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
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0D0] bg-[#F6F3EA]/50 text-xs font-bold uppercase tracking-wider text-[#10201F]/60">
                    <th className="py-3.5 px-5">Role</th>
                    <th className="py-3.5 px-5">Code</th>
                    <th className="py-3.5 px-5">Permissions</th>
                    {canManage && <th className="py-3.5 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {paginatedRoles.map((role) => (
                    <tr key={role.id} className="hover:bg-[#F6F3EA]/40 transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#10201F]">{role.name}</span>
                          {role.isSystem && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#0B5C63]/10 text-[#0B5C63]">
                              <Lock className="w-3 h-3" /> System
                            </span>
                          )}
                        </div>
                        {role.description && (
                          <div className="text-xs text-[#10201F]/60 mt-0.5">{role.description}</div>
                        )}
                      </td>
                      <td className="py-4 px-5 font-mono text-xs text-[#0B5C63]">{role.code}</td>
                      <td className="py-4 px-5 text-xs text-[#10201F]/70">
                        {role.permissions.length} permission{role.permissions.length === 1 ? '' : 's'}
                      </td>
                      {canManage && (
                        <td className="py-4 px-5 text-right">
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
                              className="p-2 rounded-xl text-[#10201F]/70 hover:text-[#0B5C63] hover:bg-[#0B5C63]/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={role.isSystem}
                              onClick={() => setConfirmDelete(role)}
                              aria-label={`Delete ${role.name}`}
                              className="p-2 rounded-xl text-[#10201F]/70 hover:text-[#8C1D18] hover:bg-[#8C1D18]/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
