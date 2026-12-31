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
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { catalogItems } from './master-data.schema.js';
import { departments, tenantMemberships, tenants } from './tenancy.schema.js';

const tenantId = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' });

export const shifts = pgTable(
  'shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    status: varchar('status', { length: 30 }).default('OPEN').notNull(),
    openedByMembershipId: uuid('opened_by_membership_id').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    sealedAt: timestamp('sealed_at', { withTimezone: true }),
    version: integer('version').default(1).notNull(),
  },
  (table) => [
    unique('shifts_tenant_id_id_unique').on(table.tenantId, table.id),
    uniqueIndex('shifts_one_live_idx')
      .on(table.tenantId, table.departmentId)
      .where(sql`${table.status} <> 'SEALED'`),
    index('shifts_dept_idx').on(
      table.tenantId,
      table.departmentId,
      table.openedAt,
    ),
    check(
      'shifts_status_check',
      sql`${table.status} IN ('OPEN', 'DRAFT_HANDOVER', 'AWAITING_INCOMING_SIGNOFF', 'SEALED', 'DISPUTED')`,
    ),
    foreignKey({
      name: 'shifts_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
  ],
);

export const shiftCounts = pgTable(
  'shift_counts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    shiftId: uuid('shift_id').notNull(),
    phase: varchar('phase', { length: 16 }).notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    itemId: uuid('item_id'),
    counted: numeric('counted', { precision: 19, scale: 4 }).notNull(),
    currency: varchar('currency', { length: 3 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('shift_counts_shift_idx').on(table.tenantId, table.shiftId),
    check(
      'shift_counts_phase_check',
      sql`${table.phase} IN ('OPENING', 'CLOSING')`,
    ),
    check('shift_counts_kind_check', sql`${table.kind} IN ('CASH', 'ITEM')`),
    check('shift_counts_non_neg_check', sql`${table.counted} >= 0`),
    foreignKey({
      name: 'shift_counts_shift_fk',
      columns: [table.tenantId, table.shiftId],
      foreignColumns: [shifts.tenantId, shifts.id],
    }),
    foreignKey({
      name: 'shift_counts_item_fk',
      columns: [table.tenantId, table.itemId],
      foreignColumns: [catalogItems.tenantId, catalogItems.id],
    }),
  ],
);

export const handoverSignatures = pgTable(
  'handover_signatures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    shiftId: uuid('shift_id').notNull(),
    membershipId: uuid('membership_id').notNull(),
    role: varchar('role', { length: 16 }).notNull(),
    decision: varchar('decision', { length: 20 }).notNull(),
    comment: text('comment'),
    signedAt: timestamp('signed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('handover_signatures_shift_idx').on(table.tenantId, table.shiftId),
    check(
      'handover_signatures_role_check',
      sql`${table.role} IN ('OUTGOING', 'INCOMING')`,
    ),
    check(
      'handover_signatures_decision_check',
      sql`${table.decision} IN ('SUBMITTED', 'CO_SIGNED', 'DISPUTED')`,
    ),
    foreignKey({
      name: 'handover_signatures_shift_fk',
      columns: [table.tenantId, table.shiftId],
      foreignColumns: [shifts.tenantId, shifts.id],
    }),
  ],
);

/** Who is expected to lead a department's shift. Replacing someone cancels the row and adds one. */
export const shiftAssignments = pgTable(
  'shift_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: tenantId(),
    branchId: uuid('branch_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    membershipId: uuid('membership_id').notNull(),
    workDate: date('work_date').notNull(),
    slot: varchar('slot', { length: 10 }).notNull(),
    createdByMembershipId: uuid('created_by_membership_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    cancelledByMembershipId: uuid('cancelled_by_membership_id'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('shift_assignments_one_lead_idx')
      .on(table.tenantId, table.departmentId, table.workDate, table.slot)
      .where(sql`${table.cancelledAt} IS NULL`),
    uniqueIndex('shift_assignments_one_place_idx')
      .on(table.tenantId, table.membershipId, table.workDate, table.slot)
      .where(sql`${table.cancelledAt} IS NULL`),
    check(
      'shift_assignments_slot_check',
      sql`${table.slot} IN ('MORNING', 'EVENING')`,
    ),
    foreignKey({
      name: 'shift_assignments_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      name: 'shift_assignments_membership_fk',
      columns: [table.tenantId, table.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
  ],
);
