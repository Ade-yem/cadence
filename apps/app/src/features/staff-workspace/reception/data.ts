import { formatCurrency } from '@repo/shared';

/** Formats a major-unit amount. The legacy reception screens carry no currency, so NGN applies. */
export const money = {
  format: (amount: number, currency?: string) => formatCurrency(amount, currency),
};
export const statusLabels = {
  PENDING_SETTLEMENT: 'Settlement required',
  PAID_PENDING_DISPATCH: 'Paid · awaiting push',
  CREDIT_APPROVED_PENDING_DISPATCH: 'Approved credit · awaiting push',
  PUSHED: 'Pushed to Disbursement',
};
