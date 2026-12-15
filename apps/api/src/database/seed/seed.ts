import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { DEFAULT_ROLE_PERMISSIONS } from '../../access-control/permissions.js';
import { seedOperatingDemo } from './operating-demo.js';

const connectionString = process.env.DATABASE_URL!;

const db = drizzle(connectionString);

async function seed() {
  console.log('Starting seed...');

  // 1. Create default owner user
  const [user] = await db
    .insert(schema.user)
    .values({
      id: 'owner-user-seed-id',
      name: 'Bakery Owner',
      email: 'owner@tallybakery.local',
      emailVerified: true,
    })
    .onConflictDoNothing()
    .returning();

  let userId = user?.id;
  if (!userId) {
    const [existing] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'owner@tallybakery.local'))
      .limit(1);
    userId = existing?.id;
  }

  if (!userId) {
    console.error('Could not find or create user');
    process.exit(1);
  }

  // 2. Create tenant
  const [tenant] = await db
    .insert(schema.tenants)
    .values({
      name: 'Tally Artisan Bakery',
      status: 'ACTIVE',
      subscriptionTier: 'STANDARD',
      subscriptionStatus: 'ACTIVE',
      defaultCurrency: 'NGN',
      settings: {},
    })
    .returning();

  // 3. Create main branch
  const [branch] = await db
    .insert(schema.branches)
    .values({
      tenantId: tenant.id,
      name: 'Downtown Main',
      code: 'MAIN-01',
      timezone: 'UTC',
      status: 'ACTIVE',
    })
    .returning();

  // 4. Create tenant baseline departments
  const defaultDepartments = [
    { name: 'Reception', code: 'REC', type: 'RECEPTION' },
    { name: 'Production', code: 'PROD', type: 'PRODUCTION' },
    { name: 'Dispatch', code: 'DISP', type: 'DISPATCH' },
    { name: 'Store', code: 'STORE', type: 'STORE' },
  ] as const;

  const insertedDepartments = await Promise.all(
    defaultDepartments.map(async ({ name, code, type }) =>
      db
        .insert(schema.departments)
        .values({
          tenantId: tenant.id,
          branchId: branch.id,
          name,
          slug: name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
          code,
          type,
          status: 'ACTIVE',
        })
        .returning(),
    ),
  );

  const departmentsByName = new Map(
    insertedDepartments
      .flat()
      .map((department) => [department.name, department]),
  );

  const ownerDepartmentIds = [
    departmentsByName.get('Reception')?.id,
    departmentsByName.get('Production')?.id,
    departmentsByName.get('Dispatch')?.id,
    departmentsByName.get('Store')?.id,
  ].filter((id): id is string => Boolean(id));

  // 5. Create membership
  const [membership] = await db
    .insert(schema.tenantMemberships)
    .values({
      tenantId: tenant.id,
      authUserId: userId,
      displayName: 'Bakery Owner',
      roleKey: 'OWNER',
      status: 'ACTIVE',
    })
    .returning();

  await db.insert(schema.membershipBranches).values({
    tenantId: tenant.id,
    membershipId: membership.id,
    branchId: branch.id,
  });

  await db.insert(schema.membershipDepartments).values(
    ownerDepartmentIds.map((departmentId) => ({
      tenantId: tenant.id,
      membershipId: membership.id,
      departmentId,
    })),
  );

  // 6. Seed baseline tenant_roles and default role_permissions for the tenant
  const baselineRoles = [
    { code: 'OWNER', name: 'Super Admin (Owner)', isSystem: true },
    { code: 'MANAGER', name: 'Shift / Branch Manager', isSystem: false },
    { code: 'RECEPTIONIST', name: 'Receptionist (Cashier)', isSystem: false },
    {
      code: 'PRODUCTION_SUPERVISOR',
      name: 'Production Supervisor',
      isSystem: false,
    },
    {
      code: 'DISPATCH_OFFICER',
      name: 'Packaging & Dispatch Officer',
      isSystem: false,
    },
  ];

  await db
    .insert(schema.tenantRoles)
    .values(
      baselineRoles.map((r) => ({
        tenantId: tenant.id,
        code: r.code,
        baseRoleKey: r.code,
        name: r.name,
        isSystem: r.isSystem,
        permissionsCustomized: false,
        status: 'ACTIVE' as const,
      })),
    )
    .onConflictDoNothing();

  const defaultRolePermissions = Object.entries(
    DEFAULT_ROLE_PERMISSIONS,
  ).flatMap(([roleKey, permissions]) =>
    permissions.map((permissionKey) => ({
      tenantId: tenant.id,
      roleKey,
      permissionKey,
    })),
  );

  if (defaultRolePermissions.length > 0) {
    await db.insert(schema.rolePermissions).values(defaultRolePermissions);
  }

  // 7. Create catalog item
  await db.insert(schema.catalogItems).values({
    tenantId: tenant.id,
    itemType: 'FINISHED_GOOD',
    sku: 'CROISSANT-01',
    name: 'Butter Croissant',
    normalizedName: 'butter croissant',
    category: 'Viennoiserie',
    uom: 'EACH',
    sellingPrice: '4.5000',
    currency: 'NGN',
    status: 'ACTIVE',
  });

  // 8. Create supplier
  await db.insert(schema.suppliers).values({
    tenantId: tenant.id,
    name: 'French Butter Mills',
    normalizedName: 'french butter mills',
    contactEmail: 'orders@butter.com',
    status: 'ACTIVE',
  });

  // 9. Create customer
  await db.insert(schema.customers).values({
    tenantId: tenant.id,
    displayName: 'Grand Cafe',
    normalizedName: 'grand cafe',
    email: 'accounts@grandcafe.com',
    creditCeiling: '1000.0000',
    currency: 'NGN',
    status: 'ACTIVE',
  });

  if (process.env.SEED_OPERATING_DEMO === '1') {
    await seedOperatingDemo(db, {
      tenantId: tenant.id,
      branchId: branch.id,
      membershipId: membership.id,
    });
    console.log('Operating demo data added.');
  }

  // 10. Create subscription plans
  await db
    .insert(schema.subscriptionPlans)
    .values([
      {
        code: 'STARTER_MONTHLY',
        name: 'Starter Monthly',
        tier: 'STARTER',
        description: 'Ideal for single-location bakeries with up to 5 staff',
        priceAmount: '15000.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 1,
        maxDepartments: 3,
        maxStaff: 5,
        enabledModules: ['inventory', 'sales', 'orders', 'payments'],
        active: true,
      },
      {
        code: 'STARTER_YEARLY',
        name: 'Starter Yearly',
        tier: 'STARTER',
        description: 'Starter plan with 2 months free annual billing discount',
        priceAmount: '1650000.00',
        currency: 'NGN',
        interval: 'YEARLY',
        maxBranches: 1,
        maxDepartments: 3,
        maxStaff: 5,
        enabledModules: ['inventory', 'sales', 'orders', 'payments'],
        active: true,
      },
      {
        code: 'GROWTH_MONTHLY',
        name: 'Growth Monthly',
        tier: 'GROWTH',
        description: 'For growing commercial bakeries with up to 3 branches',
        priceAmount: '35000.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 3,
        maxDepartments: 15,
        maxStaff: 20,
        enabledModules: [
          'inventory',
          'sales',
          'orders',
          'procurement',
          'production',
          'payments',
        ],
        active: true,
      },
      {
        code: 'GROWTH_YEARLY',
        name: 'Growth Yearly',
        tier: 'GROWTH',
        description: 'Growth plan with annual discount',
        priceAmount: '385000.00',
        currency: 'NGN',
        interval: 'YEARLY',
        maxBranches: 3,
        maxDepartments: 15,
        maxStaff: 20,
        enabledModules: [
          'inventory',
          'sales',
          'orders',
          'procurement',
          'production',
          'payments',
        ],
        active: true,
      },
      {
        code: 'ENTERPRISE_MONTHLY',
        name: 'Enterprise Monthly',
        tier: 'ENTERPRISE',
        description: 'High-volume production facility with up to 10 branches',
        priceAmount: '50000.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 10,
        maxDepartments: 100,
        maxStaff: 100,
        enabledModules: [
          'inventory',
          'sales',
          'orders',
          'procurement',
          'production',
          'payments',
          'credits',
        ],
        active: true,
      },
      {
        code: 'ENTERPRISE_YEARLY',
        name: 'Enterprise Yearly',
        tier: 'ENTERPRISE',
        description: 'High-volume production facility with up to 10 branches',
        priceAmount: '550000.00',
        currency: 'NGN',
        interval: 'YEARLY',
        maxBranches: 10,
        maxDepartments: 100,
        maxStaff: 100,
        enabledModules: [
          'inventory',
          'sales',
          'orders',
          'procurement',
          'production',
          'payments',
          'credits',
        ],
        active: true,
      },
    ])
    .onConflictDoNothing();

  console.log('Seed completed successfully for tenant:', tenant.id);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
