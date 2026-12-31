import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/database/schema/index.js';

const connectionString = process.env.DATABASE_URL!;
// @ts-ignore
const db = drizzle(connectionString, { schema });

interface SeedStaffSpec {
  name: string;
  email: string;
  roleKey: string;
  departmentCode?: 'MANAGER' | 'REC' | 'PROD' | 'DISP';
}

const DEFAULT_PASSWORD = 'CadenceStaff123!';

const STAFF_TO_SEED: SeedStaffSpec[] = [
  {
    name: 'OwnerE2E',
    email: 'owner@adehlabs.test',
    roleKey: 'OWNER',
  },
  {
    name: 'Adeyinka',
    email: 'adeyinka@adehlabs.test',
    roleKey: 'MANAGER',
    departmentCode: 'MANAGER',
  },
  {
    name: 'Adeola',
    email: 'adeola@adehlabs.test',
    roleKey: 'RECEPTIONIST',
    departmentCode: 'REC',
  },
  {
    // The second receptionist: the incoming lead who co-signs Adeola's shift handover.
    name: 'Tunde',
    email: 'tunde@adehlabs.test',
    roleKey: 'RECEPTIONIST',
    departmentCode: 'REC',
  },
  {
    name: 'Adedayo',
    email: 'adedayo@adehlabs.test',
    roleKey: 'PRODUCTION_SUPERVISOR',
    departmentCode: 'PROD',
  },
  {
    // The second production lead, who counts and accepts Adedayo's handover.
    name: 'Bola',
    email: 'bola@adehlabs.test',
    roleKey: 'PRODUCTION_SUPERVISOR',
    departmentCode: 'PROD',
  },
  {
    name: 'Kamal',
    email: 'kamal@adehlabs.test',
    roleKey: 'DISPATCH_OFFICER',
    departmentCode: 'DISP',
  },
  {
    // The second dispatch lead, who counts and accepts Kamal's handover.
    name: 'Ngozi',
    email: 'ngozi@adehlabs.test',
    roleKey: 'DISPATCH_OFFICER',
    departmentCode: 'DISP',
  },
];

/**
 * Seeds the department staff accounts (adeyinka, adeola, tunde, adedayo, bola, kamal, ngozi)
 * into the target tenant, branch, and departments idempotently.
 */
async function main() {
  const targetTenantName = process.env.TENANT_NAME || 'Adeh Labs';
  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.name, targetTenantName))
    .limit(1);

  if (!tenant) {
    throw new Error(`Tenant "${targetTenantName}" not found.`);
  }

  const [branch] = await db
    .select()
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenant.id))
    .limit(1);

  if (!branch) {
    throw new Error(`No branch found for tenant "${tenant.name}".`);
  }

  const departments = await db
    .select()
    .from(schema.departments)
    .where(
      and(
        eq(schema.departments.tenantId, tenant.id),
        eq(schema.departments.branchId, branch.id),
      ),
    );

  const deptByCode = new Map(departments.map((d) => [d.code, d]));
  const hashedPassword = await hashPassword(DEFAULT_PASSWORD);

  for (const staff of STAFF_TO_SEED) {
    const dept = staff.departmentCode
      ? (deptByCode.get(staff.departmentCode) ??
        // Older tenants created before the split MANAGER department use STORE for the manager workspace.
        (staff.departmentCode === 'MANAGER'
          ? deptByCode.get('STORE')
          : undefined))
      : undefined;
    if (staff.departmentCode && !dept) {
      throw new Error(
        `Department "${staff.departmentCode}" not found in branch "${branch.name}".`,
      );
    }

    let [existingUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, staff.email))
      .limit(1);

    if (!existingUser) {
      const userId = randomUUID();
      [existingUser] = await db
        .insert(schema.user)
        .values({
          id: userId,
          name: staff.name,
          email: staff.email,
          username: staff.name.toLowerCase(),
          emailVerified: true,
        })
        .returning();
    } else if (existingUser.username !== staff.name.toLowerCase()) {
      [existingUser] = await db
        .update(schema.user)
        .set({ username: staff.name.toLowerCase() })
        .where(eq(schema.user.id, existingUser.id))
        .returning();
    }

    const [existingAccount] = await db
      .select()
      .from(schema.account)
      .where(
        and(
          eq(schema.account.userId, existingUser!.id),
          eq(schema.account.providerId, 'credential'),
        ),
      )
      .limit(1);

    if (!existingAccount) {
      await db.insert(schema.account).values({
        id: randomUUID(),
        accountId: existingUser!.id,
        providerId: 'credential',
        userId: existingUser!.id,
        password: hashedPassword,
      });
    }

    let [membership] = await db
      .select()
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.tenantId, tenant.id),
          eq(schema.tenantMemberships.authUserId, existingUser!.id),
        ),
      )
      .limit(1);

    if (!membership) {
      [membership] = await db
        .insert(schema.tenantMemberships)
        .values({
          tenantId: tenant.id,
          authUserId: existingUser!.id,
          displayName: staff.name,
          roleKey: staff.roleKey,
          status: 'ACTIVE',
        })
        .returning();
    }

    await db
      .insert(schema.membershipBranches)
      .values({
        tenantId: tenant.id,
        membershipId: membership!.id,
        branchId: branch.id,
      })
      .onConflictDoNothing();

    if (dept) {
      await db
        .insert(schema.membershipDepartments)
        .values({
          tenantId: tenant.id,
          membershipId: membership!.id,
          departmentId: dept.id,
        })
        .onConflictDoNothing();
    }

    console.log(
      `Seeded ${staff.name} (${staff.email}) -> role=${staff.roleKey}${dept ? `, department=${dept.name} (${dept.id})` : ''}`,
    );
  }

  console.log(
    `\nAll staff seeded for "${tenant.name}". Default password: ${DEFAULT_PASSWORD}`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
