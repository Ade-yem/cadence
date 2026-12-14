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
  type OffsetPage,
  type ProductionBatchDto,
  type ProductionOptionsDto,
} from '@repo/shared';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  OffsetPaginationQueryDto,
  paginate,
} from '../common/pagination/index.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { DocumentNumberService } from '../ledger/document-number.service.js';
import {
  InventoryLedgerService,
  type MovementInput,
} from '../ledger/inventory-ledger.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseQuantity, toScaled } from '../ledger/money.js';
import type { CreateBatchDto } from './production.dto.js';

const SOURCE = 'production_batch';
type BatchRow = typeof schema.productionBatches.$inferSelect;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });
const unique = (lines: { itemId: string }[]) =>
  new Set(lines.map((l) => l.itemId)).size === lines.length;

/** `variance / expected * 100`, rounded half away from zero to four places. */
function percentOf(variance: bigint, expected: bigint): string {
  const scaledRatio = (variance < 0n ? -variance : variance) * 1_000_000n;
  const rounded = (scaledRatio + expected / 2n) / expected;
  return fromScaled(variance < 0n ? -rounded : rounded);
}

/**
 * Batches: materials and waste leave the store when recorded; output becomes stock only when
 * Dispatch accepts the pending transfer created here.
 */
@Injectable()
export class ProductionService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreateBatchDto,
    idempotencyKey: string | undefined,
  ) {
    if (!unique(dto.materials) || !unique(dto.outputs))
      throw invalid(
        'Each item may appear only once in materials and in output.',
      );
    const waste = dto.waste ?? [];

    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'production_batch:create',
        path: '/production/batches',
        body: dto,
      },
      async (tx) => {
        const own = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          'PRODUCTION',
        );
        const counterpart = { branchId: own.branchId, outsideScope: true };
        await this.locations.assert(
          tx,
          actor,
          dto.sourceDepartmentId,
          'STORE',
          counterpart,
        );
        await this.locations.assert(
          tx,
          actor,
          dto.destinationDepartmentId,
          'DISPATCH',
          counterpart,
        );

        const ids = [...dto.materials, ...dto.outputs, ...waste].map(
          (l) => l.itemId,
        );
        const items = await tx
          .select()
          .from(schema.catalogItems)
          .where(
            and(
              eq(schema.catalogItems.tenantId, actor.tenantId),
              inArray(schema.catalogItems.id, ids),
            ),
          );
        const itemOf = (id: string, types: string[]) => {
          const item = items.find((i) => i.id === id);
          if (
            !item ||
            item.status !== 'ACTIVE' ||
            !types.includes(item.itemType)
          )
            throw invalid('A listed item cannot be used here.');
          return item;
        };

        const materialLines = dto.materials.map((line) => {
          const item = itemOf(line.itemId, ['RAW_MATERIAL']);
          return {
            item,
            quantity: fromScaled(parseQuantity(line.quantity, item.uom)),
          };
        });
        const outputLines = dto.outputs.map((line) => {
          const item = itemOf(line.itemId, ['FINISHED_GOOD']);
          const quantity = parseQuantity(line.quantity, item.uom);
          const expected =
            line.expectedQuantity === undefined
              ? null
              : parseQuantity(line.expectedQuantity, item.uom);
          return {
            item,
            quantity: fromScaled(quantity),
            expectedQuantity: expected === null ? null : fromScaled(expected),
            yieldVariance:
              expected === null ? null : fromScaled(quantity - expected),
            yieldVariancePercent:
              expected === null
                ? null
                : percentOf(quantity - expected, expected),
          };
        });
        const wasteLines = waste.map((line) => {
          const item = itemOf(line.itemId, ['RAW_MATERIAL', 'FINISHED_GOOD']);
          return {
            item,
            quantity: fromScaled(parseQuantity(line.quantity, item.uom)),
            reason: line.reason,
            note: line.note || null,
          };
        });

        const [batch] = await tx
          .insert(schema.productionBatches)
          .values({
            tenantId: actor.tenantId,
            branchId: own.branchId,
            departmentId: own.departmentId,
            sourceDepartmentId: dto.sourceDepartmentId,
            destinationDepartmentId: dto.destinationDepartmentId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              own.branchId,
              'BAT',
            ),
            notes: dto.notes || null,
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        const owner = { tenantId: actor.tenantId, batchId: batch!.id };
        const savedMaterials = await tx
          .insert(schema.productionBatchMaterials)
          .values(
            materialLines.map((l) => ({
              ...owner,
              itemId: l.item.id,
              quantity: l.quantity,
            })),
          )
          .returning();
        await tx.insert(schema.productionBatchOutputs).values(
          outputLines.map(({ item, ...line }) => ({
            ...owner,
            itemId: item.id,
            ...line,
          })),
        );
        const savedWaste = wasteLines.length
          ? await tx
              .insert(schema.productionBatchWaste)
              .values(
                wasteLines.map(({ item, ...line }) => ({
                  ...owner,
                  itemId: item.id,
                  ...line,
                })),
              )
              .returning()
          : [];

        const uomOf = (id: string) => items.find((i) => i.id === id)!.uom;
        const leaving = (
          line: { id: string; itemId: string; quantity: string },
          movementType: 'PRODUCTION_CONSUMPTION' | 'PRODUCTION_WASTE',
        ): MovementInput => ({
          branchId: own.branchId,
          departmentId: dto.sourceDepartmentId,
          itemId: line.itemId,
          uom: uomOf(line.itemId),
          delta: fromScaled(-toScaled(line.quantity)),
          movementType,
          sourceType: SOURCE,
          sourceId: batch!.id,
          sourceLineId: line.id,
        });
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: [
            ...savedMaterials.map((l) => leaving(l, 'PRODUCTION_CONSUMPTION')),
            // Wasted finished goods never entered stock, so only raw waste moves.
            ...savedWaste
              .filter(
                (l) =>
                  items.find((i) => i.id === l.itemId)!.itemType ===
                  'RAW_MATERIAL',
              )
              .map((l) => leaving(l, 'PRODUCTION_WASTE')),
          ],
        });

        const [transfer] = await tx
          .insert(schema.stockTransfers)
          .values({
            tenantId: actor.tenantId,
            branchId: own.branchId,
            batchId: batch!.id,
            sourceDepartmentId: own.departmentId,
            destinationDepartmentId: dto.destinationDepartmentId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              own.branchId,
              'TRF',
            ),
          })
          .returning();
        await tx.insert(schema.stockTransferLines).values(
          outputLines.map((l) => ({
            tenantId: actor.tenantId,
            transferId: transfer!.id,
            itemId: l.item.id,
            submittedQuantity: l.quantity,
          })),
        );
        await this.log(actor, 'production_batch:create', batch!.id, {
          number: batch!.number,
          transferNumber: transfer!.number,
        });
        return (await this.toDtos(tx, actor.tenantId, [batch!]))[0]!;
      },
    );
  }

  reverse(
    actor: ActorContext,
    id: string,
    reason: string,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'production_batch:reverse',
        path: `/production/batches/${id}/reverse`,
        body: { reason },
      },
      async (tx) => {
        const batch = await this.find(tx, actor, id);
        // Locking the transfer serialises this against acceptance.
        const [transfer] = await tx
          .select()
          .from(schema.stockTransfers)
          .where(
            and(
              eq(schema.stockTransfers.tenantId, actor.tenantId),
              eq(schema.stockTransfers.batchId, id),
            ),
          )
          .for('update');
        if (batch.status !== 'POSTED' || transfer?.status !== 'PENDING')
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'This batch can no longer be reversed.',
          });
        const posted = await this.ledger.movementsOf(
          tx,
          actor.tenantId,
          SOURCE,
          id,
          ['PRODUCTION_CONSUMPTION', 'PRODUCTION_WASTE'],
        );
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: posted.map((m) => ({
            branchId: m.branchId,
            departmentId: m.departmentId,
            itemId: m.itemId,
            uom: m.uom,
            delta: fromScaled(-toScaled(m.quantityDelta)),
            movementType: 'PRODUCTION_REVERSAL' as const,
            sourceType: SOURCE,
            sourceId: id,
            sourceLineId: m.sourceLineId,
            reversesMovementId: m.id,
          })),
        });
        await tx
          .update(schema.stockTransfers)
          .set({ status: 'CANCELLED', version: transfer.version + 1 })
          .where(eq(schema.stockTransfers.id, transfer.id));
        const [updated] = await tx
          .update(schema.productionBatches)
          .set({ status: 'REVERSED', reversalReason: reason })
          .where(eq(schema.productionBatches.id, id))
          .returning();
        await this.log(actor, 'production_batch:reverse', id, {
          number: batch.number,
        });
        return (await this.toDtos(tx, actor.tenantId, [updated!]))[0]!;
      },
    );
  }

  get(actor: ActorContext, id: string): Promise<ProductionBatchDto> {
    return this.tenantDb.withTenantTransaction(
      actor.tenantId,
      async (tx) =>
        (
          await this.toDtos(tx, actor.tenantId, [
            await this.find(tx, actor, id),
          ])
        )[0]!,
    );
  }

  list(
    actor: ActorContext,
    query: OffsetPaginationQueryDto,
  ): Promise<OffsetPage<ProductionBatchDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.productionBatches;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
      );
      const page = await paginate(
        () =>
          tx
            .select()
            .from(table)
            .where(where)
            .orderBy(desc(table.createdAt), desc(table.id))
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
      return {
        page: page.page,
        data: await this.toDtos(tx, actor.tenantId, page.data),
      };
    });
  }

  /** What a production supervisor may choose from: names and units, never prices. */
  options(actor: ActorContext): Promise<ProductionOptionsDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const items = await tx
        .select({
          id: schema.catalogItems.id,
          name: schema.catalogItems.name,
          uom: schema.catalogItems.uom,
          type: schema.catalogItems.itemType,
        })
        .from(schema.catalogItems)
        .where(
          and(
            eq(schema.catalogItems.tenantId, actor.tenantId),
            eq(schema.catalogItems.status, 'ACTIVE'),
          ),
        )
        .orderBy(asc(schema.catalogItems.name));
      // The branches the actor works in, from their departments or branch assignments.
      const departments = await tx
        .select({
          id: schema.departments.id,
          name: schema.departments.name,
          type: schema.departments.type,
          branchId: schema.departments.branchId,
        })
        .from(schema.departments)
        .where(
          and(
            eq(schema.departments.tenantId, actor.tenantId),
            eq(schema.departments.status, 'ACTIVE'),
          ),
        )
        .orderBy(asc(schema.departments.name));
      const branches = new Set(
        actor.activeBranchId
          ? [actor.activeBranchId]
          : actor.baseRoleKey === 'OWNER'
            ? departments.map((d) => d.branchId)
            : actor.branchIds,
      );
      const ofType = (type: string) =>
        departments
          .filter((d) => d.type === type && branches.has(d.branchId))
          .map(({ id, name }) => ({ id, name }));
      const itemsOfType = (type: string) =>
        items
          .filter((i) => i.type === type)
          .map(({ id, name, uom }) => ({ id, name, uom }));
      return {
        materials: itemsOfType('RAW_MATERIAL'),
        products: itemsOfType('FINISHED_GOOD'),
        stores: ofType('STORE'),
        dispatch: ofType('DISPATCH'),
      };
    });
  }

  private async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
  ): Promise<BatchRow> {
    const [batch] = await tx
      .select()
      .from(schema.productionBatches)
      .where(
        and(
          eq(schema.productionBatches.tenantId, actor.tenantId),
          eq(schema.productionBatches.id, id),
        ),
      );
    if (!batch)
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Batch not found.',
      });
    this.locations.assertInScope(actor, batch.departmentId, batch.branchId);
    return batch;
  }

  private async toDtos(
    tx: TenantTx,
    tenantId: string,
    batches: BatchRow[],
  ): Promise<ProductionBatchDto[]> {
    if (batches.length === 0) return [];
    const ids = batches.map((b) => b.id);
    const byBatch = <
      T extends
        | typeof schema.productionBatchMaterials
        | typeof schema.productionBatchOutputs
        | typeof schema.productionBatchWaste,
    >(
      table: T,
    ) => and(eq(table.tenantId, tenantId), inArray(table.batchId, ids));
    const materials = await tx
      .select()
      .from(schema.productionBatchMaterials)
      .where(byBatch(schema.productionBatchMaterials));
    const outputs = await tx
      .select()
      .from(schema.productionBatchOutputs)
      .where(byBatch(schema.productionBatchOutputs));
    const waste = await tx
      .select()
      .from(schema.productionBatchWaste)
      .where(byBatch(schema.productionBatchWaste));
    const transfers = await tx
      .select()
      .from(schema.stockTransfers)
      .where(
        and(
          eq(schema.stockTransfers.tenantId, tenantId),
          inArray(schema.stockTransfers.batchId, ids),
        ),
      );

    return batches.map((batch) => {
      const transfer = transfers.find((t) => t.batchId === batch.id)!;
      const mine = <T extends { batchId: string }>(rows: T[]) =>
        rows.filter((r) => r.batchId === batch.id);
      return {
        ...omit(batch, 'tenantId'),
        status: batch.status as ProductionBatchDto['status'],
        createdAt: batch.createdAt.toISOString(),
        transfer: {
          id: transfer.id,
          number: transfer.number,
          status: transfer.status as ProductionBatchDto['transfer']['status'],
        },
        materials: mine(materials).map(({ itemId, quantity }) => ({
          itemId,
          quantity,
        })),
        outputs: mine(outputs).map(
          ({
            itemId,
            quantity,
            expectedQuantity,
            yieldVariance,
            yieldVariancePercent,
          }) => ({
            itemId,
            quantity,
            expectedQuantity,
            yieldVariance,
            yieldVariancePercent,
          }),
        ),
        waste: mine(waste).map(({ itemId, quantity, reason, note }) => ({
          itemId,
          quantity,
          reason: reason as ProductionBatchDto['waste'][number]['reason'],
          note,
        })),
      };
    });
  }

  private log(
    actor: ActorContext,
    action: string,
    subjectId: string,
    summary: Record<string, unknown>,
  ) {
    return this.audit.log({
      tenantId: actor.tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType: SOURCE,
      subjectId,
      requestId: actor.requestId,
      summary,
    });
  }
}
