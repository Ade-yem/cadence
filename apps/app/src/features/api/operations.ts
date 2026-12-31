/**
 * @file Runtime parsers for the operational API responses.
 */
import {
  ACTIVITY_TYPES,
  DEPARTMENT_TYPES,
  EXPENSE_KINDS,
  FINANCE_SOURCES,
  INCOME_CATEGORIES,
  INCIDENT_TYPES,
  MONEY_METHODS,
  MOVEMENT_TYPES,
  ORDER_STATUSES,
  PURCHASE_ORDER_STATUSES,
  SHIFT_SLOTS,
  SHIFT_STATUSES,
  WASTE_REASONS,
} from '@repo/shared';
import type {
  AcceptedTransferDto,
  AssignablePersonDto,
  CashReceiptDto,
  DutyDto,
  FinanceMovementDto,
  FinanceSummaryDto,
  HandoverRowDto,
  PurchasingSummaryDto,
  ShiftAssignmentDto,
  ActivityItemDto,
  CashRecipientDto,
  CreditAccountsDto,
  ShiftCashDto,
  CashExpenseDto,
  CustomerLedgerDto,
  AvailabilityDto,
  FulfillmentOrderDto,
  FulfillmentSummaryDto,
  AcceptedTransferRowDto,
  StockHistoryRowDto,
  IncidentDto,
  InventoryAdjustmentDto,
  InventoryBalanceDto,
  InventoryMovementDto,
  PurchaseOrderDto,
  ShiftDto,
  ShiftReconciliationDto,
  StockCountDto,
  OrderDto,
  RepaymentDto,
  ProcurementReceiptDto,
  ProductionBatchDto,
  ProductionOptionsDto,
  ProductionSummaryDto,
  TransferForDispatchDto,
} from '@repo/shared';
import { invalid, optionalText, record, rows, text } from '@repo/ui/api/contracts';

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  const found = allowed.find((a) => a === value);
  if (!found) throw invalid();
  return found;
};

export function parseReceipt(value: unknown): ProcurementReceiptDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    supplierId: text(v.supplierId),
    supplierName: text(v.supplierName),
    supplierReference: text(v.supplierReference),
    receivedOn: text(v.receivedOn),
    status: oneOf(v.status, ['POSTED', 'REVERSED']),
    totalAmount: text(v.totalAmount),
    currency: text(v.currency),
    notes: optionalText(v.notes),
    reversesReceiptId: optionalText(v.reversesReceiptId),
    reversalReason: optionalText(v.reversalReason),
    purchaseOrderId: optionalText(v.purchaseOrderId),
    purchaseOrderNumber: optionalText(v.purchaseOrderNumber),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdByName: text(v.createdByName),
    createdAt: text(v.createdAt),
    lines: rows(v.lines, (row) => {
      const l = record(row);
      return {
        id: text(l.id),
        itemId: text(l.itemId),
        itemName: text(l.itemName),
        uom: text(l.uom),
        quantity: text(l.quantity),
        unitCost: text(l.unitCost),
        lineTotal: text(l.lineTotal),
      };
    }),
  };
}

export function parseExpense(value: unknown): CashExpenseDto {
  const v = record(value);
  if (typeof v.version !== 'number') throw invalid();
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    kind: oneOf(v.kind, EXPENSE_KINDS),
    method: oneOf(v.method, MONEY_METHODS),
    recipientMembershipId: optionalText(v.recipientMembershipId),
    receivedAt: optionalText(v.receivedAt),
    category: text(v.category) as CashExpenseDto['category'],
    amount: text(v.amount),
    currency: text(v.currency),
    reason: text(v.reason),
    payee: optionalText(v.payee),
    reference: optionalText(v.reference),
    status: oneOf(v.status, ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED']),
    decidedByMembershipId: optionalText(v.decidedByMembershipId),
    decidedAt: optionalText(v.decidedAt),
    decisionNote: optionalText(v.decisionNote),
    reversesExpenseId: optionalText(v.reversesExpenseId),
    shiftId: optionalText(v.shiftId),
    version: v.version,
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    createdByName: optionalText(v.createdByName),
    decidedByName: optionalText(v.decidedByName),
  };
}

const pairs = <K extends string>(value: unknown, keys: readonly K[]) =>
  rows(value, (row) => {
    const r = record(row);
    return Object.fromEntries(keys.map((k) => [k, text(r[k])])) as Record<K, string>;
  });

const itemLine = (row: unknown) => {
  const v = record(row);
  return { itemId: text(v.itemId), itemName: text(v.itemName), uom: text(v.uom) };
};

export function parseBatch(value: unknown): ProductionBatchDto {
  const v = record(value);
  const transfer = v.transfer === null ? null : record(v.transfer);
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    sourceDepartmentId: text(v.sourceDepartmentId),
    destinationDepartmentId: optionalText(v.destinationDepartmentId),
    status: oneOf(v.status, ['POSTED', 'REVERSED']),
    notes: optionalText(v.notes),
    differenceReason: optionalText(v.differenceReason),
    reversalReason: optionalText(v.reversalReason),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdByName: text(v.createdByName),
    createdAt: text(v.createdAt),
    transfer: transfer && {
      id: text(transfer.id),
      number: text(transfer.number),
      status: oneOf(transfer.status, [
        'PENDING',
        'ACCEPTED',
        'ACCEPTED_WITH_DISCREPANCY',
        'CANCELLED',
      ]),
      sentAt: text(transfer.sentAt),
      sentByName: text(transfer.sentByName),
    },
    materials: rows(v.materials, (row) => {
      const m = record(row);
      return {
        ...itemLine(row),
        quantity: text(m.quantity),
        expectedLeft: optionalText(m.expectedLeft),
        countedLeft: optionalText(m.countedLeft),
      };
    }),
    outputs: rows(v.outputs, (row) => {
      const o = record(row);
      return {
        ...itemLine(row),
        quantity: text(o.quantity),
        expectedQuantity: optionalText(o.expectedQuantity),
        yieldVariance: optionalText(o.yieldVariance),
        yieldVariancePercent: optionalText(o.yieldVariancePercent),
        acceptedQuantity: optionalText(o.acceptedQuantity),
      };
    }),
    waste: rows(v.waste, (row) => {
      const w = record(row);
      return {
        ...itemLine(row),
        quantity: text(w.quantity),
        reason: oneOf(w.reason, WASTE_REASONS),
        note: optionalText(w.note),
      };
    }),
  };
}

export function parseProductionSummary(value: unknown): ProductionSummaryDto {
  const v = record(value);
  if (typeof v.batches !== 'number' || typeof v.sent !== 'number') throw invalid();
  return {
    batches: v.batches,
    sent: v.sent,
    products: rows(v.products, (row) => {
      const p = record(row);
      return {
        ...itemLine(row),
        made: text(p.made),
        expected: optionalText(p.expected),
        difference: optionalText(p.difference),
      };
    }),
    waste: rows(v.waste, (row) => ({ ...itemLine(row), quantity: text(record(row).quantity) })),
  };
}

export function parseProductionOptions(value: unknown): ProductionOptionsDto {
  const v = record(value);
  return {
    materials: rows(v.materials, (row) => {
      const m = record(row);
      return {
        id: text(m.id),
        name: text(m.name),
        uom: text(m.uom),
        reorderLevel: optionalText(m.reorderLevel),
      };
    }),
    products: pairs(v.products, ['id', 'name', 'uom']),
    stores: pairs(v.stores, ['id', 'name']),
    dispatch: pairs(v.dispatch, ['id', 'name']),
    stock: pairs(v.stock, ['departmentId', 'itemId', 'quantity']),
  };
}

export function parsePendingTransfer(value: unknown): TransferForDispatchDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    status: oneOf(v.status, ['PENDING']),
    destinationDepartmentId: text(v.destinationDepartmentId),
    createdAt: text(v.createdAt),
    batchNumber: text(v.batchNumber),
    sentByName: text(v.sentByName),
    lines: rows(v.lines, (line) => {
      const l = record(line);
      return {
        id: text(l.id),
        itemId: text(l.itemId),
        itemName: text(l.itemName),
        uom: text(l.uom),
        lockedQuantity: optionalText(l.lockedQuantity),
      };
    }),
  };
}

export function parseAcceptedRow(value: unknown): AcceptedTransferRowDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    status: oneOf(v.status, ['ACCEPTED', 'ACCEPTED_WITH_DISCREPANCY']),
    batchNumber: text(v.batchNumber),
    acceptedAt: text(v.acceptedAt),
    acceptedByName: text(v.acceptedByName),
    discrepancyReason: optionalText(v.discrepancyReason),
    lines: pairs(v.lines, ['itemId', 'itemName', 'uom', 'acceptedQuantity', 'discrepancyQuantity']),
  };
}

export function parseAcceptedTransfer(value: unknown): AcceptedTransferDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    status: oneOf(v.status, ['ACCEPTED', 'ACCEPTED_WITH_DISCREPANCY']),
    destinationDepartmentId: text(v.destinationDepartmentId),
    discrepancyReason: optionalText(v.discrepancyReason),
    lines: pairs(v.lines, [
      'id',
      'itemId',
      'submittedQuantity',
      'acceptedQuantity',
      'discrepancyQuantity',
    ]),
  };
}

export function parseOrder(value: unknown): OrderDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    customerId: optionalText(v.customerId),
    customerName: optionalText(v.customerName),
    status: oneOf(v.status, ORDER_STATUSES),
    paymentStatus: oneOf(v.paymentStatus, [
      'UNPAID',
      'PARTIALLY_PAID',
      'PAID',
      'CREDIT_OUTSTANDING',
    ]),
    currency: text(v.currency),
    totalAmount: text(v.totalAmount),
    paidAmount: text(v.paidAmount),
    items: pairs(v.items, ['itemId', 'name', 'quantity', 'unitPrice', 'lineTotal']),
    payments: rows(v.payments, (row) => {
      const p = record(row);
      return {
        id: text(p.id),
        tenderType: oneOf(p.tenderType, ['CASH', 'TRANSFER', 'DEBT']),
        amount: text(p.amount),
        bankReference: optionalText(p.bankReference),
        reversesPaymentId: optionalText(p.reversesPaymentId),
        createdAt: text(p.createdAt),
        createdByName: optionalText(p.createdByName),
      };
    }),
    dispatchDepartmentId: optionalText(v.dispatchDepartmentId),
    pushedAt: optionalText(v.pushedAt),
    fulfilledAt: optionalText(v.fulfilledAt),
    cancelledAt: optionalText(v.cancelledAt),
    cancelReason: optionalText(v.cancelReason),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    departmentName: optionalText(v.departmentName),
    dispatchDepartmentName: optionalText(v.dispatchDepartmentName),
    createdByName: optionalText(v.createdByName),
    pushedByName: optionalText(v.pushedByName),
    fulfilledByName: optionalText(v.fulfilledByName),
    cancelledByName: optionalText(v.cancelledByName),
  };
}

export function parseCustomerLedger(value: unknown): CustomerLedgerDto {
  const v = record(value);
  const aging = record(v.aging);
  const paging = record(v.page);
  if (typeof paging.limit !== 'number') throw invalid();
  return {
    balance: text(v.balance),
    unpaidSentOrders: text(v.unpaidSentOrders),
    aging: {
      days0to7: text(aging.days0to7),
      days8to14: text(aging.days8to14),
      days15to30: text(aging.days15to30),
      over30: text(aging.over30),
    },
    data: rows(v.data, (row) => {
      const e = record(row);
      return {
        id: text(e.id),
        entryType: oneOf(e.entryType, ['DEBT_CHARGE', 'REPAYMENT', 'REVERSAL']),
        amount: text(e.amount),
        currency: text(e.currency),
        orderId: optionalText(e.orderId),
        orderNumber: optionalText(e.orderNumber),
        paymentId: optionalText(e.paymentId),
        tenderType: e.tenderType
          ? oneOf(e.tenderType, ['CASH', 'TRANSFER', 'DEBT'] as const)
          : null,
        runningBalance: text(e.runningBalance),
        createdAt: text(e.createdAt),
      };
    }),
    page: { limit: paging.limit, nextCursor: optionalText(paging.nextCursor) },
  };
}

export function parseRepayment(value: unknown): RepaymentDto {
  const v = record(value);
  return {
    paymentId: text(v.paymentId),
    customerId: text(v.customerId),
    amount: text(v.amount),
    tenderType: oneOf(v.tenderType, ['CASH', 'TRANSFER']),
    balance: text(v.balance),
  };
}

export function parseFulfillmentOrder(value: unknown): FulfillmentOrderDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    status: oneOf(v.status, ORDER_STATUSES),
    customerName: optionalText(v.customerName),
    dispatchDepartmentId: text(v.dispatchDepartmentId),
    pushedAt: text(v.pushedAt),
    fulfilledAt: optionalText(v.fulfilledAt),
    items: pairs(v.items, ['itemId', 'name', 'uom', 'quantity', 'onHand']),
  };
}

export function parseFulfilmentSummary(value: unknown): FulfillmentSummaryDto {
  const v = record(value);
  const count = (n: unknown) => {
    if (typeof n !== 'number') throw invalid();
    return n;
  };
  return {
    batchesAccepted: count(v.batchesAccepted),
    ordersFulfilled: count(v.ordersFulfilled),
    ordersWaiting: count(v.ordersWaiting),
  };
}

export function parseStockCount(value: unknown): StockCountDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    departmentId: text(v.departmentId),
    note: optionalText(v.note),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    lines: pairs(v.lines, ['itemId', 'countedQuantity', 'expectedQuantity', 'varianceQuantity']),
  };
}

export function parseAvailability(value: unknown): AvailabilityDto {
  const v = record(value);
  return {
    departments: pairs(v.departments, ['id', 'name']),
    items: pairs(v.items, ['departmentId', 'itemId', 'name', 'uom', 'quantity']),
  };
}

export const parseDepartmentChoices = (value: unknown) => pairs(value, ['id', 'name']);

export function parseInventoryBalance(value: unknown): InventoryBalanceDto {
  const v = record(value);
  const change = v.lastChange ? record(v.lastChange) : null;
  return {
    departmentId: text(v.departmentId),
    departmentName: text(v.departmentName),
    itemId: text(v.itemId),
    itemName: text(v.itemName),
    itemType: text(v.itemType),
    uom: text(v.uom),
    quantity: text(v.quantity),
    reorderLevel: optionalText(v.reorderLevel),
    low: v.low === true,
    lastChange: change && {
      movementType: oneOf(change.movementType, MOVEMENT_TYPES),
      sourceNumber: optionalText(change.sourceNumber),
      at: text(change.at),
    },
  };
}

export function parseStockHistory(value: unknown): StockHistoryRowDto {
  const v = record(value);
  return {
    id: text(v.id),
    movementType: oneOf(v.movementType, MOVEMENT_TYPES),
    sourceNumber: optionalText(v.sourceNumber),
    quantityDelta: text(v.quantityDelta),
    balance: text(v.balance),
    createdByName: text(v.createdByName),
    createdAt: text(v.createdAt),
  };
}

export function parseInventoryMovement(value: unknown): InventoryMovementDto {
  const v = record(value);
  return {
    id: text(v.id),
    departmentId: text(v.departmentId),
    itemId: text(v.itemId),
    uom: text(v.uom),
    quantityDelta: text(v.quantityDelta),
    movementType: text(v.movementType) as InventoryMovementDto['movementType'],
    sourceType: text(v.sourceType),
    sourceId: text(v.sourceId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
  };
}

export function parseAdjustment(value: unknown): InventoryAdjustmentDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    departmentId: text(v.departmentId),
    itemId: text(v.itemId),
    quantity: text(v.quantity),
    reason: text(v.reason),
    countId: optionalText(v.countId),
    createdAt: text(v.createdAt),
  };
}

export function parseIncident(value: unknown): IncidentDto {
  const v = record(value);
  return {
    id: text(v.id),
    type: oneOf(v.type, INCIDENT_TYPES),
    severity: oneOf(v.severity, ['LOW', 'MEDIUM', 'HIGH']),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    subjectType: text(v.subjectType),
    subjectId: text(v.subjectId),
    summary: record(v.summary),
    status: oneOf(v.status, ['OPEN']),
    createdAt: text(v.createdAt),
    departmentName: text(v.departmentName),
    number: optionalText(v.number),
    batchId: optionalText(v.batchId),
    batchNumber: optionalText(v.batchNumber),
    lines: rows(v.lines, (row) => {
      const l = record(row);
      return {
        itemId: optionalText(l.itemId),
        label: text(l.label),
        uom: optionalText(l.uom),
        expected: text(l.expected),
        counted: text(l.counted),
      };
    }),
    reason: optionalText(v.reason),
    madeByName: optionalText(v.madeByName),
    countedByName: optionalText(v.countedByName),
    customerName: optionalText(v.customerName),
  };
}

export function parsePurchaseOrder(value: unknown): PurchaseOrderDto {
  const v = record(value);
  if (typeof v.version !== 'number') throw invalid();
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    supplierId: text(v.supplierId),
    supplierName: text(v.supplierName),
    createdByName: text(v.createdByName),
    totalAmount: text(v.totalAmount),
    status: oneOf(v.status, PURCHASE_ORDER_STATUSES),
    expectedOn: optionalText(v.expectedOn),
    notes: optionalText(v.notes),
    currency: text(v.currency),
    cancelReason: optionalText(v.cancelReason),
    cancelledAt: optionalText(v.cancelledAt),
    cancelledByMembershipId: optionalText(v.cancelledByMembershipId),
    version: v.version,
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    lines: rows(v.lines, (row) => {
      const l = record(row);
      return {
        id: text(l.id),
        itemId: text(l.itemId),
        itemName: text(l.itemName),
        uom: text(l.uom),
        orderedQuantity: text(l.orderedQuantity),
        receivedQuantity: text(l.receivedQuantity),
        expectedUnitCost: text(l.expectedUnitCost),
      };
    }),
    ...(Array.isArray(v.receipts)
      ? {
          receipts: rows(v.receipts, (row) => {
            const r = record(row);
            return {
              id: text(r.id),
              number: text(r.number),
              receivedOn: text(r.receivedOn),
              status: oneOf(r.status, ['POSTED', 'REVERSED']),
              totalAmount: text(r.totalAmount),
              currency: text(r.currency),
            };
          }),
        }
      : {}),
  };
}

export function parseActivityItem(value: unknown): ActivityItemDto {
  const v = record(value);
  const target = record(v.target);
  const amount = optionalText(v.amount);
  const currency = optionalText(v.currency);
  const detail = optionalText(v.detail);
  return {
    id: text(v.id),
    type: oneOf(v.type, ACTIVITY_TYPES),
    occurredAt: text(v.occurredAt),
    title: text(v.title),
    actorName: text(v.actorName),
    departmentName: text(v.departmentName),
    ...(detail !== null ? { detail } : {}),
    ...(amount !== null ? { amount } : {}),
    ...(currency !== null ? { currency } : {}),
    status: text(v.status),
    target: { kind: text(target.kind), id: text(target.id) },
  };
}

export function parseShift(value: unknown): ShiftDto {
  const v = record(value);
  if (typeof v.version !== 'number') throw invalid();
  return {
    id: text(v.id),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    status: oneOf(v.status, SHIFT_STATUSES),
    openedByMembershipId: text(v.openedByMembershipId),
    openedByName: text(v.openedByName),
    openedAt: text(v.openedAt),
    sealedAt: optionalText(v.sealedAt),
    version: v.version,
    counts: rows(v.counts, (row) => {
      const c = record(row);
      return {
        id: text(c.id),
        phase: oneOf(c.phase, ['OPENING', 'CLOSING']),
        kind: oneOf(c.kind, ['CASH', 'ITEM']),
        itemId: optionalText(c.itemId),
        counted: text(c.counted),
        currency: optionalText(c.currency),
      };
    }),
    signatures: rows(v.signatures, (row) => {
      const s = record(row);
      return {
        id: text(s.id),
        membershipId: text(s.membershipId),
        role: oneOf(s.role, ['OUTGOING', 'INCOMING']),
        decision: oneOf(s.decision, ['SUBMITTED', 'CO_SIGNED', 'DISPUTED']),
        comment: optionalText(s.comment),
        signedAt: text(s.signedAt),
        signedByName: optionalText(s.signedByName),
      };
    }),
  };
}

export function parseShiftCash(value: unknown): ShiftCashDto {
  const v = record(value);
  return {
    shiftId: text(v.shiftId),
    currency: text(v.currency),
    openingFloat: text(v.openingFloat),
    sales: text(v.sales),
    repayments: text(v.repayments),
    otherIncome: text(v.otherIncome),
    paidOut: text(v.paidOut),
    awaitingApproval: text(v.awaitingApproval),
    expected: text(v.expected),
    transfers: text(v.transfers),
    onCredit: text(v.onCredit),
    unpaidOrders: text(v.unpaidOrders),
    approvalLimit: text(v.approvalLimit),
    outflows: rows(v.outflows, (row) => {
      const o = record(row);
      return {
        id: text(o.id),
        number: text(o.number),
        kind: oneOf(o.kind, EXPENSE_KINDS),
        category: text(o.category) as CashExpenseDto['category'],
        reason: text(o.reason),
        payee: optionalText(o.payee),
        status: oneOf(o.status, ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED']),
        amount: text(o.amount),
        awaitingReceipt: o.awaitingReceipt === true,
        createdAt: text(o.createdAt),
      };
    }),
  };
}

export const parseCashRecipients = (value: unknown): CashRecipientDto[] =>
  pairs(value, ['membershipId', 'displayName', 'roleName']);

export function parseCreditAccounts(value: unknown): CreditAccountsDto {
  const v = record(value);
  const aging = record(v.aging);
  return {
    total: text(v.total),
    aging: {
      days0to7: text(aging.days0to7),
      days8to14: text(aging.days8to14),
      days15to30: text(aging.days15to30),
      over30: text(aging.over30),
    },
    accounts: rows(v.accounts, (row) => {
      const a = record(row);
      const oldest = a.oldestUnpaid ? record(a.oldestUnpaid) : null;
      return {
        customerId: text(a.customerId),
        displayName: text(a.displayName),
        creditCeiling: text(a.creditCeiling),
        currency: text(a.currency),
        balance: text(a.balance),
        unpaidSentOrders: text(a.unpaidSentOrders),
        oldestUnpaid: oldest && {
          orderId: optionalText(oldest.orderId),
          orderNumber: optionalText(oldest.orderNumber),
          createdAt: text(oldest.createdAt),
        },
      };
    }),
  };
}

const reconciliationLine = (row: unknown) => {
  const l = record(row);
  return {
    kind: oneOf(l.kind, ['CASH', 'ITEM']),
    itemId: optionalText(l.itemId),
    label: text(l.label),
    currency: optionalText(l.currency),
    expected: optionalText(l.expected),
    counted: text(l.counted),
    variance: optionalText(l.variance),
  };
};

export function parseReconciliation(value: unknown): ShiftReconciliationDto {
  const v = record(value);
  // `null` while Dispatch has still to make its blind count.
  if (v.hasVariance !== null && typeof v.hasVariance !== 'boolean') throw invalid();
  return {
    shiftId: text(v.shiftId),
    status: oneOf(v.status, SHIFT_STATUSES),
    hasVariance: v.hasVariance,
    lines: rows(v.lines, reconciliationLine),
  };
}

const counted = (value: unknown) => {
  const v = record(value);
  if (typeof v.count !== 'number') throw invalid();
  return { count: v.count, amount: text(v.amount) };
};

export function parsePurchasingSummary(value: unknown): PurchasingSummaryDto {
  const v = record(value);
  return {
    currency: text(v.currency),
    ordered: counted(v.ordered),
    delivered: counted(v.delivered),
    outstanding: counted(v.outstanding),
    toCome: rows(v.toCome, (row) => {
      const l = record(row);
      return {
        ...itemLine(row),
        purchaseOrderId: text(l.purchaseOrderId),
        number: text(l.number),
        supplierName: text(l.supplierName),
        quantity: text(l.quantity),
        expectedOn: optionalText(l.expectedOn),
      };
    }),
  };
}

export function parseFinanceSummary(value: unknown): FinanceSummaryDto {
  const v = record(value);
  const trail = v.cashTrail === null ? null : record(v.cashTrail);
  return {
    currency: text(v.currency),
    orderPayments: text(v.orderPayments),
    repayments: text(v.repayments),
    otherIncome: text(v.otherIncome),
    paidOut: text(v.paidOut),
    net: text(v.net),
    awaitingApproval: text(v.awaitingApproval),
    cashTrail: trail && {
      openingFloat: text(trail.openingFloat),
      cashTaken: text(trail.cashTaken),
      paidOut: text(trail.paidOut),
      givenToSomeone: text(trail.givenToSomeone),
      left: text(trail.left),
    },
  };
}

export function parseFinanceMovement(value: unknown): FinanceMovementDto {
  const v = record(value);
  return {
    id: text(v.id),
    source: oneOf(v.source, FINANCE_SOURCES),
    amount: text(v.amount),
    currency: text(v.currency),
    method: oneOf(v.method, MONEY_METHODS),
    number: optionalText(v.number),
    orderId: optionalText(v.orderId),
    customerName: optionalText(v.customerName),
    category: optionalText(v.category) as FinanceMovementDto['category'],
    reason: optionalText(v.reason),
    reversalReason: optionalText(v.reversalReason),
    party: optionalText(v.party),
    bankReference: optionalText(v.bankReference),
    departmentName: text(v.departmentName),
    recordedByMembershipId: text(v.recordedByMembershipId),
    recordedByName: text(v.recordedByName),
    status: oneOf(v.status, ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED']),
    version: typeof v.version === 'number' ? v.version : null,
    reversal: v.reversal === true,
    reversible: v.reversible === true,
    awaitingReceipt: v.awaitingReceipt === true,
    at: text(v.at),
  };
}

export function parseIncome(value: unknown): CashReceiptDto {
  const v = record(value);
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    category: oneOf(v.category, INCOME_CATEGORIES),
    method: oneOf(v.method, MONEY_METHODS),
    amount: text(v.amount),
    currency: text(v.currency),
    reason: text(v.reason),
    payer: optionalText(v.payer),
    reversesReceiptId: optionalText(v.reversesReceiptId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
  };
}

export const parseDuty = (value: unknown): DutyDto[] =>
  rows(value, (row) => {
    const d = record(row);
    const shift = d.shift === null ? null : record(d.shift);
    return {
      departmentId: text(d.departmentId),
      departmentName: text(d.departmentName),
      departmentType: oneOf(d.departmentType, DEPARTMENT_TYPES),
      branchId: text(d.branchId),
      branchName: text(d.branchName),
      shift: shift && {
        id: text(shift.id),
        status: oneOf(shift.status, SHIFT_STATUSES),
        openedByName: text(shift.openedByName),
        openedAt: text(shift.openedAt),
      },
    };
  });

export function parseHandover(value: unknown): HandoverRowDto {
  const v = record(value);
  return {
    shiftId: text(v.shiftId),
    departmentId: text(v.departmentId),
    departmentName: text(v.departmentName),
    openedAt: text(v.openedAt),
    sealedAt: text(v.sealedAt),
    handedOverByName: text(v.handedOverByName),
    acceptedByName: optionalText(v.acceptedByName),
    explanation: optionalText(v.explanation),
    lines: rows(v.lines, (row) => ({
      ...reconciliationLine(row),
      uom: optionalText(record(row).uom),
    })),
  };
}

export const parseAssignments = (value: unknown): ShiftAssignmentDto[] =>
  rows(value, (row) => {
    const a = record(row);
    return {
      id: text(a.id),
      branchId: text(a.branchId),
      departmentId: text(a.departmentId),
      departmentName: text(a.departmentName),
      membershipId: text(a.membershipId),
      displayName: text(a.displayName),
      date: text(a.date),
      slot: oneOf(a.slot, SHIFT_SLOTS),
    };
  });

export const parseAssignable = (value: unknown): AssignablePersonDto[] =>
  pairs(value, ['membershipId', 'displayName']);
