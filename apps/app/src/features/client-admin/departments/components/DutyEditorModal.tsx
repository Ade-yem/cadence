/**
 * @file Modal dialog for defining or editing a department operational duty.
 */

import React, { useState, useEffect } from 'react';
import { X, CheckSquare } from 'lucide-react';
import type { DepartmentDuty } from '../../types';
import { Button } from '../../../../components/shared/Button';

export interface DutyEditorModalProps {
  isOpen: boolean;
  duty: DepartmentDuty | null;
  onClose: () => void;
  onSave: (duty: DepartmentDuty) => void;
}

export function DutyEditorModal({ isOpen, duty, onClose, onSave }: DutyEditorModalProps): React.ReactElement | null {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (duty) {
      setTitle(duty.title);
      setDescription(duty.description);
    } else {
      setTitle('');
      setDescription('');
    }
  }, [duty, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onSave({
      id: duty ? duty.id : `duty-${Date.now()}`,
      title,
      description,
      assignedRoleIds: duty ? duty.assignedRoleIds : [],
      assignedStaffIds: duty ? duty.assignedStaffIds : [],
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="animate-ping ease-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 font-sans backdrop-blur-xs duration-150"
    >
      <div className="animate-ping zoom-95 w-full max-w-md space-y-5 rounded-3xl border border-rule bg-white p-6 shadow-xl duration-150">
        <div className="flex items-center justify-between border-b border-rule/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-xl bg-verdigris/10 text-verdigris">
              <CheckSquare size={16} />
            </div>
            <h3 className="text-base font-black text-oven-black">
              {duty ? 'Edit Operational Duty' : 'Add Department Duty'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1 text-oven-black/50 hover:bg-flour hover:text-oven-black"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Duty Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Flour Hydration & Batch Kneading"
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
              Duty Description & Procedure
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Specify standard operating procedures, checklist steps, or criteria..."
              className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-rule/60 pt-3">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Save Duty
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
