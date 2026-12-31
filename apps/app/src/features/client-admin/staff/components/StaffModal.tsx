/**
 * @file Modal dialog for adding staff memberships and updating role/department/branch access.
 */

import React, { useState, useEffect } from 'react';
import { X, UserPlus, AlertCircle } from 'lucide-react';
import type { ClientStaffMember } from '../../types';
import { useTenant, type MutationResult } from '../../context/TenantContext';
import { Button } from '../../../../components/shared/Button';

export interface StaffModalSubmitPayload {
  userId: string;
  roleKey: string;
  branchIds: string[];
  departmentIds: string[];
}

export interface StaffModalProps {
  isOpen: boolean;
  staffMember: ClientStaffMember | null;
  onClose: () => void;
  onSave: (data: StaffModalSubmitPayload) => Promise<MutationResult>;
}

/**
 * @description Renders modal dialog for creating a staff membership or updating access scopes.
 * @param {StaffModalProps} props - Modal props.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function StaffModal({ isOpen, staffMember, onClose, onSave }: StaffModalProps): React.ReactElement | null {
  const { departments, roles, branches } = useTenant();

  const [userId, setUserId] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (staffMember) {
      setUserId(staffMember.staffId);
      setRoleKey(staffMember.roleId);
      setBranchId(staffMember.branchId || '');
      setDepartmentId(staffMember.departmentId || '');
    } else {
      setUserId('');
      setRoleKey(roles[0]?.code || '');
      setBranchId(branches[0]?.id || '');
      setDepartmentId(departments[0]?.id || '');
    }
    setError(null);
    setIsSubmitting(false);
  }, [staffMember, isOpen, departments, roles, branches]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffMember && !userId.trim()) {
      setError('User ID is required to add a staff membership.');
      return;
    }
    if (!roleKey.trim()) {
      setError('Role selection is required.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    const res = await onSave({
      userId: userId.trim(),
      roleKey: roleKey.trim(),
      branchIds: branchId ? [branchId] : [],
      departmentIds: departmentId ? [departmentId] : [],
    });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to save staff membership.');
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
      <div className="animate-ping zoom-95 w-full max-w-lg space-y-6 rounded-3xl border border-rule bg-white p-6 shadow-xl duration-150 sm:p-8">
        <div className="flex items-center justify-between border-b border-rule/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-verdigris/10 text-verdigris">
              <UserPlus size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {staffMember ? 'Update Staff Access' : 'Add Staff Membership'}
              </h3>
              <p className="text-2xl text-oven-black/60">
                {staffMember
                  ? `Update role and branch/department scope for ${staffMember.fullName}`
                  : 'Assign an existing user account to a role and scope'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff modal"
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
          {!staffMember && (
            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                User ID *
              </label>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Existing user UUID"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 font-mono text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                required
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Role *
            </label>
            <select
              value={roleKey}
              onChange={(e) => setRoleKey(e.target.value)}
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              required
            >
              <option value="">Select role...</option>
              {roles.map((r) => (
                <option key={r.id} value={r.code}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Branch Scope
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              >
                <option value="">All / Unassigned</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Department Scope
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              >
                <option value="">All / Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-rule/60 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              {staffMember ? 'Update Access' : 'Add Staff'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
