import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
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

export const productionBatches = pgTable(
  'production_batches',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    sourceDepartmentId: uuid('source_department_id').notNull(),
    /** Set when the batch is sent. */
    destinationDepartmentId: uuid('destination_department_id'),
    number: varchar('number', { length: 20 }).notNull(),
    status: varchar('status', { length: 20 }).default('POSTED').notNull(),
    notes: text('notes'),
    /** Why the materials counted afterwards were not what should have been left. */
    differenceReason: text('difference_reason'),
    reversalReason: text('reversal_reason'),
    reversedByMembershipId: uuid('reversed_by_membership_id'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    shiftId: uuid('shift_id'),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('production_batches_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('production_batches_tenant_id_id_unique').on(
      table.tenantId,
      table.id,
    ),
    index('production_batches_list_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
    check(
      'production_batches_status_check',
      sql`${table.status} IN ('POSTED', 'REVERSED')`,
    ),
    foreignKey({
      name: 'production_batches_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);

const batchLine = () => ({
  id: id(),
  tenantId: tenantId(),
  batchId: uuid('batch_id').notNull(),
  itemId: uuid('item_id').notNull(),
  quantity: amount('quantity').notNull(),
});

export const productionBatchMaterials = pgTable(
  'production_batch_materials',
  {
    ...batchLine(),
    /** On record in the store straight after the batch, and what was counted there. */
    expectedLeft: amount('expected_left'),
    countedLeft: amount('counted_left'),
  },
  (table) => [
    check(
      'production_batch_materials_left_check',
      sql`(${table.expectedLeft} IS NULL) = (${table.countedLeft} IS NULL) AND COALESCE(${table.countedLeft}, 0) >= 0`,
    ),
    unique('production_batch_materials_item_unique').on(
      table.batchId,
      table.itemId,
    ),
    foreignKey({
      name: 'production_batch_materials_batch_fk',
      columns: [table.tenantId, table.batchId],
      foreignColumns: [productionBatches.tenantId, productionBatches.id],
    }),
    foreignKey({
      name: 'production_batch_materials_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const productionBatchOutputs = pgTable(
  'production_batch_outputs',
  {
    ...batchLine(),
    expectedQuantity: amount('expected_quantity'),
    yieldVariance: amount('yield_variance'),
    yieldVariancePercent: numeric('yield_variance_percent', {
      precision: 19,
      scale: 4,
    }),
  },
  (table) => [
    unique('production_batch_outputs_item_unique').on(
      table.batchId,
      table.itemId,
    ),
    foreignKey({
      name: 'production_batch_outputs_batch_fk',
      columns: [table.tenantId, table.batchId],
      foreignColumns: [productionBatches.tenantId, productionBatches.id],
    }),
    foreignKey({
      name: 'production_batch_outputs_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const productionBatchWaste = pgTable(
  'production_batch_waste',
  {
    ...batchLine(),
    reason: varchar('reason', { length: 30 }).notNull(),
    note: text('note'),
  },
  (table) => [
    index('production_batch_waste_batch_idx').on(table.tenantId, table.batchId),
    foreignKey({
      name: 'production_batch_waste_batch_fk',
      columns: [table.tenantId, table.batchId],
      foreignColumns: [productionBatches.tenantId, productionBatches.id],
    }),
    foreignKey({
      name: 'production_batch_waste_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const stockTransfers = pgTable(
  'stock_transfers',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    batchId: uuid('batch_id').notNull(),
    sourceDepartmentId: uuid('source_department_id').notNull(),
    destinationDepartmentId: uuid('destination_department_id').notNull(),
    number: varchar('number', { length: 20 }).notNull(),
    status: varchar('status', { length: 30 }).default('PENDING').notNull(),
    /** A count that differed and awaits its reason; it can no longer be changed. */
    lockedCount: jsonb('locked_count').$type<Record<string, string>>(),
    discrepancyReason: text('discrepancy_reason'),
    /** Null for batches sent as they were recorded, before sending was its own step. */
    sentByMembershipId: uuid('sent_by_membership_id'),
    acceptedByMembershipId: uuid('accepted_by_membership_id'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    version: integer('version').default(1).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('stock_transfers_number_unique').on(
      table.tenantId,
      table.branchId,
      table.number,
    ),
    unique('stock_transfers_tenant_id_id_unique').on(table.tenantId, table.id),
    unique('stock_transfers_batch_unique').on(table.tenantId, table.batchId),
    index('stock_transfers_pending_idx')
      .on(table.tenantId, table.destinationDepartmentId)
      .where(sql`${table.status} = 'PENDING'`),
    check(
      'stock_transfers_status_check',
      sql`${table.status} IN ('PENDING', 'ACCEPTED', 'ACCEPTED_WITH_DISCREPANCY', 'CANCELLED')`,
    ),
    foreignKey({
      name: 'stock_transfers_batch_fk',
      columns: [table.tenantId, table.batchId],
      foreignColumns: [productionBatches.tenantId, productionBatches.id],
    }),
    foreignKey({
      name: 'stock_transfers_destination_fk',
      columns: [table.tenantId, table.destinationDepartmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);

export const stockTransferLines = pgTable(
  'stock_transfer_lines',
  {
    id: id(),
    tenantId: tenantId(),
    transferId: uuid('transfer_id').notNull(),
    itemId: uuid('item_id').notNull(),
    submittedQuantity: amount('submitted_quantity').notNull(),
    acceptedQuantity: amount('accepted_quantity'),
    discrepancyQuantity: amount('discrepancy_quantity'),
  },
  (table) => [
    unique('stock_transfer_lines_item_unique').on(
      table.transferId,
      table.itemId,
    ),
    index('stock_transfer_lines_transfer_idx').on(
      table.tenantId,
      table.transferId,
    ),
    foreignKey({
      name: 'stock_transfer_lines_transfer_fk',
      columns: [table.tenantId, table.transferId],
      foreignColumns: [stockTransfers.tenantId, stockTransfers.id],
    }),
    foreignKey({
      name: 'stock_transfer_lines_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const incidents = pgTable(
  'incidents',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    type: varchar('type', { length: 40 }).notNull(),
    severity: varchar('severity', { length: 10 }).notNull(),
    subjectType: varchar('subject_type', { length: 40 }).notNull(),
    subjectId: uuid('subject_id').notNull(),
    summary: jsonb('summary').$type<Record<string, unknown>>().notNull(),
    status: varchar('status', { length: 20 }).default('OPEN').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('incidents_list_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    foreignKey({
      name: 'incidents_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);
