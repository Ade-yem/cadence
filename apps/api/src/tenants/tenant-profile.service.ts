import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ERROR_CODES, type TenantProfileDto } from '@repo/shared';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import { extractRows, type Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { resolveTenantLogoUrl } from './tenant-branding.js';
import type { UpdateTenantProfileDto } from './dto/tenant-profile.dto.js';

function toTenantProfileDto(
  row: typeof schema.tenants.$inferSelect,
): TenantProfileDto {
  return {
    id: row.id,
    name: row.name,
    logoUrl: resolveTenantLogoUrl(row.settings),
    contactEmail: row.contactEmail ?? null,
    contactPhone: row.contactPhone ?? null,
    address: row.address ?? null,
    businessType: row.businessType ?? null,
    registrationNumber: row.registrationNumber ?? null,
    defaultCurrency: row.defaultCurrency,
    status: row.status,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt),
  } as unknown as TenantProfileDto;
}

/**
 * Service managing the active tenant's profile metadata and branding logo URL.
 */
@Injectable()
export class TenantProfileService {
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
   * Returns the profile for the active tenant.
   *
   * @param tenantId - Tenant UUID.
   * @returns `TenantProfileDto` for the caller's active tenant.
   */
  async getCurrent(tenantId: string): Promise<TenantProfileDto> {
    return this.withTenant(tenantId, async (client) => {
      const [tenant] = await client
        .select()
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

      return toTenantProfileDto(tenant);
    });
  }

  /**
   * Updates editable profile fields and `settings.branding.logoUrl` for the active tenant.
   *
   * @param actor - Authenticated actor context.
   * @param dto - Validated profile update fields.
   * @returns Updated `TenantProfileDto`.
   * @throws {ConflictException} With `CONFLICT` if the new business name is already taken.
   */
  async updateCurrent(
    actor: ActorContext,
    dto: UpdateTenantProfileDto,
  ): Promise<TenantProfileDto> {
    return this.withTenant(actor.tenantId, async (client) => {
      const [current] = await client
        .select()
        .from(schema.tenants)
        .where(eq(schema.tenants.id, actor.tenantId))
        .limit(1);

      if (!current) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Tenant not found.',
          requestId: actor.requestId,
        });
      }

      const changedFields: string[] = [];
      const updates: Partial<typeof schema.tenants.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (dto.name !== undefined) {
        const trimmedName = dto.name.trim();
        if (
          trimmedName.toLowerCase() !== current.name.trim().toLowerCase()
        ) {
          const availRes = await client.execute(
            sql`SELECT public.is_business_name_available(${trimmedName}) AS available`,
          );
          const availRows = extractRows<{ available: boolean }>(availRes);
          if (availRows[0]?.available === false) {
            throw new ConflictException({
              code: ERROR_CODES.CONFLICT,
              message: 'A business with this name already exists.',
              requestId: actor.requestId,
            });
          }
        }
        if (trimmedName !== current.name) {
          updates.name = trimmedName;
          changedFields.push('name');
        }
      }

      const scalarFields = [
        'contactEmail',
        'contactPhone',
        'address',
        'businessType',
        'registrationNumber',
      ] as const;

      for (const field of scalarFields) {
        if (dto[field] !== undefined && dto[field] !== current[field]) {
          updates[field] = dto[field];
          changedFields.push(field);
        }
      }

      if (dto.logoUrl !== undefined) {
        const prevLogo = resolveTenantLogoUrl(current.settings);
        if (dto.logoUrl !== prevLogo) {
          const existingSettings =
            typeof current.settings === 'object' && current.settings !== null
              ? current.settings
              : {};
          const existingBranding =
            typeof (existingSettings as Record<string, unknown>).branding ===
              'object' &&
            (existingSettings as Record<string, unknown>).branding !== null
              ? ((existingSettings as Record<string, unknown>)
                  .branding as Record<string, unknown>)
              : {};
          updates.settings = {
            ...existingSettings,
            branding: {
              ...existingBranding,
              logoUrl: dto.logoUrl,
            },
          };
          changedFields.push('logoUrl');
        }
      }

      if (changedFields.length === 0) {
        return toTenantProfileDto(current);
      }

      const [updated] = await client
        .update(schema.tenants)
        .set(updates)
        .where(eq(schema.tenants.id, actor.tenantId))
        .returning();

      await this.auditService.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'tenant:profile:update',
        subjectType: 'tenant',
        subjectId: actor.tenantId,
        requestId: actor.requestId,
        summary: { changedFields },
      });

      return toTenantProfileDto(updated!);
    });
  }
}
