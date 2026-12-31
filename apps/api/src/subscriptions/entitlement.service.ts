import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  ERROR_CODES,
  type EntitlementsDto,
  type ModuleKey,
  type SubscriptionStatus,
  type SubscriptionTier,
} from '@repo/shared';
import { and, count, eq, gt, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { FALLBACK_ENTITLEMENTS } from './entitlements.js';
import { deriveEffectiveSubscriptionAccess } from './subscription-billing.js';

export type CapacityKind = 'branches' | 'departments' | 'staff';

export interface UsageSummary {
  branches: number;
  departments: number;
  staff: number;
}

const ENTITLEMENT_KEY: Record<
  CapacityKind,
  'maxBranches' | 'maxDepartments' | 'maxStaff'
> = {
  branches: 'maxBranches',
  departments: 'maxDepartments',
  staff: 'maxStaff',
};

/**
 * Resolves tenant subscription entitlements and enforces plan capacity limits
 * under a per-tenant row lock.
 */
@Injectable()
export class EntitlementService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
  ) {}

  /**
   * Resolves the effective plan entitlements for a tenant. Falls back to
   * `FALLBACK_ENTITLEMENTS[tenant.subscriptionTier]` when no subscription row exists.
   *
   * @param tenantId - Tenant UUID.
   * @param dbClient - Optional Drizzle database or transaction client.
   * @returns Resolved `EntitlementsDto`.
   */
  async resolve(
    tenantId: string,
    dbClient?: Database,
  ): Promise<EntitlementsDto> {
    const client = dbClient ?? this.db;
    const [row] = await client
      .select({
        tenantTier: schema.tenants.subscriptionTier,
        subStatus: schema.tenantSubscriptions.status,
        currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
        gracePeriodEnd: schema.tenantSubscriptions.gracePeriodEnd,
        cancelAtPeriodEnd: schema.tenantSubscriptions.cancelAtPeriodEnd,
        planCode: schema.subscriptionPlans.code,
        planTier: schema.subscriptionPlans.tier,
        maxBranches: schema.subscriptionPlans.maxBranches,
        maxDepartments: schema.subscriptionPlans.maxDepartments,
        maxStaff: schema.subscriptionPlans.maxStaff,
        enabledModules: schema.subscriptionPlans.enabledModules,
      })
      .from(schema.tenants)
      .leftJoin(
        schema.tenantSubscriptions,
        eq(schema.tenantSubscriptions.tenantId, schema.tenants.id),
      )
      .leftJoin(
        schema.subscriptionPlans,
        eq(schema.subscriptionPlans.id, schema.tenantSubscriptions.planId),
      )
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);

    if (!row) {
      return FALLBACK_ENTITLEMENTS.STARTER;
    }

    if (!row.planCode || !row.subStatus) {
      const tier = (row.tenantTier as SubscriptionTier) || 'STARTER';
      return FALLBACK_ENTITLEMENTS[tier] ?? FALLBACK_ENTITLEMENTS.STARTER;
    }

    const effectiveAccess = row.currentPeriodEnd
      ? deriveEffectiveSubscriptionAccess({
          status: row.subStatus as SubscriptionStatus,
          currentPeriodEnd: row.currentPeriodEnd,
          gracePeriodEnd: row.gracePeriodEnd ?? null,
          cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd),
          now: new Date(),
        })
      : { effectiveStatus: row.subStatus as SubscriptionStatus };

    const maxBranches = row.maxBranches ?? 1;
    return {
      planCode: row.planCode,
      tier: (row.planTier as SubscriptionTier) ?? 'STARTER',
      subscriptionStatus: effectiveAccess.effectiveStatus,
      enabledModules: (row.enabledModules ?? []) as ModuleKey[],
      maxBranches,
      maxDepartments: row.maxDepartments ?? 3,
      maxStaff: row.maxStaff ?? 5,
      isMultiBranchSupported: maxBranches > 1,
    };
  }

  /**
   * Counts active branches, active departments, and occupied staff seats
   * (ACTIVE + INVITED memberships + unexpired PENDING invitations).
   *
   * @param tenantId - Tenant UUID.
   * @param dbClient - Optional Drizzle database or transaction client.
   * @returns Current usage counts.
   */
  async getUsage(tenantId: string, dbClient?: Database): Promise<UsageSummary> {
    const client = dbClient ?? this.db;
    const [branchCountRow] = await client
      .select({ value: count() })
      .from(schema.branches)
      .where(
        and(
          eq(schema.branches.tenantId, tenantId),
          eq(schema.branches.status, 'ACTIVE'),
        ),
      );
    const [deptCountRow] = await client
      .select({ value: count() })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, tenantId),
          eq(schema.departments.status, 'ACTIVE'),
        ),
      );
    const [memberCountRow] = await client
      .select({ value: count() })
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.tenantId, tenantId),
          inArray(schema.tenantMemberships.status, ['ACTIVE', 'INVITED']),
        ),
      );
    const [inviteCountRow] = await client
      .select({ value: count() })
      .from(schema.staffInvitations)
      .where(
        and(
          eq(schema.staffInvitations.tenantId, tenantId),
          eq(schema.staffInvitations.status, 'PENDING'),
          gt(schema.staffInvitations.expiresAt, sql`now()`),
        ),
      );

    return {
      branches: Number(branchCountRow?.value ?? 0),
      departments: Number(deptCountRow?.value ?? 0),
      staff:
        Number(memberCountRow?.value ?? 0) + Number(inviteCountRow?.value ?? 0),
    };
  }

  /**
   * Locks the tenant row `FOR NO KEY UPDATE`, resolves entitlements, counts current usage,
   * and throws `403 PLAN_LIMIT_REACHED` if adding `extra` items would exceed the limit.
   *
   * @param tenantId - Tenant UUID.
   * @param kind - Resource kind (`'branches'`, `'departments'`, or `'staff'`).
   * @param tx - Active tenant transaction client.
   * @param extra - Number of new slots required (default 1).
   * @throws {ForbiddenException} With `PLAN_LIMIT_REACHED` if capacity would be exceeded.
   */
  async assertCapacity(
    tenantId: string,
    kind: CapacityKind,
    tx: Database,
    extra = 1,
  ): Promise<void> {
    // Capacity writers must serialize, while concurrent inserts can still reference the tenant.
    await tx.execute(
      sql`SELECT id FROM public.tenants WHERE id = ${tenantId} FOR NO KEY UPDATE`,
    );
    const [entitlements, usage] = await Promise.all([
      this.resolve(tenantId, tx),
      this.getUsage(tenantId, tx),
    ]);

    const entitlement = ENTITLEMENT_KEY[kind];
    const limit = entitlements[entitlement];
    const current = usage[kind];

    if (current + extra > limit) {
      throw new ForbiddenException({
        code: ERROR_CODES.PLAN_LIMIT_REACHED,
        message: `Your plan allows up to ${limit} ${kind}. Upgrade to add more.`,
        requestId: randomUUID(),
        details: {
          entitlement,
          current,
          limit,
        },
      });
    }
  }
}
