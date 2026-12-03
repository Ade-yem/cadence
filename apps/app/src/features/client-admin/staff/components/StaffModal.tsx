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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-[#D9D3C0] max-w-lg w-full p-6 sm:p-8 shadow-xl space-y-6 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-[#D9D3C0]/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0B5C63]/10 text-[#0B5C63] flex items-center justify-center">
              <UserPlus size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-[#10201F]">
                {staffMember ? 'Update Staff Access' : 'Add Staff Membership'}
              </h3>
              <p className="text-2xs text-[#10201F]/60">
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
          {!staffMember && (
            <div>
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                User ID *
              </label>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Existing user UUID"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white font-mono"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
              Role *
            </label>
            <select
              value={roleKey}
              onChange={(e) => setRoleKey(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Branch Scope
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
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
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Department Scope
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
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

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#D9D3C0]/60">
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
