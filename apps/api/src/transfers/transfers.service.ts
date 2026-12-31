import { omit } from '../common/omit.js';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type AcceptedTransferDto,
  type AcceptedTransferRowDto,
  type OffsetPage,
  type TransferForDispatchDto,
} from '@repo/shared';
import { and, asc, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  OffsetPaginationQueryDto,
  paginate,
} from '../common/pagination/index.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { IncidentService } from '../incidents/incident.service.js';
import { InventoryLedgerService } from '../ledger/inventory-ledger.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseQuantity, toScaled } from '../ledger/money.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';
import type { AcceptTransferDto, AcceptedQueryDto } from './transfers.dto.js';

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });

/** A mismatch without a reason: the count is kept, and the caller is asked to explain it. */
type Outcome = AcceptedTransferDto | { reasonRequired: true };

@Injectable()
export class TransfersService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly incidents: IncidentService,
    private readonly audit: AuditService,
  ) {}

  pending(
    actor: ActorContext,
    query: OffsetPaginationQueryDto,
  ): Promise<OffsetPage<TransferForDispatchDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.stockTransfers;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        eq(table.status, 'PENDING'),
        this.locations.scope(
          actor,
          table.branchId,
          table.destinationDepartmentId,
        ),
      );
      const page = await paginate(
        () =>
          tx
            .select({
              transfer: table,
              batchNumber: schema.productionBatches.number,
              sentByName: schema.tenantMemberships.displayName,
            })
            .from(table)
            .innerJoin(
              schema.productionBatches,
              eq(schema.productionBatches.id, table.batchId),
            )
            .leftJoin(
              schema.tenantMemberships,
              eq(
                schema.tenantMemberships.id,
                // Older batches went out as they were recorded, by the same person.
                sql`COALESCE(${table.sentByMembershipId}, ${schema.productionBatches.createdByMembershipId})`,
              ),
            )
            .where(where)
            .orderBy(asc(table.createdAt), asc(table.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () =>
          Number(
            (await tx.select({ value: count() }).from(table).where(where))[0]
              ?.value ?? 0,
          ),
        norm.page,
        norm.pageSize,
      );
      const lines = page.data.length
        ? await tx
            .select({
              id: schema.stockTransferLines.id,
              transferId: schema.stockTransferLines.transferId,
              itemId: schema.stockTransferLines.itemId,
              itemName: schema.catalogItems.name,
              uom: schema.catalogItems.uom,
            })
            .from(schema.stockTransferLines)
            .innerJoin(
              schema.catalogItems,
              eq(schema.catalogItems.id, schema.stockTransferLines.itemId),
            )
            .where(
              and(
                eq(schema.stockTransferLines.tenantId, actor.tenantId),
                inArray(
                  schema.stockTransferLines.transferId,
                  page.data.map((row) => row.transfer.id),
                ),
              ),
            )
            .orderBy(asc(schema.catalogItems.name))
        : [];
      return {
        page: page.page,
        data: page.data.map(({ transfer: t, batchNumber, sentByName }) => ({
          id: t.id,
          number: t.number,
          status: 'PENDING' as const,
          destinationDepartmentId: t.destinationDepartmentId,
          createdAt: t.createdAt.toISOString(),
          batchNumber,
          sentByName: sentByName ?? 'Production',
          lines: lines
            .filter((l) => l.transferId === t.id)
            .map((line) => ({
              ...omit(line, 'transferId'),
              lockedQuantity: t.lockedCount?.[line.id] ?? null,
            })),
        })),
      };
    });
  }

  /** What was counted in, latest first. The sent figure is no secret once the count is recorded. */
  accepted(
    actor: ActorContext,
    query: AcceptedQueryDto,
  ): Promise<OffsetPage<AcceptedTransferRowDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.stockTransfers;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        inArray(table.status, ['ACCEPTED', 'ACCEPTED_WITH_DISCREPANCY']),
        this.locations.scope(
          actor,
          table.branchId,
          table.destinationDepartmentId,
        ),
        query.from ? gte(table.acceptedAt, new Date(query.from)) : undefined,
      );
      const page = await paginate(
        () =>
          tx
            .select({
              transfer: table,
              batchNumber: schema.productionBatches.number,
              acceptedByName: schema.tenantMemberships.displayName,
            })
            .from(table)
            .innerJoin(
              schema.productionBatches,
              eq(schema.productionBatches.id, table.batchId),
            )
            .leftJoin(
              schema.tenantMemberships,
              eq(schema.tenantMemberships.id, table.acceptedByMembershipId),
            )
            .where(where)
            .orderBy(desc(table.acceptedAt), desc(table.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () =>
          Number(
            (await tx.select({ value: count() }).from(table).where(where))[0]
              ?.value ?? 0,
          ),
        norm.page,
        norm.pageSize,
      );
      const line = schema.stockTransferLines;
      const lines = page.data.length
        ? await tx
            .select({
              transferId: line.transferId,
              itemId: line.itemId,
              itemName: schema.catalogItems.name,
              uom: schema.catalogItems.uom,
              acceptedQuantity: sql<string>`COALESCE(${line.acceptedQuantity}, 0)::numeric(19,4)::text`,
              discrepancyQuantity: sql<string>`COALESCE(${line.discrepancyQuantity}, 0)::numeric(19,4)::text`,
            })
            .from(line)
            .innerJoin(
              schema.catalogItems,
              eq(schema.catalogItems.id, line.itemId),
            )
            .where(
              and(
                eq(line.tenantId, actor.tenantId),
                inArray(
                  line.transferId,
                  page.data.map((row) => row.transfer.id),
                ),
              ),
            )
            .orderBy(asc(schema.catalogItems.name))
        : [];
      return {
        page: page.page,
        data: page.data.map(({ transfer: t, batchNumber, acceptedByName }) => ({
          id: t.id,
          number: t.number,
          status: t.status as AcceptedTransferRowDto['status'],
          batchNumber,
          acceptedAt: t.acceptedAt!.toISOString(),
          acceptedByName: acceptedByName ?? 'Staff',
          discrepancyReason: t.discrepancyReason,
          lines: lines
            .filter((l) => l.transferId === t.id)
            .map((l) => omit(l, 'transferId')),
        })),
      };
    });
  }

  async accept(
    actor: ActorContext,
    id: string,
    dto: AcceptTransferDto,
    idempotencyKey: string | undefined,
  ) {
    const outcome = await this.mutations.run<Outcome>(
      actor,
      {
        idempotencyKey,
        operation: 'transfer:accept',
        path: `/transfers/${id}/accept`,
        body: dto,
      },
      async (tx) => {
        const [transfer] = await tx
          .select()
          .from(schema.stockTransfers)
          .where(
            and(
              eq(schema.stockTransfers.tenantId, actor.tenantId),
              eq(schema.stockTransfers.id, id),
            ),
          )
          .for('update');
        if (!transfer)
          throw new NotFoundException({
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'Transfer not found.',
          });
        this.locations.assertInScope(
          actor,
          transfer.destinationDepartmentId,
          transfer.branchId,
        );
        if (transfer.status !== 'PENDING')
          throw conflict(
            ERROR_CODES.INVALID_STATUS_TRANSITION,
            'This transfer has already been dealt with.',
          );

        const lines = await tx
          .select({
            line: schema.stockTransferLines,
            uom: schema.catalogItems.uom,
          })
          .from(schema.stockTransferLines)
          .innerJoin(
            schema.catalogItems,
            eq(schema.catalogItems.id, schema.stockTransferLines.itemId),
          )
          .where(
            and(
              eq(schema.stockTransferLines.tenantId, actor.tenantId),
              eq(schema.stockTransferLines.transferId, id),
            ),
          );
        const counted = new Map(
          dto.lines.map((l) => [l.lineId, l.acceptedQuantity]),
        );
        if (
          counted.size !== dto.lines.length ||
          counted.size !== lines.length ||
          !lines.every((l) => counted.has(l.line.id))
        )
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: 'Count every line of the transfer once.',
          });

        const results = lines.map(({ line, uom }) => {
          const accepted = parseQuantity(counted.get(line.id)!, uom, {
            allowZero: true,
          });
          return {
            line,
            uom,
            accepted,
            difference: accepted - toScaled(line.submittedQuantity),
          };
        });
        const count = Object.fromEntries(
          results.map((r) => [r.line.id, fromScaled(r.accepted)]),
        );
        if (
          transfer.lockedCount &&
          Object.entries(count).some(
            ([line, q]) => transfer.lockedCount![line] !== q,
          )
        )
          throw conflict(
            ERROR_CODES.CONFLICT,
            'Your first count has been recorded and cannot be changed.',
          );

        const differs = results.some((r) => r.difference !== 0n);
        const reason = dto.reason || null;
        if (differs && !reason) {
          await tx
            .update(schema.stockTransfers)
            .set({ lockedCount: count })
            .where(eq(schema.stockTransfers.id, id));
          return { reasonRequired: true };
        }

        const saved: AcceptedTransferDto['lines'] = [];
        for (const { line, accepted, difference } of results) {
          const values = {
            acceptedQuantity: fromScaled(accepted),
            discrepancyQuantity: fromScaled(difference),
          };
          await tx
            .update(schema.stockTransferLines)
            .set(values)
            .where(eq(schema.stockTransferLines.id, line.id));
          saved.push({
            id: line.id,
            itemId: line.itemId,
            submittedQuantity: line.submittedQuantity,
            ...values,
          });
        }
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: results
            .filter((r) => r.accepted > 0n)
            .map((r) => ({
              branchId: transfer.branchId,
              departmentId: transfer.destinationDepartmentId,
              itemId: r.line.itemId,
              uom: r.uom,
              delta: fromScaled(r.accepted),
              movementType: 'TRANSFER_ACCEPTED' as const,
              sourceType: 'stock_transfer',
              sourceId: id,
              sourceLineId: r.line.id,
            })),
        });

        const status = differs ? 'ACCEPTED_WITH_DISCREPANCY' : 'ACCEPTED';
        await tx
          .update(schema.stockTransfers)
          .set({
            status,
            discrepancyReason: differs ? reason : null,
            acceptedByMembershipId: actor.membershipId,
            acceptedAt: new Date(),
            version: transfer.version + 1,
          })
          .where(eq(schema.stockTransfers.id, id));

        const [tenant] = await tx
          .select({ settings: schema.tenants.settings })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId));
        const threshold = toScaled(
          extractOperationsSettings(tenant?.settings).thresholds
            .transferDisputeQty,
        );
        const disputed = results.filter(
          (r) => (r.difference < 0n ? -r.difference : r.difference) > threshold,
        );
        if (disputed.length > 0)
          await this.incidents.raise(tx, {
            tenantId: actor.tenantId,
            branchId: transfer.branchId,
            departmentId: transfer.destinationDepartmentId,
            type: 'TRANSFER_DISCREPANCY',
            severity: disputed.some((r) => r.difference < 0n)
              ? 'MEDIUM'
              : 'LOW',
            subjectType: 'stock_transfer',
            subjectId: id,
            summary: {
              number: transfer.number,
              reason,
              lines: disputed.map((r) => ({
                itemId: r.line.itemId,
                submitted: r.line.submittedQuantity,
                accepted: fromScaled(r.accepted),
              })),
            },
          });
        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'transfer:accept',
          subjectType: 'stock_transfer',
          subjectId: id,
          requestId: actor.requestId,
          summary: { number: transfer.number, status },
        });
        return {
          id,
          number: transfer.number,
          status,
          destinationDepartmentId: transfer.destinationDepartmentId,
          discrepancyReason: differs ? reason : null,
          lines: saved,
        };
      },
    );
    // Thrown after the transaction commits, so the locked count is kept.
    if ('reasonRequired' in outcome)
      throw conflict(
        ERROR_CODES.DISCREPANCY_REASON_REQUIRED,
        'Your count differs from what was sent. It has been recorded; add a reason to finish.',
      );
    return outcome;
  }
}
