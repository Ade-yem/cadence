/**
 * @file Confirmation modal for archiving or activating a Cadence platform subscription plan.
 */

import { Modal } from '@repo/ui/component/Modal';
import { formatCurrency } from '@repo/shared';
import React from 'react';

import type { PlatformSubscriptionPlan } from '../../types';

export interface PlanStatusModalProps {
  /** Target plan entity, or null if modal is closed. */
  plan: PlatformSubscriptionPlan | null;
  /** Callback fired to close modal without changes. */
  onClose: () => void;
  /** Callback fired with confirmed plan and desired next status. */
  onConfirm: (plan: PlatformSubscriptionPlan, nextStatus: 'active' | 'archived') => void;
}

/**
 * @description Confirmation modal protecting against accidental plan activation or archiving.
 * @param {PlanStatusModalProps} props - Component properties.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function PlanStatusModal({
  plan,
  onClose,
  onConfirm,
}: PlanStatusModalProps): React.ReactElement | null {
  if (!plan) return null;

  const isArchiving = plan.status === 'active';
  const nextStatus = isArchiving ? 'archived' : 'active';

  return (
    <Modal
      open
      onClose={onClose}
      title={isArchiving ? 'Archive Subscription Plan?' : 'Activate Subscription Plan?'}
      description={
        isArchiving
          ? `Archiving "${plan.name}" prevents new client businesses from selecting it. Existing subscribers retain their terms.`
          : `Activating "${plan.name}" makes it immediately visible and selectable for client business subscriptions.`
      }
      size="sm"
    >
      <div className="p-3.5 rounded-xl bg-flour border border-rule text-xs space-y-1">
        <div className="flex justify-between">
          <span className="text-oven-black/60">Plan Name:</span>
          <span className="font-bold text-oven-black">{plan.name}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-oven-black/60">Price / Cycle:</span>
          <span className="font-bold text-oven-black">
            {formatCurrency(plan.price, plan.currency)} / {plan.billingPeriod}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-oven-black/60">Current Subscribers:</span>
          <span className="font-bold text-oven-black">{plan.subscribersCount}</span>
        </div>
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2 px-4 rounded-lg border border-rule text-sm font-semibold text-oven-black/80 hover:bg-flour transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onConfirm(plan, nextStatus)}
          className={`flex-1 py-2 px-4 rounded-lg text-sm font-bold text-white shadow-xs transition-colors ${
            isArchiving ? 'bg-copper hover:bg-copper/90' : 'bg-[#2C571D] hover:bg-[#2C571D]/90'
          }`}
        >
          {isArchiving ? 'Archive Plan' : 'Activate Plan'}
        </button>
      </div>
    </Modal>
  );
}
