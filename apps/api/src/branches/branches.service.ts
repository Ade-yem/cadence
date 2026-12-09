import { Injectable, Inject, ConflictException, Optional } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { eq, and } from 'drizzle-orm';

/**
 * Service managing branch facility records and uniqueness constraints within tenant scopes.
 */
@Injectable()
export class BranchesService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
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
   * Retrieves all branches belonging to a specific tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @returns Array of branch database records.
   */
  async list(tenantId: string) {
    return this.withTenant(tenantId, (client) =>
      client
        .select()
        .from(schema.branches)
        .where(eq(schema.branches.tenantId, tenantId)),
    );
  }

  /**
   * Registers a new branch location for a tenant.
   *
   * @param tenantId - The UUID of the tenant.
   * @param input - Branch parameters including title, code, and timezone.
   * @returns The newly created branch record.
   * @throws {ConflictException} If a branch with the specified code already exists in the tenant.
   */
  async create(
    tenantId: string,
    input: { name: string; code: string; timezone?: string },
  ) {
    return this.withTenant(tenantId, async (client) => {
      const existing = await client
        .select()
        .from(schema.branches)
        .where(
          and(
            eq(schema.branches.tenantId, tenantId),
            eq(schema.branches.code, input.code),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException('Branch code already exists');
      }

      const [branch] = await client
        .insert(schema.branches)
        .values({
          tenantId,
          name: input.name,
          code: input.code,
          timezone: input.timezone || 'UTC',
          status: 'ACTIVE',
        })
        .returning();

      return branch;
    });
  }
}
