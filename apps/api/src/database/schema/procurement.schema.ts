import { sql } from 'drizzle-orm';
import {
  check,
  date,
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
import { catalogItems, suppliers } from './master-data.schema.js';
import { departments, tenants } from './tenancy.schema.js';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const amount = (name: string) => numeric(name, { precision: 19, scale: 4 });
const tenantId = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' });

export const procurementReceipts = pgTable(
  'procurement_receipts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    supplierId: uuid('supplier_id').notNull(),
    number: varchar('number', { length: 20 }).notNull(),
    supplierReference: varchar('supplier_reference', { length: 100 }).notNull(),
    receivedOn: date('received_on').notNull(),
    totalAmount: amount('total_amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: varchar('status', { length: 20 }).default('POSTED').notNull(),
    reversesReceiptId: uuid('reverses_receipt_id'),
    reversalReason: text('reversal_reason'),
    notes: text('notes'),
    shiftId: uuid('shift_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('procurement_receipts_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('procurement_receipts_tenant_id_id_unique').on(
      table.tenantId,
      table.id,
    ),
    unique('procurement_receipts_reverses_unique').on(
      table.tenantId,
      table.reversesReceiptId,
    ),
    index('procurement_receipts_list_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
    check(
      'procurement_receipts_status_check',
      sql`${table.status} IN ('POSTED', 'REVERSED')`,
    ),
    foreignKey({
      name: 'procurement_receipts_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      name: 'procurement_receipts_supplier_fk',
      columns: [table.tenantId, table.supplierId],
      foreignColumns: [suppliers.tenantId, suppliers.id],
    }),
  ],
);

export const procurementReceiptLines = pgTable(
  'procurement_receipt_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    receiptId: uuid('receipt_id').notNull(),
    itemId: uuid('item_id').notNull(),
    quantity: amount('quantity').notNull(),
    unitCost: amount('unit_cost').notNull(),
    lineTotal: amount('line_total').notNull(),
  },
  (table) => [
    unique('procurement_receipt_lines_item_unique').on(
      table.receiptId,
      table.itemId,
    ),
    index('procurement_receipt_lines_receipt_idx').on(
      table.tenantId,
      table.receiptId,
    ),
    foreignKey({
      name: 'procurement_receipt_lines_receipt_fk',
      columns: [table.tenantId, table.receiptId],
      foreignColumns: [procurementReceipts.tenantId, procurementReceipts.id],
    }),
    foreignKey({
      name: 'procurement_receipt_lines_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const cashExpenses = pgTable(
  'cash_expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    number: varchar('number', { length: 20 }).notNull(),
    category: varchar('category', { length: 30 }).notNull(),
    amount: amount('amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    reason: text('reason').notNull(),
    payee: varchar('payee', { length: 160 }),
    reference: varchar('reference', { length: 100 }),
    status: varchar('status', { length: 30 }).notNull(),
    decidedByMembershipId: uuid('decided_by_membership_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    reversesExpenseId: uuid('reverses_expense_id'),
    shiftId: uuid('shift_id'),
    version: integer('version').default(1).notNull(),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('cash_expenses_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('cash_expenses_reverses_unique').on(
      table.tenantId,
      table.reversesExpenseId,
    ),
    index('cash_expenses_list_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
    check(
      'cash_expenses_status_check',
      sql`${table.status} IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED')`,
    ),
    // Only a reversing record may be negative.
    check(
      'cash_expenses_amount_check',
      sql`(${table.amount} > 0 AND ${table.reversesExpenseId} IS NULL) OR (${table.amount} < 0 AND ${table.reversesExpenseId} IS NOT NULL)`,
    ),
    foreignKey({
      name: 'cash_expenses_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);
