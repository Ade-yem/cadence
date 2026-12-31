import {
  boolean,
  char,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const tenantStatusEnum = pgEnum('tenant_status', [
  'ACTIVE',
  'SUSPENDED',
  'INACTIVE',
]);

export const recordStatusEnum = pgEnum('record_status', ['ACTIVE', 'INACTIVE']);

export const membershipStatusEnum = pgEnum('membership_status', [
  'INVITED',
  'ACTIVE',
  'SUSPENDED',
  'INACTIVE',
]);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
};

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 160 }).notNull(),
    status: tenantStatusEnum('status').default('ACTIVE').notNull(),
    subscriptionTier: varchar('subscription_tier', { length: 50 }).notNull(),
    subscriptionStatus: varchar('subscription_status', {
      length: 50,
    }).notNull(),
    defaultCurrency: varchar('default_currency', { length: 3 }).notNull(),
    contactEmail: varchar('contact_email', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 50 }),
    address: text('address'),
    businessType: varchar('business_type', { length: 100 }),
    registrationNumber: varchar('registration_number', { length: 100 }),
    settings: jsonb('settings')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index('tenants_status_created_at_idx').on(table.status, table.createdAt),
  ],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const tenantLogos = pgTable('tenant_logos', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  contentType: varchar('content_type', { length: 50 }).notNull(),
  bytes: bytea('bytes').notNull(),
  sha256: char('sha256', { length: 64 }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const branches = pgTable(
  'branches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 160 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    timezone: varchar('timezone', { length: 100 }).notNull(),
    address: text('address'),
    contactEmail: varchar('contact_email', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 50 }),
    managerMembershipId: uuid('manager_membership_id'),
    status: recordStatusEnum('status').default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('branches_tenant_code_unique').on(table.tenantId, table.code),
    unique('branches_tenant_id_id_unique').on(table.tenantId, table.id),
    index('branches_tenant_status_created_at_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
    ),
  ],
);

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    type: varchar('type', { length: 100 }).default('PRODUCTION').notNull(),
    capabilities: text('capabilities')
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    requiresShift: boolean('requires_shift').default(true).notNull(),
    description: text('description'),
    status: recordStatusEnum('status').default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      name: 'departments_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    unique('departments_tenant_id_id_unique').on(table.tenantId, table.id),
    unique('departments_branch_code_unique').on(
      table.tenantId,
      table.branchId,
      table.code,
    ),
    unique('departments_branch_name_unique').on(
      table.tenantId,
      table.branchId,
      table.name,
    ),
    index('departments_tenant_branch_status_idx').on(
      table.tenantId,
      table.branchId,
      table.status,
    ),
  ],
);

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    authUserId: varchar('auth_user_id', { length: 255 }).notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    roleKey: varchar('role_key', { length: 100 }).notNull(),
    status: membershipStatusEnum('status').default('INVITED').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('tenant_memberships_tenant_user_unique').on(
      table.tenantId,
      table.authUserId,
    ),
    unique('tenant_memberships_tenant_id_id_unique').on(
      table.tenantId,
      table.id,
    ),
    index('tenant_memberships_tenant_status_idx').on(
      table.tenantId,
      table.status,
    ),
    index('tenant_memberships_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
  ],
);

export const membershipBranches = pgTable(
  'membership_branches',
  {
    tenantId: uuid('tenant_id').notNull(),
    membershipId: uuid('membership_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.membershipId, table.branchId],
    }),
    foreignKey({
      name: 'membership_branches_membership_fk',
      columns: [table.tenantId, table.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'membership_branches_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    index('membership_branches_branch_idx').on(table.tenantId, table.branchId),
  ],
);

export const membershipDepartments = pgTable(
  'membership_departments',
  {
    tenantId: uuid('tenant_id').notNull(),
    membershipId: uuid('membership_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.membershipId, table.departmentId],
    }),
    foreignKey({
      name: 'membership_departments_membership_fk',
      columns: [table.tenantId, table.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'membership_departments_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('cascade'),
    index('membership_departments_department_idx').on(
      table.tenantId,
      table.departmentId,
    ),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    roleKey: varchar('role_key', { length: 100 }).notNull(),
    permissionKey: varchar('permission_key', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.roleKey, table.permissionKey],
    }),
    index('role_permissions_tenant_role_idx').on(table.tenantId, table.roleKey),
  ],
);

export const tenantRoles = pgTable(
  'tenant_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 100 }).notNull(),
    baseRoleKey: varchar('base_role_key', { length: 50 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').default(false).notNull(),
    permissionsCustomized: boolean('permissions_customized')
      .default(false)
      .notNull(),
    status: recordStatusEnum('status').default('ACTIVE').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('tenant_roles_tenant_code_unique').on(table.tenantId, table.code),
    unique('tenant_roles_tenant_id_id_unique').on(table.tenantId, table.id),
    index('tenant_roles_tenant_status_idx').on(table.tenantId, table.status),
    index('tenant_roles_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'tenant_roles_base_role_key_check',
      sql`${table.baseRoleKey} IN ('OWNER', 'MANAGER', 'RECEPTIONIST', 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER')`,
    ),
  ],
);

export const roleDepartments = pgTable(
  'role_departments',
  {
    tenantId: uuid('tenant_id').notNull(),
    roleId: uuid('role_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.roleId, table.departmentId],
    }),
    foreignKey({
      name: 'role_departments_role_fk',
      columns: [table.tenantId, table.roleId],
      foreignColumns: [tenantRoles.tenantId, tenantRoles.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'role_departments_department_fk',
      columns: [table.tenantId, table.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('cascade'),
    index('role_departments_department_idx').on(
      table.tenantId,
      table.departmentId,
    ),
  ],
);

export const staffInvitations = pgTable(
  'staff_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    /** Optional sign-in username the owner assigns; applied to the account on acceptance. */
    username: varchar('username', { length: 30 }),
    roleKey: varchar('role_key', { length: 100 }).notNull(),
    branchIds: uuid('branch_ids')
      .array()
      .default(sql`'{}'::uuid[]`)
      .notNull(),
    departmentIds: uuid('department_ids')
      .array()
      .default(sql`'{}'::uuid[]`)
      .notNull(),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 20 }).default('PENDING').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    resendCount: integer('resend_count').default(0).notNull(),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    invitedByMembershipId: uuid('invited_by_membership_id').notNull(),
    acceptedMembershipId: uuid('accepted_membership_id'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique('staff_invitations_token_hash_unique').on(table.tokenHash),
    uniqueIndex('staff_invitations_one_pending')
      .on(table.tenantId, table.email)
      .where(sql`${table.status} = 'PENDING'`),
    // Usernames are global (one auth user table), so a pending invitation reserves
    // its username across all businesses until it is accepted or revoked.
    uniqueIndex('staff_invitations_pending_username_unique')
      .on(sql`lower(${table.username})`)
      .where(
        sql`${table.status} = 'PENDING' AND ${table.username} IS NOT NULL`,
      ),
    check(
      'staff_invitations_username_check',
      sql`${table.username} IS NULL OR ${table.username} ~ '^[a-z0-9_.]{3,30}$'`,
    ),
    index('staff_invitations_tenant_status_created_at_id_idx').on(
      table.tenantId,
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'staff_invitations_status_check',
      sql`${table.status} IN ('PENDING', 'ACCEPTED', 'REVOKED')`,
    ),
    foreignKey({
      name: 'staff_invitations_role_fk',
      columns: [table.tenantId, table.roleKey],
      foreignColumns: [tenantRoles.tenantId, tenantRoles.code],
    }),
    foreignKey({
      name: 'staff_invitations_invited_by_fk',
      columns: [table.tenantId, table.invitedByMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
    foreignKey({
      name: 'staff_invitations_accepted_by_fk',
      columns: [table.tenantId, table.acceptedMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type Branch = typeof branches.$inferSelect;
export type NewBranch = typeof branches.$inferInsert;
export type Department = typeof departments.$inferSelect;
export type NewDepartment = typeof departments.$inferInsert;
export type TenantMembership = typeof tenantMemberships.$inferSelect;
export type NewTenantMembership = typeof tenantMemberships.$inferInsert;
export type TenantRole = typeof tenantRoles.$inferSelect;
export type NewTenantRole = typeof tenantRoles.$inferInsert;
export type RoleDepartment = typeof roleDepartments.$inferSelect;
export type NewRoleDepartment = typeof roleDepartments.$inferInsert;
export type StaffInvitation = typeof staffInvitations.$inferSelect;
export type NewStaffInvitation = typeof staffInvitations.$inferInsert;
export type TenantLogo = typeof tenantLogos.$inferSelect;
export type NewTenantLogo = typeof tenantLogos.$inferInsert;
