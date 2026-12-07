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
  RECEPTION: 'RECEPTION — Orders & Cash Collection',
  PRODUCTION: 'PRODUCTION — Production & Bakehouse',
  DISPATCH: 'DISPATCH — Fulfillment & Staging',
  STORE: 'STORE — Raw Materials & Procurement',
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-[#D9D3C0] max-w-md w-full p-6 sm:p-8 shadow-xl space-y-6 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-[#D9D3C0]/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0B5C63]/10 text-[#0B5C63] flex items-center justify-center">
              <FolderTree size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-[#10201F]">
                {department ? 'Edit Department' : 'Create Department'}
              </h3>
              <p className="text-2xs text-[#10201F]/60">
                Define an operational department within a branch
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-xl text-[#10201F]/50 hover:text-[#10201F] hover:bg-[#F6F3EA]"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[#8C1D18]/10 text-[#8C1D18] border border-[#8C1D18]/20 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!department && (
            <div>
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Branch *
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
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
            <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
              Department Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Specialty Pastry Lab"
              className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
              required
            />
          </div>

          <div>
            <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
              Department Code *
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. PASTRY"
              className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white uppercase font-mono"
              required
            />
          </div>

          <div>
            <label
              htmlFor="department-type-select"
              className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1"
            >
              Operational Type *
            </label>
            <select
              id="department-type-select"
              value={type}
              onChange={(e) => setType(e.target.value as DepartmentType | '')}
              aria-required="true"
              required
              className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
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
            <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
              Operational Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Describe department operational scope..."
              className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#D9D3C0]/60">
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
