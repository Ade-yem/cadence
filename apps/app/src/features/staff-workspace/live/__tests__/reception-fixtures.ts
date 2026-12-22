/**
 * @file Order, customer, shift and expense builders for the Reception tests.
 */
import type { CashExpenseDto, OrderDto, ShiftDto } from '@repo/shared';

export const order = (patch: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1',
  number: 'ORD-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  customerId: null,
  customerName: null,
  status: 'PENDING_SETTLEMENT',
  paymentStatus: 'UNPAID',
  currency: 'NGN',
  totalAmount: '3600.0000',
  paidAmount: '0.0000',
  items: [
    {
      itemId: 'loaf',
      name: 'Family Loaf',
      quantity: '3.0000',
      unitPrice: '1200.0000',
      lineTotal: '3600.0000',
    },
  ],
  payments: [],
  dispatchDepartmentId: null,
  pushedAt: null,
  fulfilledAt: null,
  cancelledAt: null,
  cancelReason: null,
  shiftId: null,
  createdByMembershipId: 'm1',
  createdByName: 'Adeola',
  createdAt: new Date().toISOString(),
  ...patch,
});

export const payment = (
  patch: Partial<OrderDto['payments'][number]> = {}
): OrderDto['payments'][number] => ({
  id: `p-${Math.random().toString(36).slice(2, 8)}`,
  tenderType: 'CASH',
  amount: '1000.0000',
  bankReference: null,
  reversesPaymentId: null,
  createdAt: new Date().toISOString(),
  ...patch,
});

export const paidOrder = (patch: Partial<OrderDto> = {}): OrderDto =>
  order({
    status: 'PAID_PENDING_DISPATCH',
    paymentStatus: 'PAID',
    paidAmount: '3600.0000',
    payments: [payment({ amount: '3600.0000' })],
    ...patch,
  });

export const shift = (patch: Partial<ShiftDto> = {}): ShiftDto => ({
  id: 'sh1',
  branchId: 'br-1',
  departmentId: 'dep-1',
  status: 'OPEN',
  openedByMembershipId: 'm1',
  openedByName: 'Sam Staff',
  openedAt: '2026-12-22T06:00:00.000Z',
  sealedAt: null,
  version: 1,
  counts: [
    {
      id: 'c1',
      phase: 'OPENING',
      kind: 'CASH',
      itemId: null,
      counted: '10000.0000',
      currency: 'NGN',
    },
  ],
  signatures: [],
  ...patch,
});

export const submittedShift = (patch: Partial<ShiftDto> = {}): ShiftDto =>
  shift({
    status: 'AWAITING_INCOMING_SIGNOFF',
    version: 2,
    counts: [
      ...shift().counts,
      {
        id: 'c2',
        phase: 'CLOSING',
        kind: 'CASH',
        itemId: null,
        counted: '13600.0000',
        currency: 'NGN',
      },
    ],
    signatures: [
      {
        id: 's1',
        membershipId: 'm1',
        role: 'OUTGOING',
        decision: 'SUBMITTED',
        comment: null,
        signedAt: '2026-12-22T12:00:00.000Z',
      },
    ],
    ...patch,
  });

export const expense = (patch: Partial<CashExpenseDto> = {}): CashExpenseDto => ({
  id: 'e1',
  number: 'EXP-000001',
  branchId: 'br-1',
  departmentId: 'dep-1',
  category: 'FUEL',
  amount: '1500.0000',
  currency: 'NGN',
  reason: 'Generator fuel',
  payee: 'Bola Okafor',
  reference: null,
  status: 'APPROVED',
  decidedByMembershipId: null,
  decidedAt: null,
  decisionNote: null,
  reversesExpenseId: null,
  shiftId: null,
  version: 1,
  createdByMembershipId: 'm1',
  createdAt: '2026-12-22T09:00:00.000Z',
  ...patch,
});

export const customer = (patch: object = {}) => ({
  id: 'ade',
  tenantId: 'ten-1',
  displayName: 'Ade Stores',
  status: 'ACTIVE',
  creditCeiling: '50000.0000',
  currency: 'NGN',
  phone: '0800 555 0142',
  email: null,
  externalReference: null,
  ...patch,
});

export const product = (patch: object = {}) => ({
  id: 'loaf',
  tenantId: 'ten-1',
  itemType: 'FINISHED_GOOD',
  name: 'Family Loaf',
  sku: 'BR-001',
  uom: 'EACH',
  status: 'ACTIVE',
  currency: 'NGN',
  sellingPrice: '1200.0000',
  ...patch,
});

/** Every permission a receptionist is granted. */
export const RECEPTIONIST = [
  'items:read',
  'items:price:read',
  'customers:read',
  'customers:manage',
  'customers:contact:read',
  'orders:read',
  'orders:create',
  'orders:push',
  'orders:cancel',
  'payments:create',
  'expenses:create',
  'shifts:read',
  'shifts:open',
  'shifts:seal',
  'repayments:create',
  'customers:ledger:read',
  'inventory:availability:read',
];
