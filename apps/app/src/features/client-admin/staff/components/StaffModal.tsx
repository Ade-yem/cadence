/**
 * @file Modal for inviting staff by email and updating an existing member's role and scope.
 */

import React, { useState, useRef } from 'react';
import { X, UserPlus, AlertCircle } from 'lucide-react';
import type { ClientStaffMember } from '../../types';
import { useTenant, type MutationResult } from '../../context/tenant-context';
import { createKeyCache } from '../../../api/idempotency';
import { Button } from '../../../../components/shared/Button';
import { validateUsername } from '../../../../utils/validation';

export interface StaffModalSubmitPayload {
  email: string;
  displayName: string;
  /** Optional sign-in username the owner assigns to the invitee (lowercase). */
  username?: string;
  roleKey: string;
  branchIds: string[];
  departmentIds: string[];
  /** Stable across retries of identical input. */
  idempotencyKey: string;
}

export interface StaffModalProps {
  isOpen: boolean;
  staffMember: ClientStaffMember | null;
  onClose: () => void;
  onSave: (data: StaffModalSubmitPayload) => Promise<MutationResult>;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELD =
  'w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white';
const LABEL = 'block text-2xs font-bold tracking-wider text-oven-black/70 mb-1';

function ScopeChecklist({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: { id: string; name: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}): React.ReactElement {
  return (
    <fieldset className="space-y-1">
      <legend className={LABEL}>{legend}</legend>
      <div className="max-h-32 overflow-y-auto space-y-1">
        {options.length === 0 && <p className="text-xs text-oven-black/60">None available.</p>}
        {options.map((option) => (
          <label key={option.id} className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={selected.includes(option.id)}
              onChange={() => onToggle(option.id)}
            />
            <span>{option.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * @description Invites a new staff member, or edits the access of an existing one.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function StaffModal(props: StaffModalProps): React.ReactElement | null {
  if (!props.isOpen) return null;
  // Remounting per open and per member gives every session a fresh form and idempotency keys.
  return <StaffModalForm key={props.staffMember?.id ?? 'invite'} {...props} />;
}

function StaffModalForm({ staffMember, onClose, onSave }: StaffModalProps): React.ReactElement {
  const { departments, roles, branches } = useTenant();

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [roleKey, setRoleKey] = useState(staffMember?.roleId ?? '');
  const [branchIds, setBranchIds] = useState<string[]>(staffMember?.branchIds ?? []);
  const [departmentIds, setDepartmentIds] = useState<string[]>(staffMember?.departmentIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const keys = useRef(createKeyCache());

  const role = roleKey || roles[0]?.code || '';
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const toggleBranch = (id: string) => {
    const next = toggle(branchIds, id);
    setBranchIds(next);
    if (!next.includes(id))
      setDepartmentIds((current) =>
        current.filter((d) => departments.find((x) => x.id === d)?.branchId !== id)
      );
  };

  const validate = (): string | null => {
    if (!staffMember) {
      if (!EMAIL.test(email.trim())) return 'Enter a valid email address.';
      if (displayName.trim().length < 2)
        return "Enter the person's full name (at least 2 characters).";
      const usernameCheck = validateUsername(username);
      if (!usernameCheck.isValid) return usernameCheck.error ?? 'Enter a valid username.';
    }
    if (!role) return 'Role selection is required.';
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setIsSubmitting(true);
    const payload = {
      email: email.trim().toLowerCase(),
      displayName: displayName.trim(),
      ...(username.trim() ? { username: username.trim().toLowerCase() } : {}),
      roleKey: role,
      branchIds,
      departmentIds,
    };
    const res = await onSave({ ...payload, idempotencyKey: keys.current.keyFor(payload) });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to save.');
    } else {
      onClose();
    }
  };

  const departmentOptions = departments.filter(
    (d) => !branchIds.length || departmentIds.includes(d.id) || branchIds.includes(d.branchId ?? '')
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-rule max-w-lg w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-full overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-rule/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-verdigris/10 text-verdigris flex items-center justify-center">
              <UserPlus size={20} />
            </div>
            <div>
              <h3 id="staff-modal-title" className="text-lg font-black text-oven-black">
                {staffMember ? 'Update Staff Access' : 'Invite Staff'}
              </h3>
              <p className="text-2xs text-oven-black/60">
                {staffMember
                  ? `Update role and branch/department scope for ${staffMember.fullName}`
                  : 'We email them a link to join your business'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff modal"
            className="p-1 rounded-xl text-oven-black/50 hover:text-oven-black hover:bg-flour"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-[#8C1D18]/10 text-[#8C1D18] border border-[#8C1D18]/20 text-xs flex items-center gap-2"
          >
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!staffMember && (
            <>
              <div>
                <label htmlFor="staff-email" className={LABEL}>
                  Email *
                </label>
                <input
                  id="staff-email"
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor="staff-name" className={LABEL}>
                  Full name *
                </label>
                <input
                  id="staff-name"
                  type="text"
                  maxLength={160}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor="staff-username" className={LABEL}>
                  Username (optional)
                </label>
                <input
                  id="staff-username"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  aria-describedby="staff-username-help"
                  className={FIELD}
                />
                <p id="staff-username-help" className="mt-1 text-2xs text-oven-black/60">
                  Lets them sign in with this instead of their email. 3-30 letters, numbers,
                  underscores or dots.
                </p>
              </div>
            </>
          )}

          <div>
            <label htmlFor="staff-role" className={LABEL}>
              Role *
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRoleKey(e.target.value)}
              className={FIELD}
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
            <ScopeChecklist
              legend="Branches"
              options={branches}
              selected={branchIds}
              onToggle={toggleBranch}
            />
            <ScopeChecklist
              legend="Departments"
              options={departmentOptions}
              selected={departmentIds}
              onToggle={(id) => setDepartmentIds((current) => toggle(current, id))}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-rule/60">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              {staffMember ? 'Update Access' : 'Send Invitation'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
