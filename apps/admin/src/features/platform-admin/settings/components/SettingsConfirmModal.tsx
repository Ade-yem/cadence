/**
 * @file Confirmation modal for committing platform-wide settings updates.
 */

import { Modal } from '@repo/ui/component/Modal';
import React from 'react';

export interface SettingsConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
}

/**
 * @description Dialog confirming before applying global platform configuration changes.
 * @param {SettingsConfirmModalProps} props - Component properties.
 * @returns {React.ReactElement | null} Modal element.
 */
export function SettingsConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  isSaving,
}: SettingsConfirmModalProps): React.ReactElement | null {
  if (!isOpen) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={'Apply Platform Configuration Changes?'}
      description={
        'Updating platform settings modifies global behaviors for all client businesses and platform operations. This action will be logged in the immutable Audit trail.'
      }
      size="sm"
      busy={isSaving}
    >
      <div className="flex items-center gap-3 pt-3 border-t border-rule">
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className="flex-1 py-2 px-4 rounded-lg border border-rule text-sm font-semibold text-oven-black/80 hover:bg-flour"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onConfirm}
          className="flex-1 py-2 px-4 rounded-lg bg-verdigris text-white text-sm font-bold shadow-xs hover:bg-verdigris/90 disabled:opacity-50"
        >
          {isSaving ? 'Applying...' : 'Confirm & Apply'}
        </button>
      </div>
    </Modal>
  );
}
