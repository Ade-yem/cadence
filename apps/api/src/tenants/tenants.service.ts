import { DEFAULT_CURRENCY } from '../common/currency.js';
import {
  Injectable,
  Inject,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq, sql } from 'drizzle-orm';
import { extractRows, type Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantTemplateSeederService } from './tenant-template-seeder.service.js';

@Injectable()
export class TenantsService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly auditService: AuditService,
    private readonly seederService: TenantTemplateSeederService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  /**
   * Checks whether a business name is available (case-insensitive, trimmed).
   *
   * @param name - Candidate business name to check.
   * @returns `true` if no existing tenant uses that name, `false` otherwise.
   */
  async isBusinessNameAvailable(name: string): Promise<boolean> {
    const normalizedName = name.trim().toLowerCase();
    if (!normalizedName) {
      return false;
    }

    if (this.tenantDb) {
      const res = await this.db.execute(
        sql`SELECT public.is_business_name_available(${normalizedName}) AS available`,
      );
      const row = extractRows<{ available: boolean }>(res)[0];
      return Boolean(row?.available);
    }

    const [existing] = await this.db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(sql`lower(trim(${schema.tenants.name})) = ${normalizedName}`)
      .limit(1);

    return !existing;
  }

  /**
   * Onboards a new bakery tenant organization within an atomic database transaction.
   *
   * Creates the tenant entity with STANDARD subscription status, provisions the initial primary branch,
   * invokes TenantTemplateSeederService to establish baseline factory departments (Reception, Production,
   * Dispatch, Store) and system roles, sets up the initial OWNER membership, and records an audit log.
   *
   * @param input - The onboarding payload including business title, initial branch name, and owner details.
   * @returns Object containing the created tenant, branch, departments, and owner membership.
   */
  async onboardTenant(input: {
    tenantName: string;
    branchName?: string;
    departmentName?: string;
    actorAuthUserId: string;
    userEmail: string;
    userName: string;
  }) {
    if (this.tenantDb) {
      let createdRes: unknown;
      try {
        createdRes = await this.db.execute(
          sql`SELECT public.onboard_create_tenant(${input.tenantName.trim()}, '{}'::jsonb) AS id`,
        );
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
          throw new ConflictException({
            code: 'BUSINESS_NAME_TAKEN',
            message: 'A business with this name already exists.',
          });
        }
        throw err;
      }
      const newTenantId = String(
        extractRows<{ id: string }>(createdRes)[0]!.id,
      );

      return this.tenantDb.withTenantTransaction(newTenantId, async (tx) => {
        const txDb = tx as unknown as Database;
        const [tenant] = await txDb
          .select()
          .from(schema.tenants)
          .where(eq(schema.tenants.id, newTenantId))
          .limit(1);

        const [branch] = await txDb
          .insert(schema.branches)
          .values({
            tenantId: newTenantId,
            name: input.branchName || 'Main Branch',
            code: 'MAIN',
            timezone: 'UTC',
            status: 'ACTIVE',
          })
          .returning();

        const seeded = await this.seederService.seedBaseline(
          newTenantId,
          branch!.id,
          input.actorAuthUserId,
          input.userName || input.userEmail,
        );

        await this.auditService.log({
          tenantId: newTenantId,
          actorAuthUserId: input.actorAuthUserId,
          actorMembershipId: seeded.membership.id,
          action: 'tenant:onboard',
          subjectType: 'tenant',
          subjectId: newTenantId,
          requestId: 'internal',
          summary: { tenantName: tenant!.name },
        });

        return {
          tenant: tenant!,
          branch: branch!,
          departments: seeded.departments,
          membership: seeded.membership,
        };
      });
    }

    return this.db.transaction(async (tx) => {
      const normalizedName = input.tenantName.trim().toLowerCase();
      const [existingTenant] = await tx
        .select({ id: schema.tenants.id })
        .from(schema.tenants)
        .where(sql`lower(trim(${schema.tenants.name})) = ${normalizedName}`)
        .limit(1);

      if (existingTenant) {
        throw new ConflictException({
          code: 'BUSINESS_NAME_TAKEN',
          message: 'A business with this name already exists.',
        });
      }

      // 1. Create tenant
      const [tenant] = await tx
        .insert(schema.tenants)
        .values({
          name: input.tenantName.trim(),
          status: 'ACTIVE',
          subscriptionTier: 'STANDARD',
          subscriptionStatus: 'ACTIVE',
          defaultCurrency: DEFAULT_CURRENCY,
          settings: {},
        })
        .returning();

      // 2. Create primary branch
      const [branch] = await tx
        .insert(schema.branches)
        .values({
          tenantId: tenant!.id,
          name: input.branchName || 'Main Branch',
          code: 'MAIN',
          timezone: 'UTC',
          status: 'ACTIVE',
        })
        .returning();

      // 3. Seed baseline departments, roles, permissions, and owner membership via template seeder
      const seeded = await this.seederService.seedBaseline(
        tenant!.id,
        branch!.id,
        input.actorAuthUserId,
        input.userName || input.userEmail,
        tx as unknown as Database,
      );

      await this.auditService.log({
        tenantId: tenant!.id,
        actorAuthUserId: input.actorAuthUserId,
        actorMembershipId: seeded.membership.id,
        action: 'tenant:onboard',
        subjectType: 'tenant',
        subjectId: tenant!.id,
        requestId: 'internal',
        summary: { tenantName: tenant!.name },
      });

      return {
        tenant: tenant!,
        branch: branch!,
        departments: seeded.departments,
        membership: seeded.membership,
      };
    });
  }
}
