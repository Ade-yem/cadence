import "dotenv/config"
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../schema/index.js';

const connectionString = process.env.DATABASE_URL!;

const db = drizzle(connectionString);

async function seed() {
  console.log('Starting seed...');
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

  console.log('Subscription Seed completed successfully');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Subscription Seed failed:', err);
  process.exit(1);
});
