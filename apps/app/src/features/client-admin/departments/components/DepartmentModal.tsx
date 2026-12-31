/**
 * @file Modal dialog for creating and editing departments via `/api/v1/departments`.
 */

import React, { useState, useEffect } from 'react';
import { X, FolderTree, AlertCircle } from 'lucide-react';
import { DEPARTMENT_TYPES, type DepartmentType } from '@repo/shared';
import type { ClientDepartment, ClientBranch } from '../../types';
import type { MutationResult } from '../../context/TenantContext';
import { Button } from '../../../../components/shared/Button';

const DEPARTMENT_TYPE_LABELS: Record<DepartmentType, string> = {
  RECEPTION: 'RECEPTION - Orders & Cash Collection',
  PRODUCTION: 'PRODUCTION - Production & Bakehouse',
  DISPATCH: 'DISPATCH - Fulfillment & Staging',
  STORE: 'STORE - Raw Materials & Procurement',
  MANAGER: 'MANAGER - Business Management',
};

export interface DepartmentModalSubmitPayload {
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface DepartmentModalProps {
  isOpen: boolean;
  department: ClientDepartment | null;
  branches: ClientBranch[];
  onClose: () => void;
  onSave: (data: DepartmentModalSubmitPayload) => Promise<MutationResult>;
}

/**
 * @description Renders modal dialog for creating or updating a tenant department.
 * @param {DepartmentModalProps} props - Modal props.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function DepartmentModal({
  isOpen,
  department,
  branches,
  onClose,
  onSave,
}: DepartmentModalProps): React.ReactElement | null {
  const [branchId, setBranchId] = useState(
    () => department?.branchId || branches[0]?.id || ''
  );
  const [name, setName] = useState(() => department?.name ?? '');
  const [code, setCode] = useState(() => department?.code ?? '');
  const [type, setType] = useState<DepartmentType | ''>(() => department?.type ?? '');
  const [description, setDescription] = useState(() => department?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (department) {
      setBranchId(department.branchId || branches[0]?.id || '');
      setName(department.name);
      setCode(department.code || '');
      setType(department.type || '');
      setDescription(department.description);
    } else {
      setBranchId(branches[0]?.id || '');
      setName('');
      setCode('');
      setType('');
      setDescription('');
    }
    setError(null);
    setIsSubmitting(false);
  }, [department, branches, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!department && !branchId) {
      setError('Please select a branch for this department.');
      return;
    }
    if (!name.trim() || !code.trim()) {
      setError('Department name and code are required.');
      return;
    }
    if (!type) {
      setError('Please select an operational department type.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    const res = await onSave({
      branchId,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      type,
      description: description.trim() || undefined,
    });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to save department.');
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="animate-ping ease-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 font-sans backdrop-blur-xs duration-150"
    >
      <div className="animate-ping zoom-95 w-full max-w-md space-y-6 rounded-3xl border border-rule bg-white p-6 shadow-xl duration-150 sm:p-8">
        <div className="flex items-center justify-between border-b border-rule/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-verdigris/10 text-verdigris">
              <FolderTree size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {department ? 'Edit Department' : 'Create Department'}
              </h3>
              <p className="text-2xl text-oven-black/60">
                Define an operational department within a branch
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1 text-oven-black/50 hover:bg-flour hover:text-oven-black"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#8C1D18]/20 bg-[#8C1D18]/10 p-3.5 text-xs text-[#8C1D18]">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!department && (
            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Branch *
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                required
              >
                <option value="">Select branch...</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Department Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Specialty Pastry Lab"
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Department Code *
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. PASTRY"
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 font-mono text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              required
            />
          </div>

          <div>
            <label
              htmlFor="department-type-select"
              className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70"
            >
              Operational Type *
            </label>
            <select
              id="department-type-select"
              value={type}
              onChange={(e) => setType(e.target.value as DepartmentType | '')}
              aria-required="true"
              required
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
            >
              <option value="">Select operational type...</option>
              {DEPARTMENT_TYPES.map((deptType) => (
                <option key={deptType} value={deptType}>
                  {DEPARTMENT_TYPE_LABELS[deptType]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Operational Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Describe department operational scope..."
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-rule/60 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              {department ? 'Save Department' : 'Create Department'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
