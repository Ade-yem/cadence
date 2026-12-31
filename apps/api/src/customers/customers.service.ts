import { tenantCurrency } from '../common/currency.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ERROR_CODES, type OffsetPage } from '@repo/shared';
import { and, asc, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import {
  normalizeOffsetPagination,
  paginate,
  type OffsetPaginationQueryDto,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';
import type { UpdateCustomerDto } from './dto/customer.dto.js';

export type CustomerRow = typeof schema.customers.$inferSelect;

function parseScaled4(value: string): bigint {
  const [whole = '0', frac = ''] = value.split('.');
  return BigInt(whole) * 10000n + BigInt(frac.padEnd(4, '0').slice(0, 4));
}

function redactContact(
  customer: CustomerRow,
  canReadContact: boolean,
): CustomerRow {
  return canReadContact ? customer : { ...customer, phone: null, email: null };
}

/**
 * Service managing customer directories, credit ceiling boundaries, and audit logging.
 */
@Injectable()
export class CustomersService {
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
   * Retrieves paginated customers belonging to the tenant, applying contact
   * search restrictions and redaction when `customers:contact:read` is absent.
   */
  async list(
    tenantId: string,
    query: OffsetPaginationQueryDto = {},
    actor?: ActorContext,
  ): Promise<OffsetPage<CustomerRow>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'displayName',
      'status',
    ]);
    const canReadContact = actor
      ? actor.permissions.has(PERMISSION_KEYS.CUSTOMERS_CONTACT_READ)
      : true;

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [eq(schema.customers.tenantId, tenantId)];

      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.customers.status, norm.status));
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        if (canReadContact) {
          conditions.push(
            or(
              ilike(schema.customers.displayName, pattern),
              ilike(schema.customers.phone, pattern),
              ilike(schema.customers.email, pattern),
            )!,
          );
        } else {
          conditions.push(ilike(schema.customers.displayName, pattern));
        }
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'displayName'
          ? schema.customers.displayName
          : norm.sort === 'status'
            ? schema.customers.status
            : schema.customers.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rows = await client
            .select()
            .from(schema.customers)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.customers.id))
            .limit(norm.pageSize)
            .offset(norm.offset);
          return rows.map((row) => redactContact(row, canReadContact));
        },
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.customers)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Retrieves a single customer by ID within the tenant, redacting contact fields if unauthorized.
   */
  async findById(
    actor: ActorContext,
    customerId: string,
  ): Promise<CustomerRow> {
    const canReadContact = actor.permissions.has(
      PERMISSION_KEYS.CUSTOMERS_CONTACT_READ,
    );

    return this.withTenant(actor.tenantId, async (client) => {
      const [customer] = await client
        .select()
        .from(schema.customers)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            eq(schema.customers.id, customerId),
          ),
        )
        .limit(1);

      if (!customer) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Customer not found.',
          requestId: actor.requestId,
        });
      }

      return redactContact(customer, canReadContact);
    });
  }

  /**
   * Registers a new customer with normalized names, tenant default credit ceiling, and audit logging.
   */
  async create(
    tenantId: string,
    actor: ActorContext,
    input: {
      displayName: string;
      externalReference?: string;
      phone?: string;
      email?: string;
      creditCeiling?: string;
      currency?: string;
    },
  ) {
    if (
      input.creditCeiling !== undefined &&
      !actor.permissions.has(PERMISSION_KEYS.CUSTOMERS_CREDIT_MANAGE)
    )
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message:
          'Setting creditCeiling requires customers:credit:manage permission.',
        requestId: actor.requestId,
      });

    return this.withTenant(tenantId, async (client) => {
      let creditCeiling = input.creditCeiling;
      if (creditCeiling === undefined) {
        const [tenantRow] = await client
          .select({ settings: schema.tenants.settings })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, tenantId))
          .limit(1);
        const settings = extractOperationsSettings(tenantRow?.settings);
        creditCeiling = settings.credit.defaultCustomerCreditCeiling;
      }

      const currency =
        input.currency || (await tenantCurrency(client, tenantId));

      const [customer] = await client
        .insert(schema.customers)
        .values({
          tenantId,
          displayName: input.displayName,
          normalizedName: input.displayName.trim().toLowerCase(),
          externalReference: input.externalReference,
          phone: input.phone,
          email: input.email,
          creditCeiling,
          currency,
          status: 'ACTIVE',
        })
        .returning();

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'customers:create',
        subjectType: 'customer',
        subjectId: customer!.id,
        requestId: actor.requestId,
        summary: { displayName: customer!.displayName },
      });

      return customer!;
    });
  }

  /**
   * Updates editable customer fields, credit ceiling (with permission & tenant max checks),
   * and status with optimistic concurrency and audit logging.
   */
  async update(
    actor: ActorContext,
    customerId: string,
    dto: UpdateCustomerDto,
  ): Promise<CustomerRow> {
    const canManageCredit = actor.permissions.has(
      PERMISSION_KEYS.CUSTOMERS_CREDIT_MANAGE,
    );
    const canReadContact = actor.permissions.has(
      PERMISSION_KEYS.CUSTOMERS_CONTACT_READ,
    );

    if (dto.creditCeiling !== undefined && !canManageCredit) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message:
          'Changing creditCeiling requires customers:credit:manage permission.',
        requestId: actor.requestId,
      });
    }

    return this.withTenant(actor.tenantId, async (client) => {
      const [current] = await client
        .select()
        .from(schema.customers)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            eq(schema.customers.id, customerId),
          ),
        )
        .limit(1);

      if (!current) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Customer not found.',
          requestId: actor.requestId,
        });
      }

      if (
        dto.expectedUpdatedAt !== undefined &&
        new Date(dto.expectedUpdatedAt).getTime() !==
          current.updatedAt.getTime()
      ) {
        throw new ConflictException({
          code: ERROR_CODES.STALE_RECORD,
          message: 'Customer record has been modified. Refresh and retry.',
          requestId: actor.requestId,
        });
      }

      if (dto.creditCeiling !== undefined) {
        const [tenantRow] = await client
          .select({ settings: schema.tenants.settings })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId))
          .limit(1);
        const settings = extractOperationsSettings(tenantRow?.settings);
        if (
          parseScaled4(dto.creditCeiling) >
          parseScaled4(settings.credit.maxCustomerCreditCeiling)
        ) {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: 'Credit ceiling exceeds tenant maximum.',
            requestId: actor.requestId,
            details: [
              {
                field: 'creditCeiling',
                code: 'CREDIT_CEILING_ABOVE_TENANT_MAX',
                max: settings.credit.maxCustomerCreditCeiling,
              },
            ],
          });
        }
      }

      const changedFields: string[] = [];
      const updates: Partial<typeof schema.customers.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (
        dto.displayName !== undefined &&
        dto.displayName !== current.displayName
      ) {
        updates.displayName = dto.displayName;
        updates.normalizedName = dto.displayName.trim().toLowerCase();
        changedFields.push('displayName');
      }
      for (const field of ['phone', 'email'] as const) {
        if (dto[field] !== undefined && dto[field] !== current[field]) {
          updates[field] = dto[field];
          changedFields.push(field);
        }
      }

      const creditChanged =
        dto.creditCeiling !== undefined &&
        dto.creditCeiling !== current.creditCeiling;
      if (creditChanged) {
        updates.creditCeiling = dto.creditCeiling;
      }

      const statusChanged =
        dto.status !== undefined && dto.status !== current.status;
      if (statusChanged) {
        updates.status = dto.status;
      }

      if (changedFields.length === 0 && !creditChanged && !statusChanged) {
        return redactContact(current, canReadContact);
      }

      const [updated] = await client
        .update(schema.customers)
        .set(updates)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            eq(schema.customers.id, customerId),
          ),
        )
        .returning();

      if (changedFields.length > 0) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'customer:update',
          subjectType: 'customer',
          subjectId: customerId,
          requestId: actor.requestId,
          summary: { changedFields },
        });
      }

      if (creditChanged) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'customer:credit_ceiling:update',
          subjectType: 'customer',
          subjectId: customerId,
          requestId: actor.requestId,
          summary: { from: current.creditCeiling, to: dto.creditCeiling! },
        });
      }

      if (statusChanged) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'customer:status:update',
          subjectType: 'customer',
          subjectId: customerId,
          requestId: actor.requestId,
          summary: { from: current.status, to: dto.status! },
        });
      }

      return redactContact(updated!, canReadContact);
    });
  }
}
