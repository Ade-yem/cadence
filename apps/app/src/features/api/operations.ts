/**
 * @file Runtime parsers for the operational API responses.
 */
import { ORDER_STATUSES } from '@repo/shared';
import type {
  AcceptedTransferDto,
  CashExpenseDto,
  CustomerLedgerDto,
  AvailabilityDto,
  FulfillmentOrderDto,
  StockCountDto,
  OrderDto,
  RepaymentDto,
  ProcurementReceiptDto,
  ProductionBatchDto,
  ProductionOptionsDto,
  TransferForDispatchDto,
} from '@repo/shared';
import { invalid, optionalText, record, rows, text } from './contracts';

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
