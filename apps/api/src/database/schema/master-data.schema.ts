import {
  check,
  pgTable,
  uuid,
  varchar,
  text,
  numeric,
  integer,
  timestamp,
  unique,
  index,
  jsonb,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tenants } from './tenancy.schema.js';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
};

export const catalogItems = pgTable(
  'catalog_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    itemType: varchar('item_type', { length: 50 }).notNull(),
    sku: varchar('sku', { length: 100 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    normalizedName: varchar('normalized_name', { length: 255 }).notNull(),
    category: varchar('category', { length: 100 }),
    uom: varchar('uom', { length: 50 }).notNull(),
    sellingPrice: numeric('selling_price', { precision: 19, scale: 4 }),
    currency: varchar('currency', { length: 3 }).default('NGN'),
    /** Warn when stock falls to this. */
    reorderLevel: numeric('reorder_level', { precision: 19, scale: 4 }),
    status: varchar('status', { length: 50 }).default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('catalog_items_tenant_id_id_unique').on(table.tenantId, table.id),
    unique('catalog_items_tenant_sku_unique').on(table.tenantId, table.sku),
    index('catalog_items_tenant_idx').on(table.tenantId),
    index('catalog_items_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'catalog_items_status_check',
      sql`${table.status} IN ('ACTIVE', 'INACTIVE')`,
    ),
    check('catalog_items_reorder_level_check', sql`${table.reorderLevel} >= 0`),
  ],
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    normalizedName: varchar('normalized_name', { length: 255 }).notNull(),
    externalReference: varchar('external_reference', { length: 100 }),
    contactName: varchar('contact_name', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 50 }),
    contactEmail: varchar('contact_email', { length: 255 }),
    status: varchar('status', { length: 50 }).default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('suppliers_tenant_id_id_unique').on(table.tenantId, table.id),
    index('suppliers_tenant_idx').on(table.tenantId),
    index('suppliers_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'suppliers_status_check',
      sql`${table.status} IN ('ACTIVE', 'INACTIVE')`,
    ),
  ],
);

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    displayName: varchar('display_name', { length: 255 }).notNull(),
    normalizedName: varchar('normalized_name', { length: 255 }).notNull(),
    externalReference: varchar('external_reference', { length: 100 }),
    phone: varchar('phone', { length: 50 }),
    email: varchar('email', { length: 255 }),
    creditCeiling: numeric('credit_ceiling', { precision: 19, scale: 4 })
      .default('0.0000')
      .notNull(),
    currency: varchar('currency', { length: 3 }).default('NGN').notNull(),
    status: varchar('status', { length: 50 }).default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('customers_tenant_id_id_unique').on(table.tenantId, table.id),
    index('customers_tenant_idx').on(table.tenantId),
    index('customers_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'customers_status_check',
      sql`${table.status} IN ('ACTIVE', 'INACTIVE')`,
    ),
  ],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actorAuthUserId: text('actor_auth_user_id').notNull(),
    actorMembershipId: uuid('actor_membership_id').notNull(),
    action: varchar('action', { length: 100 }).notNull(),
    subjectType: varchar('subject_type', { length: 100 }).notNull(),
    subjectId: varchar('subject_id', { length: 100 }).notNull(),
    requestId: varchar('request_id', { length: 100 }).notNull(),
    summary: jsonb('summary').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('audit_events_tenant_idx').on(table.tenantId),
    index('audit_events_tenant_created_at_id_desc_idx').on(
      table.tenantId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const idempotencyRecords = pgTable(
  'idempotency_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actorAuthUserId: varchar('actor_auth_user_id', { length: 255 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 255 }).notNull(),
    operation: varchar('operation', { length: 100 }).notNull(),
    requestFingerprint: varchar('request_fingerprint', {
      length: 255,
    }).notNull(),
    status: varchar('status', { length: 50 }).default('STARTED').notNull(),
    responseBody: jsonb('response_body'),
    responseStatus: varchar('response_status', { length: 10 }),
    generation: integer('generation').default(1).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('idempotency_tenant_actor_key_unique').on(
      table.tenantId,
      table.actorAuthUserId,
      table.idempotencyKey,
    ),
    index('idempotency_tenant_idx').on(table.tenantId),
  ],
);
