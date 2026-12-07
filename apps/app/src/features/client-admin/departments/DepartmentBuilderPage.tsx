/**
 * @file Department Builder page backed by `/api/v1/departments`.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Edit2, Power, FolderTree } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import type { ClientDepartment } from '../types';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { StatusBadge } from '../components/StatusBadge';
import { DepartmentModal, type DepartmentModalSubmitPayload } from './components/DepartmentModal';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState, ErrorState, Pagination } from '../../../components/shared';
import { SkeletonTable } from '../../../components/loading/Skeleton';
import { usePagination, paginateArray } from '../../../hooks/usePagination';

/**
 * @description Renders tenant departments list with create, edit, status toggle, search, filter, and pagination.
 * @returns {React.ReactElement} Department Builder page.
 */
export function DepartmentBuilderPage(): React.ReactElement {
  const {
    departments,
    branches,
    actor,
    resourceStates,
    refreshDepartments,
    addDepartment,
    updateDepartment,
  } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.DEPARTMENTS_VIEW);
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.DEPARTMENTS_MANAGE);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<ClientDepartment | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filteredDepartments = useMemo(() => {
    return departments.filter((d) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = d.name.toLowerCase().includes(q);
        const matchesCode = (d.code ?? '').toLowerCase().includes(q);
        const matchesDesc = d.description.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesDesc) return false;
      }
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      return true;
    });
  }, [departments, search, statusFilter]);

  const pagination = usePagination({
    initialPage: 1,
    initialPageSize: 10,
    totalRecords: filteredDepartments.length,
  });

  useEffect(() => {
    pagination.resetPage();
  }, [search, statusFilter]);

  const paginatedDepartments = useMemo(() => {
    return paginateArray(filteredDepartments, pagination.currentPage, pagination.pageSize).data;
  }, [filteredDepartments, pagination.currentPage, pagination.pageSize]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.DEPARTMENTS_VIEW} />;
  }

  const state = resourceStates.departments;
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  const handleSave = async (data: DepartmentModalSubmitPayload) => {
    if (editingDepartment) {
      const res = await updateDepartment(editingDepartment.id, {
        name: data.name,
        code: data.code,
        type: data.type,
        description: data.description,
      });
      if (res.success) {
        setFeedback({ type: 'success', message: `Department "${data.name}" updated.` });
      }
      return res;
    }

    const res = await addDepartment({
      branchId: data.branchId,
      name: data.name,
      code: data.code,
      type: data.type,
      description: data.description,
    });
    if (res.success) {
      setFeedback({ type: 'success', message: `Department "${data.name}" created.` });
    }
    return res;
  };

  const handleToggleStatus = async (dept: ClientDepartment) => {
    setTogglingId(dept.id);
    setFeedback(null);
    const nextStatus = dept.status === 'active' ? 'INACTIVE' : 'ACTIVE';
    const res = await updateDepartment(dept.id, { status: nextStatus });
    setTogglingId(null);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Department "${dept.name}" marked ${nextStatus.toLowerCase()}.`,
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Failed to update department status.',
      });
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Department Builder"
        description="Configure branch departments and manage active/inactive operational units."
        action={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setEditingDepartment(null);
                setFeedback(null);
                setIsModalOpen(true);
              }}
              disabled={state.status === 'loading'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-verdigris hover:bg-verdigris-lift text-flour text-sm font-semibold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>Add Department</span>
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
        searchPlaceholder="Search departments by name or code..."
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
            <SkeletonTable rows={5} columns={5} />
          </div>
        ) : state.status === 'forbidden' ? (
          <div className="p-6">
            <ErrorState
              variant="unauthorized"
              title="Department Access Restricted"
              description={state.error || 'You lack permission to view departments.'}
            />
          </div>
        ) : state.status === 'error' || state.status === 'unauthorized' ? (
          <div className="p-6">
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to Load Departments"
              description={state.error || 'Unable to retrieve departments from the API.'}
              onRetry={refreshDepartments}
            />
          </div>
        ) : filteredDepartments.length === 0 ? (
          <EmptyState
            variant={hasFilters ? 'no-search-results' : 'no-data'}
            icon={<FolderTree className="w-6 h-6" />}
            title={hasFilters ? 'No Matching Departments' : 'No Departments Found'}
            description={
              hasFilters
                ? 'No departments match your current search or filter criteria.'
                : 'Create your first department inside a branch to organize operational teams.'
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
                  ? {
                      label: 'Add Department',
                      onClick: () => {
                        setEditingDepartment(null);
                        setIsModalOpen(true);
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
                    <th className="py-3.5 px-5">Department</th>
                    <th className="py-3.5 px-5">Code</th>
                    <th className="py-3.5 px-5">Type</th>
                    <th className="py-3.5 px-5">Description</th>
                    <th className="py-3.5 px-5">Status</th>
                    {canManage && <th className="py-3.5 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D0] text-sm">
                  {paginatedDepartments.map((dept) => (
                    <tr key={dept.id} className="hover:bg-[#F6F3EA]/40 transition-colors">
                      <td className="py-4 px-5 font-semibold text-[#10201F]">{dept.name}</td>
                      <td className="py-4 px-5 font-mono text-xs text-[#0B5C63]">
                        {dept.code || '—'}
                      </td>
                      <td className="py-4 px-5 font-mono text-xs text-[#10201F]/80">
                        {dept.type || '—'}
                      </td>
                      <td className="py-4 px-5 text-xs text-[#10201F]/70">{dept.description || '—'}</td>
                      <td className="py-4 px-5">
                        <StatusBadge status={dept.status} />
                      </td>
                      {canManage && (
                        <td className="py-4 px-5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDepartment(dept);
                                setFeedback(null);
                                setIsModalOpen(true);
                              }}
                              aria-label={`Edit ${dept.name}`}
                              className="p-2 rounded-xl text-[#10201F]/70 hover:text-[#0B5C63] hover:bg-[#0B5C63]/10 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(dept)}
                              disabled={togglingId === dept.id}
                              aria-label={`Toggle status for ${dept.name}`}
                              className="p-2 rounded-xl text-[#10201F]/70 hover:text-[#A9501A] hover:bg-[#A9501A]/10 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Power className="w-4 h-4" />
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

      <DepartmentModal
        isOpen={isModalOpen}
        department={editingDepartment}
        branches={branches}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />
    </div>
  );
}
