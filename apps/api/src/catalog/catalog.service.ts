import { tenantCurrency } from '../common/currency.js';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { BASE_ROLE_KEYS, ERROR_CODES, type OffsetPage } from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  type SQL,
} from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import type {
  ListCatalogItemsQueryDto,
  UpdateCatalogItemDto,
} from './dto/catalog.dto.js';

export type CatalogItemRow = typeof schema.catalogItems.$inferSelect;

function redactPrice(
  item: CatalogItemRow,
  canReadPrice: boolean,
): CatalogItemRow {
  return canReadPrice ? item : { ...item, sellingPrice: null, currency: null };
}

/**
 * Service managing inventory catalog items, SKU uniqueness, visibility, and audit tracking.
 */
@Injectable()
export class CatalogService {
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
   * Returns the catalog `itemType` values visible to `actor`, or `null` when
   * all item types are visible (e.g. `OWNER` and `MANAGER`).
   */
  visibleItemTypes(actor: ActorContext): string[] | null {
    const baseRole = actor.baseRoleKey;
    if (baseRole === BASE_ROLE_KEYS.PRODUCTION_SUPERVISOR) {
      return ['RAW_MATERIAL'];
    }
    if (
      baseRole === BASE_ROLE_KEYS.RECEPTIONIST ||
      baseRole === BASE_ROLE_KEYS.DISPATCH_OFFICER
    ) {
      return ['FINISHED_GOOD'];
    }
    return null;
  }

  /**
   * Retrieves paginated catalog items visible to the caller, with price redaction
   * and role-based item-type filtering applied before counting.
   */
  async list(
    tenantId: string,
    query: ListCatalogItemsQueryDto = {},
    actor?: ActorContext,
  ): Promise<OffsetPage<CatalogItemRow>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'name',
      'sku',
      'status',
    ]);
    const visibleTypes = actor ? this.visibleItemTypes(actor) : null;
    const canReadPrice = actor
      ? actor.permissions.has(PERMISSION_KEYS.ITEMS_PRICE_READ)
      : true;

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [eq(schema.catalogItems.tenantId, tenantId)];

      if (visibleTypes) {
        conditions.push(inArray(schema.catalogItems.itemType, visibleTypes));
      }
      if (query.itemType) {
        conditions.push(eq(schema.catalogItems.itemType, query.itemType));
      }
      if (query.category) {
        conditions.push(eq(schema.catalogItems.category, query.category));
      }
      if (norm.status === 'ACTIVE' || norm.status === 'INACTIVE') {
        conditions.push(eq(schema.catalogItems.status, norm.status));
      }
      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          or(
            ilike(schema.catalogItems.name, pattern),
            ilike(schema.catalogItems.sku, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'name'
          ? schema.catalogItems.name
          : norm.sort === 'sku'
            ? schema.catalogItems.sku
            : norm.sort === 'status'
              ? schema.catalogItems.status
              : schema.catalogItems.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rows = await client
            .select()
            .from(schema.catalogItems)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.catalogItems.id))
            .limit(norm.pageSize)
            .offset(norm.offset);
          return rows.map((row) => redactPrice(row, canReadPrice));
        },
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.catalogItems)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Retrieves a single catalog item by ID, respecting tenant isolation,
   * role item-type visibility, and price redaction.
   */
  async findById(actor: ActorContext, itemId: string): Promise<CatalogItemRow> {
    const visibleTypes = this.visibleItemTypes(actor);
    const canReadPrice = actor.permissions.has(
      PERMISSION_KEYS.ITEMS_PRICE_READ,
    );

    return this.withTenant(actor.tenantId, async (client) => {
      const [item] = await client
        .select()
        .from(schema.catalogItems)
        .where(
          and(
            eq(schema.catalogItems.tenantId, actor.tenantId),
            eq(schema.catalogItems.id, itemId),
          ),
        )
        .limit(1);

      if (!item || (visibleTypes && !visibleTypes.includes(item.itemType))) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Catalog item not found.',
          requestId: actor.requestId,
        });
      }

      return redactPrice(item, canReadPrice);
    });
  }

  /**
   * Creates a new catalog inventory item with audit provenance.
   */
  async create(
    tenantId: string,
    actor: ActorContext,
    input: {
      itemType: string;
      sku: string;
      name: string;
      category?: string;
      uom: string;
      sellingPrice?: string;
      currency?: string;
      reorderLevel?: string;
    },
  ) {
    return this.withTenant(tenantId, async (client) => {
      const existing = await client
        .select()
        .from(schema.catalogItems)
        .where(
          and(
            eq(schema.catalogItems.tenantId, tenantId),
            eq(schema.catalogItems.sku, input.sku),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Item SKU already exists',
        });
      }

      const currency =
        input.currency || (await tenantCurrency(client, tenantId));

      const [item] = await client
        .insert(schema.catalogItems)
        .values({
          tenantId,
          itemType: input.itemType,
          sku: input.sku,
          name: input.name,
          normalizedName: input.name.trim().toLowerCase(),
          category: input.category,
          uom: input.uom,
          sellingPrice: input.sellingPrice,
          reorderLevel: input.reorderLevel,
          currency,
          status: 'ACTIVE',
        })
        .returning();

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'catalog:create',
        subjectType: 'catalog_item',
        subjectId: item!.id,
        requestId: actor.requestId,
        summary: { sku: item!.sku, name: item!.name },
      });

      return item!;
    });
  }

  /**
   * Updates editable catalog item fields with SKU uniqueness, price permission,
   * optimistic concurrency (`expectedUpdatedAt`), and audit logging.
   */
  async update(
    actor: ActorContext,
    itemId: string,
    dto: UpdateCatalogItemDto,
  ): Promise<CatalogItemRow> {
    const canReadPrice = actor.permissions.has(
      PERMISSION_KEYS.ITEMS_PRICE_READ,
    );
    if (dto.sellingPrice !== undefined && !canReadPrice) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'Changing sellingPrice requires items:price:read permission.',
        requestId: actor.requestId,
      });
    }

    const visibleTypes = this.visibleItemTypes(actor);

    return this.withTenant(actor.tenantId, async (client) => {
      const [current] = await client
        .select()
        .from(schema.catalogItems)
        .where(
          and(
            eq(schema.catalogItems.tenantId, actor.tenantId),
            eq(schema.catalogItems.id, itemId),
          ),
        )
        .limit(1);

      if (
        !current ||
        (visibleTypes && !visibleTypes.includes(current.itemType))
      ) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Catalog item not found.',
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
          message: 'Catalog item has been modified. Refresh and retry.',
          requestId: actor.requestId,
        });
      }

      if (dto.sku !== undefined && dto.sku !== current.sku) {
        const [dup] = await client
          .select({ id: schema.catalogItems.id })
          .from(schema.catalogItems)
          .where(
            and(
              eq(schema.catalogItems.tenantId, actor.tenantId),
              eq(schema.catalogItems.sku, dto.sku),
              ne(schema.catalogItems.id, itemId),
            ),
          )
          .limit(1);
        if (dup) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'An item with this SKU already exists.',
            requestId: actor.requestId,
          });
        }
      }

      const changedFields: string[] = [];
      const updates: Partial<typeof schema.catalogItems.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (dto.name !== undefined && dto.name !== current.name) {
        updates.name = dto.name;
        updates.normalizedName = dto.name.trim().toLowerCase();
        changedFields.push('name');
      }
      if (dto.sku !== undefined && dto.sku !== current.sku) {
        updates.sku = dto.sku;
        changedFields.push('sku');
      }
      if (dto.category !== undefined && dto.category !== current.category) {
        updates.category = dto.category;
        changedFields.push('category');
      }

      if (
        dto.reorderLevel !== undefined &&
        dto.reorderLevel !== current.reorderLevel
      ) {
        updates.reorderLevel = dto.reorderLevel;
        changedFields.push('reorderLevel');
      }

      let priceChange: { from: string | null; to: string | null } | undefined;
      if (
        dto.sellingPrice !== undefined &&
        dto.sellingPrice !== current.sellingPrice
      ) {
        updates.sellingPrice = dto.sellingPrice;
        changedFields.push('sellingPrice');
        priceChange = {
          from: current.sellingPrice ?? null,
          to: dto.sellingPrice,
        };
      }

      const statusChanged =
        dto.status !== undefined && dto.status !== current.status;
      if (statusChanged) {
        updates.status = dto.status;
      }

      if (changedFields.length === 0 && !statusChanged) {
        return redactPrice(current, canReadPrice);
      }

      const [updated] = await client
        .update(schema.catalogItems)
        .set(updates)
        .where(
          and(
            eq(schema.catalogItems.tenantId, actor.tenantId),
            eq(schema.catalogItems.id, itemId),
          ),
        )
        .returning();

      if (changedFields.length > 0) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'item:update',
          subjectType: 'catalog_item',
          subjectId: itemId,
          requestId: actor.requestId,
          summary: {
            changedFields,
            ...(priceChange ? { price: priceChange } : {}),
          },
        });
      }

      if (statusChanged) {
        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'item:status:update',
          subjectType: 'catalog_item',
          subjectId: itemId,
          requestId: actor.requestId,
          summary: { from: current.status, to: dto.status! },
        });
      }

      return redactPrice(updated!, canReadPrice);
    });
  }
}
