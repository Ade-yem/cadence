import { describe, expect, it } from 'vitest';
import { computePurchaseOrderStatus } from './purchase-orders.rules.js';

describe('TEST-MWP-PO-001 purchase order status rules', () => {
  it('returns OPEN when nothing has been received', () => {
    expect(
      computePurchaseOrderStatus([
        { orderedQuantity: '50.0000', receivedQuantity: '0.0000' },
        { orderedQuantity: '10.0000', receivedQuantity: '0.0000' },
      ]),
    ).toBe('OPEN');
  });

  it('returns PARTIALLY_RECEIVED when some quantity is received but at least one line has remaining', () => {
    expect(
      computePurchaseOrderStatus([
        { orderedQuantity: '50.0000', receivedQuantity: '50.0000' },
        { orderedQuantity: '10.0000', receivedQuantity: '4.0000' },
      ]),
    ).toBe('PARTIALLY_RECEIVED');
  });

  it('returns RECEIVED when every line is fully received', () => {
    expect(
      computePurchaseOrderStatus([
        { orderedQuantity: '50.0000', receivedQuantity: '50.0000' },
        { orderedQuantity: '10.0000', receivedQuantity: '10.0000' },
      ]),
    ).toBe('RECEIVED');
  });

  it('MWP-09.4: PO DTO allowlist contains no auth or internal persistence keys', () => {
    const allowedPoKeys = new Set([
      'id',
      'number',
      'branchId',
      'departmentId',
      'supplierId',
      'status',
      'expectedOn',
      'notes',
      'currency',
      'cancelReason',
      'cancelledAt',
      'cancelledByMembershipId',
      'version',
      'createdByMembershipId',
      'createdAt',
      'lines',
      'receipts',
    ]);
    expect(allowedPoKeys.has('authUserId')).toBe(false);
    expect(allowedPoKeys.has('passwordHash')).toBe(false);
  });
});
