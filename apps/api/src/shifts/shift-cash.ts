/**
 * @file What a shift's drawer should hold, derived from the payments and cash records made during it.
 */
import type { ShiftCashDto } from '@repo/shared';
import {
  and,
  desc,
  eq,
  gte,
  isNull,
  lte,
  ne,
  or,
  sql,
  type AnyColumn,
} from 'drizzle-orm';
import { tenantCurrency } from '../common/currency.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';
import { fromScaled, toScaled } from '../ledger/money.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';

type ShiftRow = typeof schema.shifts.$inferSelect;

/**
 * Rows that belong to a shift. Older rows carry no shift, so they count when their department
 * recorded them while it was open.
 */
function inShift(
  shift: ShiftRow,
  table: {
    shiftId: AnyColumn;
    departmentId: AnyColumn;
    createdAt: AnyColumn;
  },
) {
  return or(
    eq(table.shiftId, shift.id),
    and(
      isNull(table.shiftId),
      eq(table.departmentId, shift.departmentId),
      gte(table.createdAt, shift.openedAt),
      shift.sealedAt ? lte(table.createdAt, shift.sealedAt) : undefined,
    ),
  );
}

/** Money that moved during a shift, net of reversals. */
export async function shiftMoney(
  tx: TenantTx,
  tenantId: string,
  shift: ShiftRow,
) {
  const received = await tx
    .select({
      purpose: schema.payments.purpose,
      tenderType: schema.payments.tenderType,
      total: sql<string>`SUM(${schema.payments.amount})::numeric(19,4)::text`,
    })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.tenantId, tenantId),
        inShift(shift, schema.payments),
      ),
    )
    .groupBy(schema.payments.purpose, schema.payments.tenderType);
  const outflows = await tx
    .select()
    .from(schema.cashExpenses)
    .where(
      and(
        eq(schema.cashExpenses.tenantId, tenantId),
        // A bank transfer never touches the drawer.
        eq(schema.cashExpenses.method, 'CASH'),
        inShift(shift, schema.cashExpenses),
      ),
    )
    .orderBy(desc(schema.cashExpenses.createdAt));
  const [income] = await tx
    .select({
      total: sql<string>`COALESCE(SUM(${schema.cashReceipts.amount}), 0)::numeric(19,4)::text`,
    })
    .from(schema.cashReceipts)
    .where(
      and(
        eq(schema.cashReceipts.tenantId, tenantId),
        eq(schema.cashReceipts.method, 'CASH'),
        inShift(shift, schema.cashReceipts),
      ),
    );
  const sumOf = (tender: string, purpose?: string) =>
    received
      .filter(
        (r) => r.tenderType === tender && (!purpose || r.purpose === purpose),
      )
      .reduce((sum, r) => sum + toScaled(r.total), 0n);
  // A reversed expense stays taken out; the reversal beside it puts the cash back.
  const outflowTotal = (...statuses: string[]) =>
    outflows
      .filter((o) => statuses.includes(o.status))
      .reduce((sum, o) => sum + toScaled(o.amount), 0n);
  return {
    sales: sumOf('CASH', 'ORDER_TENDER'),
    repayments: sumOf('CASH', 'DEBT_REPAYMENT'),
    otherIncome: toScaled(income!.total),
    transfers: sumOf('TRANSFER'),
    onCredit: sumOf('DEBT'),
    paidOut: outflowTotal('APPROVED', 'REVERSED'),
    awaitingApproval: outflowTotal('PENDING_APPROVAL'),
    outflows,
  };
}

export async function shiftCash(
  tx: TenantTx,
  tenantId: string,
  shift: ShiftRow,
): Promise<ShiftCashDto> {
  const money = await shiftMoney(tx, tenantId, shift);
  const [float] = await tx
    .select({ counted: schema.shiftCounts.counted })
    .from(schema.shiftCounts)
    .where(
      and(
        eq(schema.shiftCounts.tenantId, tenantId),
        eq(schema.shiftCounts.shiftId, shift.id),
        eq(schema.shiftCounts.phase, 'OPENING'),
        eq(schema.shiftCounts.kind, 'CASH'),
      ),
    );
  const opening = toScaled(float?.counted ?? '0');
  const paid = tx
    .select({
      orderId: schema.payments.orderId,
      amount: sql<string>`SUM(${schema.payments.amount})`.as('paid_amount'),
    })
    .from(schema.payments)
    .where(eq(schema.payments.tenantId, tenantId))
    .groupBy(schema.payments.orderId)
    .as('paid');
  const [unpaid] = await tx
    .select({
      total: sql<string>`COALESCE(SUM(${schema.orders.totalAmount} - COALESCE(${paid.amount}, 0)), 0)::numeric(19,4)::text`,
    })
    .from(schema.orders)
    .leftJoin(paid, eq(paid.orderId, schema.orders.id))
    .where(
      and(
        eq(schema.orders.tenantId, tenantId),
        ne(schema.orders.status, 'CANCELLED'),
        inShift(shift, schema.orders),
      ),
    );
  const [tenant] = await tx
    .select({ settings: schema.tenants.settings })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId));
  return {
    shiftId: shift.id,
    currency: await tenantCurrency(tx as unknown as Database, tenantId),
    openingFloat: fromScaled(opening),
    sales: fromScaled(money.sales),
    repayments: fromScaled(money.repayments),
    otherIncome: fromScaled(money.otherIncome),
    paidOut: fromScaled(money.paidOut),
    awaitingApproval: fromScaled(money.awaitingApproval),
    expected: fromScaled(
      opening +
        money.sales +
        money.repayments +
        money.otherIncome -
        money.paidOut,
    ),
    transfers: fromScaled(money.transfers),
    onCredit: fromScaled(money.onCredit),
    unpaidOrders: unpaid!.total,
    approvalLimit: extractOperationsSettings(tenant?.settings).thresholds
      .expenseApprovalAmount,
    outflows: money.outflows.map((o) => ({
      id: o.id,
      number: o.number,
      kind: o.kind as ShiftCashDto['outflows'][number]['kind'],
      category: o.category as ShiftCashDto['outflows'][number]['category'],
      reason: o.reason,
      payee: o.payee,
      status: o.status as ShiftCashDto['outflows'][number]['status'],
      amount: o.amount,
      awaitingReceipt:
        Boolean(o.recipientMembershipId) &&
        o.status === 'APPROVED' &&
        !o.reversesExpenseId &&
        !o.receivedAt,
      createdAt: o.createdAt.toISOString(),
    })),
  };
}
