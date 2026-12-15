import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { catalogItems, customers } from './master-data.schema.js';
import { departments, tenants } from './tenancy.schema.js';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const amount = (name: string) => numeric(name, { precision: 19, scale: 4 });
const tenantId = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' });
const id = () => uuid('id').defaultRandom().primaryKey();
const moment = (name: string) => timestamp(name, { withTimezone: true });

export const orders = pgTable(
  'orders',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    customerId: uuid('customer_id'),
    number: varchar('number', { length: 20 }).notNull(),
    status: varchar('status', { length: 40 })
      .default('PENDING_SETTLEMENT')
      .notNull(),
    paymentStatus: varchar('payment_status', { length: 30 })
      .default('UNPAID')
      .notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    totalAmount: amount('total_amount').notNull(),
    dispatchDepartmentId: uuid('dispatch_department_id'),
    pushedAt: moment('pushed_at'),
    pushedByMembershipId: uuid('pushed_by_membership_id'),
    fulfilledAt: moment('fulfilled_at'),
    fulfilledByMembershipId: uuid('fulfilled_by_membership_id'),
    fulfilledDeviceId: varchar('fulfilled_device_id', { length: 100 }),
    cancelledAt: moment('cancelled_at'),
    cancelledByMembershipId: uuid('cancelled_by_membership_id'),
    cancelReason: text('cancel_reason'),
    shiftId: uuid('shift_id'),
    version: integer('version').default(1).notNull(),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('orders_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('orders_tenant_id_id_unique').on(table.tenantId, table.id),
    index('orders_list_idx').on(table.tenantId, table.createdAt, table.id),
    index('orders_queue_idx').on(
      table.tenantId,
      table.dispatchDepartmentId,
      table.status,
      table.pushedAt,
    ),
    check(
      'orders_status_check',
      sql`${table.status} IN ('PENDING_SETTLEMENT', 'PAID_PENDING_DISPATCH', 'CREDIT_APPROVED_PENDING_DISPATCH', 'PUSHED', 'FULFILLED', 'CANCELLED')`,
    ),
    foreignKey({
      name: 'orders_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      name: 'orders_customer_fk',
      columns: [table.tenantId, table.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    tenantId: tenantId(),
    orderId: uuid('order_id').notNull(),
    itemId: uuid('item_id').notNull(),
    quantity: amount('quantity').notNull(),
    unitPrice: amount('unit_price').notNull(),
    lineTotal: amount('line_total').notNull(),
  },
  (table) => [
    unique('order_items_item_unique').on(table.orderId, table.itemId),
    index('order_items_order_idx').on(table.tenantId, table.orderId),
    foreignKey({
      name: 'order_items_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    foreignKey({
      name: 'order_items_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

/** Append-only. A correction is a negative row linked to the one it reverses. */
export const payments = pgTable(
  'payments',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    orderId: uuid('order_id'),
    customerId: uuid('customer_id'),
    purpose: varchar('purpose', { length: 20 }).notNull(),
    tenderType: varchar('tender_type', { length: 10 }).notNull(),
    amount: amount('amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    bankReference: varchar('bank_reference', { length: 100 }),
    reversesPaymentId: uuid('reverses_payment_id'),
    shiftId: uuid('shift_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('payments_order_idx').on(table.tenantId, table.orderId),
    index('payments_shift_idx').on(
      table.tenantId,
      table.departmentId,
      table.createdAt,
    ),
    unique('payments_reverses_unique').on(
      table.tenantId,
      table.reversesPaymentId,
    ),
    check(
      'payments_purpose_check',
      sql`${table.purpose} IN ('ORDER_TENDER', 'DEBT_REPAYMENT')`,
    ),
    check(
      'payments_tender_check',
      sql`${table.tenderType} IN ('CASH', 'TRANSFER', 'DEBT')`,
    ),
    check(
      'payments_amount_check',
      sql`(${table.amount} > 0 AND ${table.reversesPaymentId} IS NULL) OR (${table.amount} < 0 AND ${table.reversesPaymentId} IS NOT NULL)`,
    ),
    check(
      'payments_transfer_reference_check',
      sql`${table.tenderType} <> 'TRANSFER' OR ${table.bankReference} IS NOT NULL`,
    ),
    check(
      'payments_debt_check',
      sql`${table.tenderType} <> 'DEBT' OR (${table.customerId} IS NOT NULL AND ${table.purpose} = 'ORDER_TENDER')`,
    ),
    foreignKey({
      name: 'payments_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    foreignKey({
      name: 'payments_customer_fk',
      columns: [table.tenantId, table.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }),
  ],
);

/** Append-only receivables: charges are positive, repayments and reversals negative. */
export const customerLedgerEntries = pgTable(
  'customer_ledger_entries',
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid('customer_id').notNull(),
    entryType: varchar('entry_type', { length: 20 }).notNull(),
    amount: amount('amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    paymentId: uuid('payment_id'),
    orderId: uuid('order_id'),
    reversesEntryId: uuid('reverses_entry_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('customer_ledger_entries_customer_idx').on(
      table.tenantId,
      table.customerId,
      table.createdAt,
      table.id,
    ),
    check(
      'customer_ledger_entries_type_check',
      sql`${table.entryType} IN ('DEBT_CHARGE', 'REPAYMENT', 'REVERSAL')`,
    ),
    foreignKey({
      name: 'customer_ledger_entries_customer_fk',
      columns: [table.tenantId, table.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }),
  ],
);
