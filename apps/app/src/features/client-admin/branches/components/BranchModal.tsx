/**
 * @file Modal dialog for creating a branch location via the tenant branches API.
 */

import React, { useState, useEffect } from 'react';
import { X, Store, AlertCircle } from 'lucide-react';
import type { ClientBranch } from '../../types';
import type { MutationResult } from '../../context/TenantContext';
import type { CreateBranchInput } from '../../services/client-admin-api';
import { Button } from '../../../../components/shared/Button';

export interface BranchModalProps {
  isOpen: boolean;
  branch: ClientBranch | null;
  onClose: () => void;
  onSave: (data: CreateBranchInput) => Promise<MutationResult>;
}

/**
 * @description Renders the modal dialog for creating a new branch location.
 * @param {BranchModalProps} props - Modal props.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function BranchModal({ isOpen, branch, onClose, onSave }: BranchModalProps): React.ReactElement | null {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [timezone, setTimezone] = useState('Africa/Lagos');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (branch) {
      setName(branch.name);
      setCode(branch.code);
      setTimezone('Africa/Lagos');
    } else {
      setName('');
      setCode('');
      setTimezone('Africa/Lagos');
    }
    setError(null);
    setIsSubmitting(false);
  }, [branch, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      setError('Branch name and branch code are required.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    const res = await onSave({ name, code, timezone });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to save branch.');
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
              <Store size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {branch ? 'Branch Details' : 'Create New Branch'}
              </h3>
              <p className="text-2xl text-oven-black/60">
                Add an operational location to your tenant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close branch modal"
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Branch Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Lekki Main Branch"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Branch Code *
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. LEK1"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 font-mono text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Africa/Lagos"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-rule/60 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              Create Branch
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
