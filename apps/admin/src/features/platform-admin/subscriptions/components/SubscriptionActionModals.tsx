/**
 * @file Modal dialogs for Subscription operations: Change Plan, Extend, and Cancel.
 */

import { Modal } from '@repo/ui/component/Modal';
import { formatCurrency } from '@repo/shared';
import React, { useState } from 'react';

import { MOCK_SUBSCRIPTION_PLANS } from '../../mock-plans';
import type { PlatformSubscription } from '../../types';

export interface SubscriptionActionModalsProps {
  /** Target subscription, or null if modals closed. */
  subscription: PlatformSubscription | null;
  /** Active modal type. */
  modalType: 'change_plan' | 'extend' | 'cancel' | null;
  /** Close callback. */
  onClose: () => void;
  /** Confirmation callbacks. */
  onConfirmChangePlan: (sub: PlatformSubscription, newPlanId: string) => void;
  onConfirmExtend: (sub: PlatformSubscription, days: number) => void;
  onConfirmCancel: (sub: PlatformSubscription, reason: string) => void;
}

/**
 * @description Dialogs handling plan migrations, validity extensions, and cancellations.
 * @param {SubscriptionActionModalsProps} props - Component properties.
 * @returns {React.ReactElement | null} Modal element or null when inactive.
 */
export function SubscriptionActionModals({
  subscription,
  modalType,
  onClose,
  onConfirmChangePlan,
  onConfirmExtend,
  onConfirmCancel,
}: SubscriptionActionModalsProps): React.ReactElement | null {
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    subscription?.planId || MOCK_SUBSCRIPTION_PLANS[0].id
  );
  const [extendDays, setExtendDays] = useState<number>(30);
  const [cancelReason, setCancelReason] = useState<string>('Client request');

  if (!subscription || !modalType) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={
        modalType === 'change_plan'
          ? 'Change Subscription Plan'
          : modalType === 'extend'
            ? 'Extend Subscription Period'
            : 'Cancel Subscription'
      }
      size="sm"
    >
      <p className="text-xs text-oven-black/70">
        Target Business: <strong className="text-oven-black">{subscription.businessName}</strong> (
        {subscription.id})
      </p>

      {/* Change Plan Form */}
      {modalType === 'change_plan' && (
        <div className="space-y-3">
          <label className="block text-xs font-bold text-oven-black/80">Select New Plan</label>
          <select
            value={selectedPlanId}
            onChange={(e) => setSelectedPlanId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-rule bg-[#FDFCF7] text-oven-black"
          >
            {MOCK_SUBSCRIPTION_PLANS.filter((p) => p.status === 'active').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} - {formatCurrency(p.price, p.currency)} / {p.billingPeriod}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-oven-black/60">
            New plan terms, included modules, and limits take effect immediately upon confirmation.
          </p>
        </div>
      )}

      {/* Extend Subscription Form */}
      {modalType === 'extend' && (
        <div className="space-y-3">
          <label className="block text-xs font-bold text-oven-black/80">Extension Duration</label>
          <select
            value={extendDays}
            onChange={(e) => setExtendDays(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-rule bg-[#FDFCF7] text-oven-black"
          >
            <option value={14}>14 Days (Grace Period)</option>
            <option value={30}>30 Days (1 Month)</option>
            <option value={60}>60 Days (2 Months)</option>
            <option value={90}>90 Days (Quarterly)</option>
            <option value={365}>365 Days (1 Year)</option>
          </select>
          <p className="text-[11px] text-oven-black/60">
            The expiry date will be incremented by {extendDays} days without mutating past records.
          </p>
        </div>
      )}

      {/* Cancel Subscription Form */}
      {modalType === 'cancel' && (
        <div className="space-y-3">
          <label className="block text-xs font-bold text-oven-black/80">Cancellation Reason</label>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Provide reason for cancelling this subscription..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-rule bg-[#FDFCF7] text-oven-black"
          />
          <p className="text-[11px] text-copper">
            Warning: Cancelling revokes write privileges for the client business upon cycle
            expiration.
          </p>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-3 pt-3 border-t border-rule">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2 px-4 rounded-lg border border-rule text-xs font-semibold text-oven-black/80 hover:bg-flour"
        >
          Close
        </button>
        <button
          type="button"
          onClick={() => {
            if (modalType === 'change_plan') onConfirmChangePlan(subscription, selectedPlanId);
            if (modalType === 'extend') onConfirmExtend(subscription, extendDays);
            if (modalType === 'cancel') onConfirmCancel(subscription, cancelReason);
          }}
          className={`flex-1 py-2 px-4 rounded-lg text-xs font-bold text-white shadow-xs ${
            modalType === 'cancel'
              ? 'bg-copper hover:bg-copper/90'
              : 'bg-verdigris hover:bg-verdigris/90'
          }`}
        >
          Confirm
        </button>
      </div>
    </Modal>
  );
}
