import {
  Injectable,
  Inject,
  InternalServerErrorException,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { and, eq, desc } from 'drizzle-orm';
import {
  toAuditEventDto,
  type AuditEventDto,
} from './audit-summary-allowlist.js';

/**
 * Service managing chronological append-only audit event logging and retrieval.
 */
@Injectable()
export class AuditService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  /**
   * Appends an immutable audit event record inside the active tenant transaction.
   * Throws `InternalServerErrorException` when called outside an active `withTenantTransaction`.
   *
   * @param data - The audit event payload including actor IDs, subject, action, and summary.
   * @throws {InternalServerErrorException} If no active tenant transaction is present.
   */
  async log(data: {
    tenantId: string;
    actorAuthUserId: string;
    actorMembershipId: string;
    action: string;
    subjectType: string;
    subjectId: string;
    requestId: string;
    summary?: Record<string, unknown>;
  }) {
    const activeTx = this.tenantDb?.getCurrentTx();
    if (this.tenantDb && !activeTx) {
      throw new InternalServerErrorException(
        'Audit write requires an active tenant transaction',
      );
    }

    const client = (activeTx as unknown as Database | undefined) ?? this.db;
    await client.insert(schema.auditEvents).values({
      tenantId: data.tenantId,
      actorAuthUserId: data.actorAuthUserId,
      actorMembershipId: data.actorMembershipId,
      action: data.action,
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      requestId: data.requestId,
      summary: data.summary ?? {},
    });
  }

  /**
   * Records a post-membership authorization denial in an independent transaction
   * (`requiresNew: true`) so a subsequent 4xx rollback does not erase the denial record.
   *
   * @param data - Denial event payload with verified tenantId and actorMembershipId.
   */
  async logDeniedAttempt(data: {
    tenantId: string;
    actorAuthUserId: string;
    actorMembershipId: string;
    action: string;
    subjectType: string;
    subjectId: string;
    requestId: string;
    summary?: Record<string, unknown>;
  }) {
    const insertRow = async (client: Database) => {
      await client.insert(schema.auditEvents).values({
        tenantId: data.tenantId,
        actorAuthUserId: data.actorAuthUserId,
        actorMembershipId: data.actorMembershipId,
        action: data.action,
        subjectType: data.subjectType,
        subjectId: data.subjectId,
        requestId: data.requestId,
        summary: data.summary ?? {},
      });
    };

    if (this.tenantDb) {
      await this.tenantDb.withTenantTransaction(
        data.tenantId,
        async (tx) => insertRow(tx as unknown as Database),
        { requiresNew: true },
      );
      return;
    }

    await insertRow(this.db);
  }

  /**
   * Retrieves audit events for a tenant ordered newest to oldest as client-safe DTOs.
   * Actor names are resolved only from memberships in the same tenant.
   *
   * @param tenantId - The UUID of the authenticated tenant.
   * @param limit - Maximum number of records to return.
   * @returns Array of public audit event DTOs.
   */
  async list(tenantId: string, limit = 50): Promise<AuditEventDto[]> {
    const run = async (client: Database) => {
      const rows = await client
        .select({
          event: schema.auditEvents,
          actorName: schema.tenantMemberships.displayName,
        })
        .from(schema.auditEvents)
        .leftJoin(
          schema.tenantMemberships,
          and(
            eq(
              schema.tenantMemberships.id,
              schema.auditEvents.actorMembershipId,
            ),
            eq(schema.tenantMemberships.tenantId, schema.auditEvents.tenantId),
          ),
        )
        .where(eq(schema.auditEvents.tenantId, tenantId))
        .orderBy(desc(schema.auditEvents.createdAt))
        .limit(limit);

      return rows.map((row) =>
        toAuditEventDto(row.event, row.actorName ?? null),
      );
    };

    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, (tx) =>
        run(tx as unknown as Database),
      );
    }
    return run(this.db);
  }
}
