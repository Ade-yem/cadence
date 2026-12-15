/**
 * @file Modal for creating a branch or editing its details.
 */

import React, { useState, useId } from 'react';
import { X, Store, AlertCircle } from 'lucide-react';
import type { ClientBranch, ClientStaffMember } from '../../types';
import type { MutationResult } from '../../context/tenant-context';
import type { CreateBranchInput, UpdateBranchDto } from '../../services/client-admin-api';
import { Button } from '../../../../components/shared/Button';
import { FIELD, LABEL, TextField } from '../../components/FormControls';

export interface BranchModalProps {
  isOpen: boolean;
  branch: ClientBranch | null;
  staff: ClientStaffMember[];
  onClose: () => void;
  onCreate: (data: CreateBranchInput) => Promise<MutationResult>;
  onUpdate: (patch: UpdateBranchDto) => Promise<MutationResult>;
}

interface Draft {
  name: string;
  code: string;
  timezone: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  managerMembershipId: string;
}

const draftOf = (branch: ClientBranch | null): Draft => ({
  name: branch?.name ?? '',
  code: branch?.code ?? '',
  timezone: branch?.timezone ?? 'Africa/Lagos',
  address: branch?.address ?? '',
  contactEmail: branch?.contactEmail ?? '',
  contactPhone: branch?.contactPhone ?? '',
  managerMembershipId: branch?.managerMembershipId ?? '',
});

function validate(d: Draft): string | null {
  if (d.name.trim().length < 2) return 'Branch name needs at least 2 characters.';
  if (!/^[A-Z0-9_-]{2,50}$/.test(d.code.trim()))
    return 'Branch code must be 2 to 50 characters: capitals, digits, hyphens or underscores.';
  if (!d.timezone.trim()) return 'Timezone is required.';
  if (d.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contactEmail.trim()))
    return 'Enter a valid contact email.';
  if (d.contactPhone.trim() && !/^\+?[0-9 ()-]{7,20}$/.test(d.contactPhone.trim()))
    return 'Enter a valid contact phone number.';
  return null;
}

const OPTIONAL = ['address', 'contactEmail', 'contactPhone', 'managerMembershipId'] as const;

/** Only changed fields are sent; a cleared optional field is sent as `null`. */
function patchOf(draft: Draft, branch: ClientBranch): UpdateBranchDto {
  const before = draftOf(branch);
  const patch: Record<string, string | null> = {};
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    const next = draft[key].trim();
    if (next === before[key].trim()) continue;
    patch[key] = !next && (OPTIONAL as readonly string[]).includes(key) ? null : next;
  }
  return patch as UpdateBranchDto;
}

export function BranchModal(props: BranchModalProps): React.ReactElement | null {
  if (!props.isOpen) return null;
  // Remounting per open and per branch gives every session a fresh form.
  return <BranchModalForm key={props.branch?.id ?? 'new'} {...props} />;
}

function BranchModalForm({
  branch,
  staff,
  onClose,
  onCreate,
  onUpdate,
}: BranchModalProps): React.ReactElement {
  const [draft, setDraft] = useState<Draft>(() => draftOf(branch));
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const managerId = useId();

  const field = (key: keyof Draft, transform: (v: string) => string = (v) => v) => ({
    value: draft[key],
    onChange: (value: string) => setDraft((d) => ({ ...d, [key]: transform(value) })),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate(draft);
    if (problem) return setError(problem);
    setError(null);

    let request: Promise<MutationResult>;
    if (branch) {
      const patch = patchOf(draft, branch);
      if (Object.keys(patch).length === 0) return onClose();
      request = onUpdate(patch);
    } else {
      request = onCreate({
        name: draft.name.trim(),
        code: draft.code.trim(),
        timezone: draft.timezone.trim(),
        ...(draft.address.trim() ? { address: draft.address.trim() } : {}),
        ...(draft.contactEmail.trim() ? { contactEmail: draft.contactEmail.trim() } : {}),
        ...(draft.contactPhone.trim() ? { contactPhone: draft.contactPhone.trim() } : {}),
      });
    }
    setIsSubmitting(true);
    const res = await request;
    setIsSubmitting(false);
    if (!res.success) setError(res.error || 'Failed to save branch.');
    else onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-rule max-w-lg w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-full overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-rule/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-verdigris/10 text-verdigris flex items-center justify-center">
              <Store size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {branch ? 'Branch Details' : 'Create New Branch'}
              </h3>
              <p className="text-2xs text-oven-black/60">
                {branch ? `Update ${branch.name}` : 'Add an operational location to your business'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close branch modal"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <TextField
                label="Branch name *"
                placeholder="e.g. Lekki Main Branch"
                {...field('name')}
              />
            </div>
            <TextField
              label="Branch code *"
              placeholder="e.g. LEK1"
              {...field('code', (v) => v.toUpperCase())}
            />
            <TextField label="Timezone" placeholder="Africa/Lagos" {...field('timezone')} />
            <div className="sm:col-span-2">
              <TextField label="Address" {...field('address')} />
            </div>
            <TextField label="Contact email" type="email" {...field('contactEmail')} />
            <TextField label="Contact phone" type="tel" {...field('contactPhone')} />
            {branch && (
              <div className="sm:col-span-2">
                <label htmlFor={managerId} className={LABEL}>
                  Manager
                </label>
                <select
                  id={managerId}
                  className={FIELD}
                  value={draft.managerMembershipId}
                  onChange={(e) => setDraft((d) => ({ ...d, managerMembershipId: e.target.value }))}
                >
                  <option value="">No manager</option>
                  {staff
                    .filter((s) => s.status === 'active' || s.id === branch.managerMembershipId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-rule/60">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              {branch ? 'Save changes' : 'Create Branch'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
