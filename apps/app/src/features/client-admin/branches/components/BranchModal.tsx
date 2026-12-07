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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-[#D9D3C0] max-w-lg w-full p-6 sm:p-8 shadow-xl space-y-6 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-[#D9D3C0]/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0B5C63]/10 text-[#0B5C63] flex items-center justify-center">
              <Store size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-[#10201F]">
                {branch ? 'Branch Details' : 'Create New Branch'}
              </h3>
              <p className="text-2xs text-[#10201F]/60">
                Add an operational location to your tenant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close branch modal"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Branch Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Lekki Main Branch"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Branch Code *
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. LEK1"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white uppercase font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-2xs font-bold uppercase tracking-wider text-[#10201F]/70 mb-1">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Africa/Lagos"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-[#F6F3EA]/30 text-xs sm:text-sm focus:outline-none focus:border-[#0B5C63] focus:bg-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#D9D3C0]/60">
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
