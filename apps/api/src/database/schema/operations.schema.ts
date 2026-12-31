/**
 * @file Operational tables: inventory ledger and the Week 2 workflows built on it.
 * Every table is tenant-scoped and protected by RLS in its migration.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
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

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    itemId: uuid('item_id').notNull(),
    uom: varchar('uom', { length: 50 }).notNull(),
    quantityDelta: amount('quantity_delta').notNull(),
    movementType: varchar('movement_type', { length: 40 }).notNull(),
    sourceType: varchar('source_type', { length: 40 }).notNull(),
    sourceId: uuid('source_id').notNull(),
    sourceLineId: uuid('source_line_id').notNull(),
    reversesMovementId: uuid('reverses_movement_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    shiftId: uuid('shift_id'),
    clientTimestamp: timestamp('client_timestamp', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    check('inventory_movements_nonzero', sql`${table.quantityDelta} <> 0`),
    unique('inventory_movements_source_unique').on(
      table.tenantId,
      table.sourceType,
      table.sourceLineId,
      table.movementType,
    ),
    index('inventory_movements_location_idx').on(
      table.tenantId,
      table.departmentId,
      table.itemId,
      table.createdAt,
      table.id,
    ),
    index('inventory_movements_history_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
    foreignKey({
      name: 'inventory_movements_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      name: 'inventory_movements_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const inventoryBalances = pgTable(
  'inventory_balances',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    departmentId: uuid('department_id').notNull(),
    itemId: uuid('item_id').notNull(),
    quantity: amount('quantity').default('0').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: 'inventory_balances_pk',
      columns: [table.tenantId, table.departmentId, table.itemId],
    }),
    check('inventory_balances_nonnegative', sql`${table.quantity} >= 0`),
    foreignKey({
      name: 'inventory_balances_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      name: 'inventory_balances_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const documentSequences = pgTable(
  'document_sequences',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').notNull(),
    kind: varchar('kind', { length: 3 }).notNull(),
    nextValue: integer('next_value').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'document_sequences_pk',
      columns: [table.tenantId, table.branchId, table.kind],
    }),
  ],
);
