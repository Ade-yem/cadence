/**
 * @file Order, customer, shift, drawer and credit builders for the Reception tests.
 */
import type {
  ActivityItemDto,
  CashExpenseDto,
  CreditAccountDto,
  OrderDto,
  ShiftCashDto,
  ShiftDto,
} from '@repo/shared';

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
  kind: 'SPENDING',
  method: 'CASH',
  recipientMembershipId: null,
  receivedAt: null,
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

/** The drawer as the server adds it up: 10,000 + 4,000 + 500 − 2,000 = 12,500. */
export const drawer = (patch: Partial<ShiftCashDto> = {}): ShiftCashDto => ({
  shiftId: 'sh1',
  currency: 'NGN',
  openingFloat: '10000.0000',
  sales: '4000.0000',
  repayments: '500.0000',
  otherIncome: '0.0000',
  paidOut: '2000.0000',
  awaitingApproval: '0.0000',
  expected: '12500.0000',
  transfers: '600.0000',
  onCredit: '3000.0000',
  unpaidOrders: '1200.0000',
  approvalLimit: '5000.0000',
  outflows: [],
  ...patch,
});

export const outflow = (
  patch: Partial<ShiftCashDto['outflows'][number]> = {}
): ShiftCashDto['outflows'][number] => ({
  id: 'e1',
  number: 'EXP-000001',
  kind: 'SPENDING',
  category: 'FUEL',
  reason: 'Generator fuel',
  payee: 'Bola Okafor',
  status: 'APPROVED',
  amount: '2000.0000',
  awaitingReceipt: false,
  createdAt: '2026-12-22T09:00:00.000Z',
  ...patch,
});

export const creditAccount = (patch: Partial<CreditAccountDto> = {}): CreditAccountDto => ({
  customerId: 'ade',
  displayName: 'Ade Stores',
  creditCeiling: '50000.0000',
  currency: 'NGN',
  balance: '3000.0000',
  unpaidSentOrders: '0.0000',
  oldestUnpaid: { orderId: 'o1', orderNumber: 'ORD-000001', createdAt: new Date().toISOString() },
  ...patch,
});
export const creditAccounts = (accounts: CreditAccountDto[], total = '3000.0000') => ({
  aging: { days0to7: total, days8to14: '0.0000', days15to30: '0.0000', over30: '0.0000' },
  total,
  accounts,
});

export const ledger = (balance: string, data: object[] = [], nextCursor: string | null = null) => ({
  balance,
  unpaidSentOrders: '0.0000',
  aging: { days0to7: balance, days8to14: '0.0000', days15to30: '0.0000', over30: '0.0000' },
  data,
  page: { limit: 50, nextCursor },
});
export const ledgerEntry = (patch: object = {}) => ({
  id: 'l1',
  entryType: 'DEBT_CHARGE',
  amount: '3000.0000',
  currency: 'NGN',
  orderId: 'o1',
  orderNumber: 'ORD-000001',
  paymentId: null,
  tenderType: null,
  runningBalance: '3000.0000',
  createdAt: '2026-12-20T10:00:00.000Z',
  ...patch,
});

/** Finished stock in Dispatch: `[item id, name, quantity]`. */
export const availability = (rows: [string, string, string][]) => ({
  departments: [{ id: 'disp', name: 'Dispatch' }],
  items: rows.map(([itemId, name, quantity]) => ({
    departmentId: 'disp',
    itemId,
    name,
    uom: 'EACH',
    quantity,
  })),
});

export const activity = (patch: Partial<ActivityItemDto> = {}): ActivityItemDto =>
  ({
    id: 'a1',
    type: 'ORDER_TAKEN',
    title: 'ORD-000001 taken',
    detail: 'Ade Stores',
    actorName: 'Adeola',
    departmentName: 'Reception',
    occurredAt: new Date().toISOString(),
    status: 'PENDING_SETTLEMENT',
    amount: '3600.0000',
    currency: 'NGN',
    target: { kind: 'order', id: 'o1' },
    ...patch,
  }) as ActivityItemDto;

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
