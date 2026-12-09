import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Inject,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { sql } from 'drizzle-orm';
import { validate as isUuid } from 'uuid';
import type { Database } from './database.types.js';

export type TenantTx = Parameters<Parameters<Database['transaction']>[0]>[0];

interface TenantTxStore {
  tenantId: string;
  tx: TenantTx;
}

export interface WithTenantTransactionOptions {
  requiresNew?: boolean;
}

/**
 * Manages tenant-scoped PostgreSQL transactions using AsyncLocalStorage.
 * Propagates the active transaction and executes `set_config('app.current_tenant_id', ...)`
 * so PostgreSQL Row-Level Security policies isolate every query to the verified tenant.
 */
@Injectable()
export class TenantDbService {
  private readonly als = new AsyncLocalStorage<TenantTxStore>();

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
  ) {}

  /**
   * Returns the active transaction from AsyncLocalStorage if one is running.
   *
   * @returns The active Drizzle transaction or `undefined` when outside a tenant transaction.
   */
  getCurrentTx(): TenantTx | undefined {
    return this.als.getStore()?.tx;
  }

  /**
   * Executes a callback within a tenant-scoped database transaction.
   * Reuses an existing transaction when nested with the same `tenantId`, throws on
   * mismatched nested `tenantId`, and opens an independent transaction when `requiresNew` is true.
   *
   * @param tenantId - Verified tenant UUID for the authenticated caller.
   * @param fn - Callback receiving the tenant-scoped Drizzle transaction.
   * @param options - Optional transaction behavior flags.
   * @returns The callback result.
   * @throws {InternalServerErrorException} If `tenantId` is not a valid UUID or mismatches an outer transaction.
   */
  async withTenantTransaction<T>(
    tenantId: string,
    fn: (tx: TenantTx) => Promise<T>,
    options?: WithTenantTransactionOptions,
  ): Promise<T> {
    if (!isUuid(tenantId)) {
      throw new InternalServerErrorException(
        'Invalid tenantId passed to withTenantTransaction',
      );
    }

    const existing = this.als.getStore();
    if (!options?.requiresNew && existing) {
      if (existing.tenantId !== tenantId) {
        throw new InternalServerErrorException(
          `Nested tenant transaction mismatch: expected ${existing.tenantId}, got ${tenantId}`,
        );
      }
      return fn(existing.tx);
    }

    const runIndependent = () =>
      this.db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`,
        );
        return this.als.run({ tenantId, tx }, () => fn(tx));
      });

    if (options?.requiresNew && existing) {
      return this.als.exit(runIndependent);
    }

    return runIndependent();
  }
}
