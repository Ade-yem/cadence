import { Injectable, Inject, ConflictException, Optional } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { eq, and } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';

/**
 * Service managing inventory catalog items, SKU uniqueness, and audit tracking.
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
   * Retrieves all catalog items for a given tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @returns Array of catalog item records.
   */
  async list(tenantId: string) {
    return this.withTenant(tenantId, (client) =>
      client
        .select()
        .from(schema.catalogItems)
        .where(eq(schema.catalogItems.tenantId, tenantId)),
    );
  }

  /**
   * Creates a new catalog inventory item with audit provenance.
   *
   * @param tenantId - The UUID of the tenant.
   * @param actor - The calling actor context for audit attribution.
   * @param input - Item attributes including SKU, name, UOM, and price.
   * @returns The newly created catalog item record.
   * @throws {ConflictException} If an item with the specified SKU already exists in the tenant.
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
        throw new ConflictException('Item SKU already exists');
      }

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
          currency: input.currency || 'USD',
          status: 'ACTIVE',
        })
        .returning();

      await this.auditService.log({
        tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'catalog:create',
        subjectType: 'catalog_item',
        subjectId: item.id,
        requestId: actor.requestId,
        summary: { sku: item.sku, name: item.name },
      });

      return item;
    });
  }
}
