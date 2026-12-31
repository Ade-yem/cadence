/**
 * @file Modal dialog for defining or editing a department operational duty.
 */

import { Modal } from '@repo/ui/component/Modal';
import React, { useState } from 'react';

import type { DepartmentDuty } from '../../types';
import { Button } from '../../../../components/shared/Button';

export interface DutyEditorModalProps {
  isOpen: boolean;
  duty: DepartmentDuty | null;
  onClose: () => void;
  onSave: (duty: DepartmentDuty) => void;
}

export function DutyEditorModal(props: DutyEditorModalProps): React.ReactElement | null {
  if (!props.isOpen) return null;
  // Remounting per open and per duty gives every session a fresh form.
  return <DutyEditorForm key={props.duty?.id ?? 'new'} {...props} />;
}

function DutyEditorForm({ duty, onClose, onSave }: DutyEditorModalProps): React.ReactElement {
  const [title, setTitle] = useState(duty?.title ?? '');
  const [description, setDescription] = useState(duty?.description ?? '');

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
    <Modal
      open
      onClose={onClose}
      title={duty ? 'Edit Operational Duty' : 'Add Department Duty'}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
            Duty Title *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Flour Hydration & Batch Kneading"
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs focus:outline-none focus:border-verdigris focus:bg-white"
            required
          />
        </div>

        <div>
          <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
            Duty Description & Procedure
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Specify standard operating procedures, checklist steps, or criteria..."
            className="w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs focus:outline-none focus:border-verdigris focus:bg-white"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-rule/60">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit">
            Save Duty
          </Button>
        </div>
      </form>
    </Modal>
  );
}
