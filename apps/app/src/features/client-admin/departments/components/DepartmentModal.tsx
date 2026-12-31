/**
 * @file Modal dialog for creating and editing departments via `/api/v1/departments`.
 */

import { Modal } from '@repo/ui/component/Modal';
import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { DEPARTMENT_CAPABILITIES, DEPARTMENT_TYPES, type DepartmentType } from '@repo/shared';
import type { ClientDepartment, ClientBranch } from '../../types';
import type { MutationResult } from '../../context/tenant-context';
import { Button } from '../../../../components/shared/Button';

const DEPARTMENT_TYPE_LABELS: Record<DepartmentType, string> = {
  RECEPTION: 'RECEPTION — Orders & Cash Collection',
  PRODUCTION: 'PRODUCTION — Production & Bakehouse',
  DISPATCH: 'DISPATCH — Fulfillment & Staging',
  STORE: 'STORE — Raw Materials & Procurement',
  MANAGER: 'MANAGER — Runs the branch from the Store workspace',
};

const CAPABILITY_LABELS: Record<string, string> = {
  take_orders: 'Take orders',
  take_payments: 'Take payments',
  sell_on_credit: 'Sell on credit',
  record_repayments: 'Record repayments',
  record_cash_out: 'Record cash taken out',
  send_before_payment: 'Send before payment',
  add_customers: 'Add customers',
  record_batches: 'Record batches',
  record_waste: 'Record waste',
  send_to_dispatch: 'Send to Dispatch',
  accept_stock: 'Accept incoming stock',
  fulfil_orders: 'Fulfil orders',
  count_stock: 'Count stock',
  purchasing: 'Purchasing',
  stock_corrections: 'Stock corrections',
  record_money: 'Record money',
  manage_catalogue: 'Manage catalogue',
};

export interface DepartmentModalSubmitPayload {
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  capabilities?: string[];
  requiresShift?: boolean;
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
export function DepartmentModal(props: DepartmentModalProps): React.ReactElement | null {
  if (!props.isOpen) return null;
  // Remounting per open and per department gives every session a fresh form.
  return <DepartmentModalForm key={props.department?.id ?? 'new'} {...props} />;
}

function DepartmentModalForm({
  department,
  branches,
  onClose,
  onSave,
}: DepartmentModalProps): React.ReactElement {
  const [branchId, setBranchId] = useState(() => department?.branchId || branches[0]?.id || '');
  const [name, setName] = useState(() => department?.name ?? '');
  const [code, setCode] = useState(() => department?.code ?? '');
  const [type, setType] = useState<DepartmentType | ''>(() => department?.type ?? '');
  const [capabilities, setCapabilities] = useState<string[]>(() =>
    department?.capabilities
      ? [...department.capabilities]
      : department?.type
        ? [...DEPARTMENT_CAPABILITIES[department.type]]
        : []
  );
  const [requiresShift, setRequiresShift] = useState<boolean>(
    () => department?.requiresShift ?? true
  );
  const [description, setDescription] = useState(() => department?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      capabilities,
      requiresShift,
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
    <Modal
      open
      onClose={onClose}
      title={department ? 'Edit Department' : 'Create Department'}
      description="Define an operational department within a branch"
      size="md"
      busy={isSubmitting}
    >
      {error && (
        <div className="p-3.5 rounded-2xl bg-[#8C1D18]/10 text-[#8C1D18] border border-[#8C1D18]/20 text-xs flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {!department && (
          <div>
            <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
              Branch *
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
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
          <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
            Department Name *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Specialty Pastry Lab"
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
            required
          />
        </div>

        <div>
          <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
            Department Code *
          </label>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. PASTRY"
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white font-mono"
            required
          />
        </div>

        <div>
          <label
            htmlFor="department-type-select"
            className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1"
          >
            Operational Type *
          </label>
          <select
            id="department-type-select"
            value={type}
            onChange={(e) => {
              const next = e.target.value as DepartmentType | '';
              setType(next);
              setCapabilities(next ? [...DEPARTMENT_CAPABILITIES[next]] : []);
            }}
            aria-required="true"
            required
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
          >
            <option value="">Select operational type...</option>
            {DEPARTMENT_TYPES.map((deptType) => (
              <option key={deptType} value={deptType}>
                {DEPARTMENT_TYPE_LABELS[deptType]}
              </option>
            ))}
          </select>
        </div>

        {type && (
          <fieldset className="space-y-2 rounded-xl border border-rule/80 p-3.5">
            <legend className="px-1 text-2xs font-bold tracking-wider text-oven-black/70">
              What this department can do
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEPARTMENT_CAPABILITIES[type].map((cap) => {
                const checked = capabilities.includes(cap);
                return (
                  <label key={cap} className="flex items-center gap-2 text-xs text-oven-black">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setCapabilities((prev) =>
                          e.target.checked ? [...prev, cap] : prev.filter((item) => item !== cap)
                        )
                      }
                    />
                    <span>{CAPABILITY_LABELS[cap] ?? cap}</span>
                  </label>
                );
              })}
            </div>
            <label className="flex items-center gap-2 pt-2 border-t border-rule/60 text-xs font-medium text-oven-black">
              <input
                type="checkbox"
                checked={requiresShift}
                onChange={(e) => setRequiresShift(e.target.checked)}
              />
              <span>Staff must start a shift to work here</span>
            </label>
          </fieldset>
        )}

        <div>
          <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
            Operational Description
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Describe department operational scope..."
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-rule/60">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
            {department ? 'Save Department' : 'Create Department'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
