import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import * as schema from '../src/database/schema/index.js';

const connectionString = process.env.DATABASE_URL!;

const db = drizzle(connectionString);

async function main() {
  const tenantId = 'c5b1e053-b3a8-46c0-8b47-3018077150bc';

  await db.transaction(async (tx) => {
    await tx
      .delete(schema.auditEvents)
      .where(eq(schema.auditEvents.tenantId, tenantId));
    await tx
      .delete(schema.roleDepartments)
      .where(eq(schema.roleDepartments.tenantId, tenantId));
    await tx
      .delete(schema.rolePermissions)
      .where(eq(schema.rolePermissions.tenantId, tenantId));
    await tx
      .delete(schema.tenantRoles)
      .where(eq(schema.tenantRoles.tenantId, tenantId));
    await tx
      .delete(schema.membershipDepartments)
      .where(eq(schema.membershipDepartments.tenantId, tenantId));
    await tx
      .delete(schema.membershipBranches)
      .where(eq(schema.membershipBranches.tenantId, tenantId));
    await tx
      .delete(schema.tenantMemberships)
      .where(eq(schema.tenantMemberships.tenantId, tenantId));
    await tx
      .delete(schema.departments)
      .where(eq(schema.departments.tenantId, tenantId));
    await tx
      .delete(schema.branches)
      .where(eq(schema.branches.tenantId, tenantId));
    const deleted = await tx
      .delete(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .returning();
    console.log('Deleted tenant:', deleted);
  });

  process.exit(0);
}

main();
