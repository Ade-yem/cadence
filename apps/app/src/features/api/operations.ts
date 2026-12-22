/**
 * @file Runtime parsers for the operational API responses.
 */
import {
  ACTIVITY_TYPES,
  ORDER_STATUSES,
  PURCHASE_ORDER_STATUSES,
  SHIFT_STATUSES,
} from '@repo/shared';
import type {
  AcceptedTransferDto,
  ActivityItemDto,
  CashExpenseDto,
  CustomerLedgerDto,
  AvailabilityDto,
  FulfillmentOrderDto,
  IncidentDto,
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
    supplierReference: text(v.supplierReference),
    receivedOn: text(v.receivedOn),
    status: oneOf(v.status, ['POSTED', 'REVERSED']),
    totalAmount: text(v.totalAmount),
    currency: text(v.currency),
    notes: optionalText(v.notes),
    reversesReceiptId: optionalText(v.reversesReceiptId),
    reversalReason: optionalText(v.reversalReason),
    purchaseOrderId: optionalText(v.purchaseOrderId),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    lines: rows(v.lines, (row) => {
      const l = record(row);
      return {
        id: text(l.id),
        itemId: text(l.itemId),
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

export function parseBatch(value: unknown): ProductionBatchDto {
  const v = record(value);
  const transfer = record(v.transfer);
  return {
    id: text(v.id),
    number: text(v.number),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    sourceDepartmentId: text(v.sourceDepartmentId),
    destinationDepartmentId: text(v.destinationDepartmentId),
    status: oneOf(v.status, ['POSTED', 'REVERSED']),
    notes: optionalText(v.notes),
    reversalReason: optionalText(v.reversalReason),
    shiftId: optionalText(v.shiftId),
    createdByMembershipId: text(v.createdByMembershipId),
    createdAt: text(v.createdAt),
    transfer: {
      id: text(transfer.id),
      number: text(transfer.number),
      status: oneOf(transfer.status, [
        'PENDING',
        'ACCEPTED',
        'ACCEPTED_WITH_DISCREPANCY',
        'CANCELLED',
      ]),
    },
    materials: pairs(v.materials, ['itemId', 'quantity']),
    outputs: rows(v.outputs, (row) => {
      const o = record(row);
      return {
        itemId: text(o.itemId),
        quantity: text(o.quantity),
        expectedQuantity: optionalText(o.expectedQuantity),
        yieldVariance: optionalText(o.yieldVariance),
        yieldVariancePercent: optionalText(o.yieldVariancePercent),
      };
    }),
    waste: rows(v.waste, (row) => {
      const w = record(row);
      return {
        itemId: text(w.itemId),
        quantity: text(w.quantity),
        reason: text(w.reason) as ProductionBatchDto['waste'][number]['reason'],
        note: optionalText(w.note),
      };
    }),
  };
}

export function parseProductionOptions(value: unknown): ProductionOptionsDto {
  const v = record(value);
  return {
    materials: pairs(v.materials, ['id', 'name', 'uom']),
    products: pairs(v.products, ['id', 'name', 'uom']),
    stores: pairs(v.stores, ['id', 'name']),
    dispatch: pairs(v.dispatch, ['id', 'name']),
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
    lines: pairs(v.lines, ['id', 'itemId', 'itemName', 'uom']),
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
        paymentId: optionalText(e.paymentId),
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
    items: pairs(v.items, ['itemId', 'name', 'uom', 'quantity']),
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
  return {
    departmentId: text(v.departmentId),
    departmentName: text(v.departmentName),
    itemId: text(v.itemId),
    itemName: text(v.itemName),
    itemType: text(v.itemType),
    uom: text(v.uom),
    quantity: text(v.quantity),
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

export function parseIncident(value: unknown): IncidentDto {
  const v = record(value);
  return {
    id: text(v.id),
    type: oneOf(v.type, ['TRANSFER_DISCREPANCY', 'DEBT_CEILING_BREACH']),
    severity: oneOf(v.severity, ['LOW', 'MEDIUM', 'HIGH']),
    branchId: text(v.branchId),
    departmentId: text(v.departmentId),
    subjectType: text(v.subjectType),
    subjectId: text(v.subjectId),
    summary: record(v.summary),
    status: oneOf(v.status, ['OPEN']),
    createdAt: text(v.createdAt),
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
  return {
    id: text(v.id),
    type: oneOf(v.type, ACTIVITY_TYPES),
    occurredAt: text(v.occurredAt),
    title: text(v.title),
    actorName: text(v.actorName),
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
      };
    }),
  };
}

export function parseReconciliation(value: unknown): ShiftReconciliationDto {
  const v = record(value);
  if (typeof v.hasVariance !== 'boolean') throw invalid();
  return {
    shiftId: text(v.shiftId),
    status: oneOf(v.status, SHIFT_STATUSES),
    hasVariance: v.hasVariance,
    lines: rows(v.lines, (row) => {
      const l = record(row);
      return {
        kind: oneOf(l.kind, ['CASH', 'ITEM']),
        itemId: optionalText(l.itemId),
        label: text(l.label),
        currency: optionalText(l.currency),
        expected: text(l.expected),
        counted: text(l.counted),
        variance: text(l.variance),
      };
    }),
  };
}
