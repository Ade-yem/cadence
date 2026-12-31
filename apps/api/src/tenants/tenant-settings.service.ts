import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  ERROR_CODES,
  type TenantOperationsCreditSettings,
  type TenantOperationsNotifications,
  type TenantOperationsThresholds,
  type TenantSettingsDto,
  type TenantShiftTimes,
} from '@repo/shared';
import { and, count, eq, gt, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import { extractRows, type Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import type { UpdateTenantSettingsDto } from './dto/tenant-profile.dto.js';

export const DEFAULT_OPERATIONS_SETTINGS: Omit<TenantSettingsDto, 'meta'> = {
  settingsVersion: 0,
  thresholds: {
    stockVariancePercent: '2.00',
    stockVarianceAbsoluteQty: '0',
    cashVarianceAmount: '0.0000',
    transferDisputeQty: '0',
    expenseApprovalAmount: '0.0000',
    lowStockAlertsEnabled: true,
  },
  credit: {
    defaultCustomerCreditCeiling: '0.0000',
    maxCustomerCreditCeiling: '0.0000',
    blockSalesOverCeiling: true,
  },
  notifications: {
    alertChannels: ['IN_APP'],
  },
  shiftTimes: {
    morning: { from: '06:00', to: '14:00' },
    evening: { from: '14:00', to: '22:00' },
  },
};

function stripUndefined<T extends object>(obj?: Partial<T>): Partial<T> {
  if (!obj) return {};
  const result: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      (result as Record<string, unknown>)[k] = v;
    }
  }
  return result;
}

function parseScaled4(value: string): bigint {
  const [whole = '0', frac = ''] = value.split('.');
  return BigInt(whole) * 10000n + BigInt(frac.padEnd(4, '0').slice(0, 4));
}

export function extractOperationsSettings(
  rawSettings: unknown,
): Omit<TenantSettingsDto, 'meta'> {
  const root =
    typeof rawSettings === 'object' && rawSettings !== null
      ? (rawSettings as Record<string, unknown>)
      : {};
  const ops =
    typeof root.operations === 'object' && root.operations !== null
      ? (root.operations as Record<string, unknown>)
      : {};
  const thresholds =
    typeof ops.thresholds === 'object' && ops.thresholds !== null
      ? (ops.thresholds as Partial<TenantOperationsThresholds>)
      : {};
  const credit =
    typeof ops.credit === 'object' && ops.credit !== null
      ? (ops.credit as Partial<TenantOperationsCreditSettings>)
      : {};
  const notifications =
    typeof ops.notifications === 'object' && ops.notifications !== null
      ? (ops.notifications as Partial<TenantOperationsNotifications>)
      : {};
  const shiftTimes =
    typeof ops.shiftTimes === 'object' && ops.shiftTimes !== null
      ? (ops.shiftTimes as Partial<TenantShiftTimes>)
      : {};

  return {
    settingsVersion:
      typeof ops.settingsVersion === 'number' ? ops.settingsVersion : 0,
    thresholds: {
      ...DEFAULT_OPERATIONS_SETTINGS.thresholds,
      ...thresholds,
    },
    credit: {
      ...DEFAULT_OPERATIONS_SETTINGS.credit,
      ...credit,
      // ADM-12.5: Sales over the credit limit are always stopped.
      blockSalesOverCeiling: true,
    },
    notifications: {
      ...DEFAULT_OPERATIONS_SETTINGS.notifications,
      ...notifications,
    },
    shiftTimes: {
      morning: shiftTimes.morning ?? DEFAULT_OPERATIONS_SETTINGS.shiftTimes!.morning,
      evening: shiftTimes.evening ?? DEFAULT_OPERATIONS_SETTINGS.shiftTimes!.evening,
    },
  };
}

/**
 * Service managing versioned operational thresholds, credit ceilings, and notification settings.
 */
@Injectable()
export class TenantSettingsService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly auditService: AuditService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  private withTenant<T>(
    tenantId: string,
    fn: (client: Database) => Promise<T>,
  ): Promise<T> {
    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, (tx) =>
        fn(tx as unknown as Database),
      );
    }
    return fn(this.db);
  }

  /**
   * Returns the operational settings for the active tenant without mutating the database.
   *
   * @param tenantId - Tenant UUID.
   * @returns `TenantSettingsDto` with defaults applied for unset fields.
   */
  async getCurrent(tenantId: string): Promise<TenantSettingsDto> {
    return this.withTenant(tenantId, async (client) => {
      const [tenant] = await client
        .select({ settings: schema.tenants.settings })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId))
        .limit(1);

      if (!tenant) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Tenant not found.',
          requestId: randomUUID(),
        });
      }

      return extractOperationsSettings(tenant.settings);
    });
  }

  /**
   * Atomically updates operational settings with optimistic concurrency (`expectedVersion`)
   * and records allowlisted field changes in the audit log.
   *
   * @param actor - Authenticated actor context.
   * @param dto - Settings update payload with `expectedVersion`.
   * @returns Updated `TenantSettingsDto` including `meta.customersAboveCeiling`.
   * @throws {ConflictException} With `STALE_SETTINGS` when `expectedVersion` does not match.
   * @throws {BadRequestException} With `VALIDATION_FAILED` when default credit exceeds max credit.
   */
  async updateCurrent(
    actor: ActorContext,
    dto: UpdateTenantSettingsDto,
  ): Promise<TenantSettingsDto> {
    return this.withTenant(actor.tenantId, async (client) => {
      const [tenant] = await client
        .select({ settings: schema.tenants.settings })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, actor.tenantId))
        .limit(1);

      if (!tenant) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Tenant not found.',
          requestId: actor.requestId,
        });
      }

      const current = extractOperationsSettings(tenant.settings);
      if (current.settingsVersion !== dto.expectedVersion) {
        throw new ConflictException({
          code: ERROR_CODES.STALE_SETTINGS,
          message:
            'Settings have been updated by another user. Refresh and try again.',
          requestId: actor.requestId,
        });
      }

      // ADM-12.5: Sales over the credit limit are always stopped.
      if (dto.credit?.blockSalesOverCeiling === false) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'Sales over the credit limit are always stopped.',
          requestId: actor.requestId,
        });
      }

      const nextThresholds: TenantOperationsThresholds = {
        ...current.thresholds,
        ...stripUndefined(dto.thresholds),
      };
      const nextCredit: TenantOperationsCreditSettings = {
        ...current.credit,
        ...stripUndefined(dto.credit),
        blockSalesOverCeiling: true,
      };
      const nextNotifications: TenantOperationsNotifications = {
        ...current.notifications,
        ...stripUndefined(dto.notifications),
      };
      const nextShiftTimes: TenantShiftTimes = {
        morning: dto.shiftTimes?.morning ?? current.shiftTimes!.morning,
        evening: dto.shiftTimes?.evening ?? current.shiftTimes!.evening,
      };

      if (
        parseScaled4(nextCredit.defaultCustomerCreditCeiling) >
        parseScaled4(nextCredit.maxCustomerCreditCeiling)
      ) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message:
            'defaultCustomerCreditCeiling cannot exceed maxCustomerCreditCeiling.',
          requestId: actor.requestId,
        });
      }

      const nextOperations: Omit<TenantSettingsDto, 'meta'> = {
        settingsVersion: dto.expectedVersion + 1,
        thresholds: nextThresholds,
        credit: nextCredit,
        notifications: nextNotifications,
        shiftTimes: nextShiftTimes,
      };

      const updateRes = await client.execute(sql`
        UPDATE public.tenants
        SET
          settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{operations}', ${JSON.stringify(nextOperations)}::jsonb, true),
          updated_at = now()
        WHERE id = ${actor.tenantId}
          AND COALESCE((settings->'operations'->>'settingsVersion')::int, 0) = ${dto.expectedVersion}
        RETURNING id
      `);
      const updatedRows = extractRows<{ id: string }>(updateRes);
      if (updatedRows.length === 0) {
        throw new ConflictException({
          code: ERROR_CODES.STALE_SETTINGS,
          message:
            'Settings have been updated by another user. Refresh and try again.',
          requestId: actor.requestId,
        });
      }

      const changes: Array<{ field: string; from: unknown; to: unknown }> = [];
      for (const key of Object.keys(nextThresholds) as Array<
        keyof TenantOperationsThresholds
      >) {
        if (nextThresholds[key] !== current.thresholds[key]) {
          changes.push({
            field: `thresholds.${key}`,
            from: current.thresholds[key],
            to: nextThresholds[key],
          });
        }
      }
      for (const key of Object.keys(nextCredit) as Array<
        keyof TenantOperationsCreditSettings
      >) {
        if (nextCredit[key] !== current.credit[key]) {
          changes.push({
            field: `credit.${key}`,
            from: current.credit[key],
            to: nextCredit[key],
          });
        }
      }

      await this.auditService.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'tenant:settings:update',
        subjectType: 'tenant',
        subjectId: actor.tenantId,
        requestId: actor.requestId,
        summary: { changes },
      });

      const [aboveRow] = await client
        .select({ value: count() })
        .from(schema.customers)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            eq(schema.customers.status, 'ACTIVE'),
            gt(
              schema.customers.creditCeiling,
              nextCredit.maxCustomerCreditCeiling,
            ),
          ),
        );

      return {
        ...nextOperations,
        meta: {
          customersAboveCeiling: Number(aboveRow?.value ?? 0),
        },
      };
    });
  }
}
