import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { catalogItems } from './master-data.schema.js';
import { departments, tenants } from './tenancy.schema.js';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const amount = (name: string) => numeric(name, { precision: 19, scale: 4 });
const tenantId = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' });
const id = () => uuid('id').defaultRandom().primaryKey();

export const stockCounts = pgTable(
  'stock_counts',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    number: varchar('number', { length: 20 }).notNull(),
    note: text('note'),
    shiftId: uuid('shift_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('stock_counts_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('stock_counts_tenant_id_id_unique').on(table.tenantId, table.id),
    index('stock_counts_list_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
    foreignKey({
      name: 'stock_counts_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);

export const stockCountLines = pgTable(
  'stock_count_lines',
  {
    id: id(),
    tenantId: tenantId(),
    countId: uuid('count_id').notNull(),
    itemId: uuid('item_id').notNull(),
    countedQuantity: amount('counted_quantity').notNull(),
    expectedQuantity: amount('expected_quantity').notNull(),
    varianceQuantity: amount('variance_quantity').notNull(),
  },
  (table) => [
    unique('stock_count_lines_item_unique').on(table.countId, table.itemId),
    index('stock_count_lines_count_idx').on(table.tenantId, table.countId),
    foreignKey({
      name: 'stock_count_lines_count_fk',
      columns: [table.tenantId, table.countId],
      foreignColumns: [stockCounts.tenantId, stockCounts.id],
    }),
    foreignKey({
      name: 'stock_count_lines_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const inventoryAdjustments = pgTable(
  'inventory_adjustments',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    itemId: uuid('item_id').notNull(),
    number: varchar('number', { length: 20 }).notNull(),
    quantityDelta: amount('quantity_delta').notNull(),
    reason: text('reason').notNull(),
    countId: uuid('count_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('inventory_adjustments_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    check('inventory_adjustments_nonzero', sql`${table.quantityDelta} <> 0`),
    foreignKey({
      name: 'inventory_adjustments_count_fk',
      columns: [table.tenantId, table.countId],
      foreignColumns: [stockCounts.tenantId, stockCounts.id],
    }),
    foreignKey({
      name: 'inventory_adjustments_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);
