/**
 * @file Confirmation dialog for destructive or state-modifying actions. A thin wrapper that keeps
 * the existing props and renders the shared ConfirmModal, so there is one dialog implementation.
 */

import React from 'react';
import { ConfirmModal } from '@repo/ui/component/ConfirmModal';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  variant = 'danger',
  ...rest
}: ConfirmDialogProps): React.ReactElement {
  return (
    <ConfirmModal open={isOpen} tone={variant === 'danger' ? 'danger' : 'primary'} {...rest} />
  );
}
