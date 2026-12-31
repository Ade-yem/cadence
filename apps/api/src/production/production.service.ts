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
  type ProductionSummaryDto,
  type TransferStatus,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { Optional } from '@nestjs/common';
import { CapabilityService } from '../ledger/capability.service.js';
import { DocumentNumberService } from '../ledger/document-number.service.js';
import {
  InventoryLedgerService,
  type MovementInput,
} from '../ledger/inventory-ledger.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { IncidentService } from '../incidents/incident.service.js';
import { liveShiftId } from '../shifts/live-shift.js';
import { fromScaled, parseQuantity, toScaled } from '../ledger/money.js';
import type {
  BatchSummaryQueryDto,
  CreateBatchDto,
  ListBatchesQueryDto,
  SendBatchDto,
} from './production.dto.js';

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
 * Batches: materials and waste leave the store when recorded. The output stays in Production until
 * the batch is sent, and becomes stock only when Dispatch accepts the transfer that sending makes.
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
    private readonly incidents: IncidentService,
    @Optional() private readonly capabilities?: CapabilityService,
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
        if (this.capabilities) {
          await this.capabilities.assert(
            tx,
            actor,
            own.departmentId,
            'record_batches',
          );
          if (waste.length > 0) {
            await this.capabilities.assert(
              tx,
              actor,
              own.departmentId,
              'record_waste',
            );
          }
        }
        const counterpart = { branchId: own.branchId, outsideScope: true };
        await this.locations.assert(
          tx,
          actor,
          dto.sourceDepartmentId,
          'STORE',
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
            countedLeft:
              line.countedLeft === undefined
                ? null
                : parseQuantity(line.countedLeft, item.uom, {
                    allowZero: true,
                  }),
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
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              own.branchId,
              'BAT',
            ),
            notes: dto.notes || null,
            shiftId: await liveShiftId(tx, actor.tenantId, own.departmentId),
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

        const saved = await this.recordCount(tx, actor, batch!, dto, {
          lines: materialLines,
          savedIds: new Map(savedMaterials.map((m) => [m.itemId, m.id])),
        });
        const short = outputLines.filter((l) =>
          l.yieldVariance?.startsWith('-'),
        );
        if (short.length)
          await this.incidents.raise(tx, {
            tenantId: actor.tenantId,
            branchId: own.branchId,
            departmentId: own.departmentId,
            type: 'YIELD_SHORTFALL',
            severity: 'LOW',
            subjectType: SOURCE,
            subjectId: batch!.id,
            summary: {
              number: batch!.number,
              reason: dto.notes || null,
              lines: short.map((l) => ({
                itemId: l.item.id,
                expected: l.expectedQuantity,
                counted: l.quantity,
              })),
            },
          });
        await this.log(actor, 'production_batch:create', batch!.id, {
          number: batch!.number,
        });
        return (await this.toDtos(tx, actor.tenantId, [saved]))[0]!;
      },
    );
  }

  /**
   * Keeps what was counted in the store beside what should have been left. The count moves no
   * stock: a difference needs a reason, and becomes an incident for the manager to settle.
   */
  private async recordCount(
    tx: TenantTx,
    actor: ActorContext,
    batch: BatchRow,
    dto: CreateBatchDto,
    {
      lines,
      savedIds,
    }: {
      lines: { item: { id: string }; countedLeft: bigint | null }[];
      savedIds: Map<string, string>;
    },
  ): Promise<BatchRow> {
    const counted = lines.filter((l) => l.countedLeft !== null);
    if (!counted.length) return batch;
    // The balances were just written by this transaction, so nobody else can move them.
    const balances = await tx
      .select({
        itemId: schema.inventoryBalances.itemId,
        quantity: schema.inventoryBalances.quantity,
      })
      .from(schema.inventoryBalances)
      .where(
        and(
          eq(schema.inventoryBalances.tenantId, actor.tenantId),
          eq(schema.inventoryBalances.departmentId, batch.sourceDepartmentId),
          inArray(
            schema.inventoryBalances.itemId,
            counted.map((l) => l.item.id),
          ),
        ),
      );
    const results = counted.map((l) => ({
      itemId: l.item.id,
      expected: toScaled(
        balances.find((b) => b.itemId === l.item.id)?.quantity ?? '0',
      ),
      counted: l.countedLeft!,
    }));
    const differences = results.filter((r) => r.counted !== r.expected);
    const reason = dto.differenceReason || null;
    if (differences.length && !reason)
      throw new ConflictException({
        code: ERROR_CODES.DISCREPANCY_REASON_REQUIRED,
        message:
          'What you counted is not what should be left. Say what happened.',
        details: {
          lines: differences.map((d) => ({
            itemId: d.itemId,
            expected: fromScaled(d.expected),
          })),
        },
      });
    for (const r of results)
      await tx
        .update(schema.productionBatchMaterials)
        .set({
          expectedLeft: fromScaled(r.expected),
          countedLeft: fromScaled(r.counted),
        })
        .where(eq(schema.productionBatchMaterials.id, savedIds.get(r.itemId)!));
    if (!differences.length) return batch;
    const [updated] = await tx
      .update(schema.productionBatches)
      .set({ differenceReason: reason })
      .where(eq(schema.productionBatches.id, batch.id))
      .returning();
    await this.incidents.raise(tx, {
      tenantId: actor.tenantId,
      branchId: batch.branchId,
      departmentId: batch.departmentId,
      type: 'MATERIAL_DIFFERENCE',
      severity: differences.some((d) => d.counted < d.expected)
        ? 'MEDIUM'
        : 'LOW',
      subjectType: SOURCE,
      subjectId: batch.id,
      summary: {
        number: batch.number,
        reason,
        lines: differences.map((d) => ({
          itemId: d.itemId,
          expected: fromScaled(d.expected),
          counted: fromScaled(d.counted),
        })),
      },
    });
    return updated!;
  }

  send(
    actor: ActorContext,
    id: string,
    dto: SendBatchDto,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'production_batch:send',
        path: `/production/batches/${id}/send`,
        body: dto,
      },
      async (tx) => {
        const batch = await this.find(tx, actor, id, true);
        const [existing] = await this.transfersOf(tx, actor.tenantId, [id]);
        if (batch.status !== 'POSTED' || existing)
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: existing
              ? 'This batch was already sent to Dispatch.'
              : 'A reversed batch cannot be sent.',
          });
        const destination = await this.locations.assert(
          tx,
          actor,
          dto.destinationDepartmentId ??
            (await this.onlyDispatch(tx, actor.tenantId, batch)),
          'DISPATCH',
          { branchId: batch.branchId, outsideScope: true },
        );
        const outputs = await tx
          .select()
          .from(schema.productionBatchOutputs)
          .where(
            and(
              eq(schema.productionBatchOutputs.tenantId, actor.tenantId),
              eq(schema.productionBatchOutputs.batchId, id),
            ),
          );
        const [transfer] = await tx
          .insert(schema.stockTransfers)
          .values({
            tenantId: actor.tenantId,
            branchId: batch.branchId,
            batchId: id,
            sourceDepartmentId: batch.departmentId,
            destinationDepartmentId: destination.departmentId,
            sentByMembershipId: actor.membershipId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              batch.branchId,
              'TRF',
            ),
          })
          .returning();
        await tx.insert(schema.stockTransferLines).values(
          outputs.map((l) => ({
            tenantId: actor.tenantId,
            transferId: transfer!.id,
            itemId: l.itemId,
            submittedQuantity: l.quantity,
          })),
        );
        const [updated] = await tx
          .update(schema.productionBatches)
          .set({ destinationDepartmentId: destination.departmentId })
          .where(eq(schema.productionBatches.id, id))
          .returning();
        await this.log(actor, 'production_batch:send', id, {
          number: batch.number,
          transferNumber: transfer!.number,
        });
        return (await this.toDtos(tx, actor.tenantId, [updated!]))[0]!;
      },
    );
  }

  /** The branch's dispatch department, when there is only one to choose. */
  private async onlyDispatch(
    tx: TenantTx,
    tenantId: string,
    batch: BatchRow,
  ): Promise<string> {
    const choices = await tx
      .select({ id: schema.departments.id })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, tenantId),
          eq(schema.departments.branchId, batch.branchId),
          eq(schema.departments.type, 'DISPATCH'),
          eq(schema.departments.status, 'ACTIVE'),
        ),
      )
      .limit(2);
    if (choices.length === 1) return choices[0]!.id;
    throw invalid(
      choices.length
        ? 'Choose which dispatch department should receive this batch.'
        : 'This branch has no dispatch department to send to.',
    );
  }

  private transfersOf(tx: TenantTx, tenantId: string, batchIds: string[]) {
    return tx
      .select()
      .from(schema.stockTransfers)
      .where(
        and(
          eq(schema.stockTransfers.tenantId, tenantId),
          inArray(schema.stockTransfers.batchId, batchIds),
        ),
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
        // The batch lock serialises this against sending, the transfer lock against acceptance.
        const batch = await this.find(tx, actor, id, true);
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
        if (
          batch.status !== 'POSTED' ||
          (transfer && transfer.status !== 'PENDING')
        )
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
        if (transfer)
          await tx
            .update(schema.stockTransfers)
            .set({ status: 'CANCELLED', version: transfer.version + 1 })
            .where(eq(schema.stockTransfers.id, transfer.id));
        const [updated] = await tx
          .update(schema.productionBatches)
          .set({
            status: 'REVERSED',
            reversalReason: reason,
            reversedByMembershipId: actor.membershipId,
            reversedAt: new Date(),
          })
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
    query: ListBatchesQueryDto,
  ): Promise<OffsetPage<ProductionBatchDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.productionBatches;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        query.from ? gte(table.createdAt, new Date(query.from)) : undefined,
        this.inStage(tx, query.stage),
        this.matches(tx, query.search),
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

  private inStage(
    tx: TenantTx,
    stage: ListBatchesQueryDto['stage'],
  ): SQL | undefined {
    const batch = schema.productionBatches;
    const transfer = schema.stockTransfers;
    if (!stage) return undefined;
    if (stage === 'REVERSED') return eq(batch.status, 'REVERSED');
    const having = (status?: string) =>
      exists(
        tx
          .select({ id: transfer.id })
          .from(transfer)
          .where(
            and(
              eq(transfer.tenantId, batch.tenantId),
              eq(transfer.batchId, batch.id),
              status ? eq(transfer.status, status) : undefined,
            ),
          ),
      );
    return and(
      eq(batch.status, 'POSTED'),
      stage === 'NOT_SENT'
        ? sql`NOT ${having()}`
        : having(
            {
              WAITING: 'PENDING',
              ACCEPTED: 'ACCEPTED',
              ACCEPTED_WITH_DIFFERENCE: 'ACCEPTED_WITH_DISCREPANCY',
            }[stage],
          ),
    );
  }

  /** A batch number, or the name of something it made. */
  private matches(tx: TenantTx, search: string | undefined): SQL | undefined {
    if (!search?.trim()) return undefined;
    const pattern = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
    const batch = schema.productionBatches;
    const output = schema.productionBatchOutputs;
    return or(
      ilike(batch.number, pattern),
      exists(
        tx
          .select({ id: output.id })
          .from(output)
          .innerJoin(
            schema.catalogItems,
            eq(schema.catalogItems.id, output.itemId),
          )
          .where(
            and(
              eq(output.tenantId, batch.tenantId),
              eq(output.batchId, batch.id),
              ilike(schema.catalogItems.name, pattern),
            ),
          ),
      ),
    );
  }

  /** What was made and wasted, added up from the batches themselves. */
  summary(
    actor: ActorContext,
    query: BatchSummaryQueryDto,
  ): Promise<ProductionSummaryDto> {
    const batch = schema.productionBatches;
    const item = schema.catalogItems;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const counted = and(
        eq(batch.tenantId, actor.tenantId),
        eq(batch.status, 'POSTED'),
        this.locations.scope(actor, batch.branchId, batch.departmentId),
        query.departmentId
          ? eq(batch.departmentId, query.departmentId)
          : undefined,
        query.from ? gte(batch.createdAt, new Date(query.from)) : undefined,
      );
      const output = schema.productionBatchOutputs;
      const waste = schema.productionBatchWaste;
      const products = await tx
        .select({
          itemId: item.id,
          itemName: item.name,
          uom: item.uom,
          made: sql<string>`SUM(${output.quantity})::numeric(19,4)::text`,
          expected: sql<
            string | null
          >`SUM(${output.expectedQuantity})::numeric(19,4)::text`,
          difference: sql<
            string | null
          >`SUM(${output.yieldVariance})::numeric(19,4)::text`,
        })
        .from(output)
        .innerJoin(batch, eq(batch.id, output.batchId))
        .innerJoin(item, eq(item.id, output.itemId))
        .where(counted)
        .groupBy(item.id)
        .orderBy(asc(item.name));
      const wasted = await tx
        .select({
          itemId: item.id,
          itemName: item.name,
          uom: item.uom,
          quantity: sql<string>`SUM(${waste.quantity})::numeric(19,4)::text`,
        })
        .from(waste)
        .innerJoin(batch, eq(batch.id, waste.batchId))
        .innerJoin(item, eq(item.id, waste.itemId))
        .where(counted)
        .groupBy(item.id)
        .orderBy(asc(item.name));
      const [numbers] = await tx
        .select({
          batches: count(),
          sent: count(schema.stockTransfers.id),
        })
        .from(batch)
        .leftJoin(
          schema.stockTransfers,
          eq(schema.stockTransfers.batchId, batch.id),
        )
        .where(counted);
      return {
        batches: Number(numbers?.batches ?? 0),
        sent: Number(numbers?.sent ?? 0),
        products,
        waste: wasted,
      };
    });
  }

  /** What a production supervisor may choose from: names and quantities, never prices. */
  options(actor: ActorContext): Promise<ProductionOptionsDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const items = await tx
        .select({
          id: schema.catalogItems.id,
          name: schema.catalogItems.name,
          uom: schema.catalogItems.uom,
          type: schema.catalogItems.itemType,
          reorderLevel: schema.catalogItems.reorderLevel,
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
      const materials = items
        .filter((i) => i.type === 'RAW_MATERIAL')
        .map(({ id, name, uom, reorderLevel }) => ({
          id,
          name,
          uom,
          reorderLevel,
        }));
      const stores = ofType('STORE');
      const stock =
        materials.length && stores.length
          ? await tx
              .select({
                departmentId: schema.inventoryBalances.departmentId,
                itemId: schema.inventoryBalances.itemId,
                quantity: schema.inventoryBalances.quantity,
              })
              .from(schema.inventoryBalances)
              .where(
                and(
                  eq(schema.inventoryBalances.tenantId, actor.tenantId),
                  inArray(
                    schema.inventoryBalances.departmentId,
                    stores.map((s) => s.id),
                  ),
                  inArray(
                    schema.inventoryBalances.itemId,
                    materials.map((m) => m.id),
                  ),
                ),
              )
          : [];
      return {
        materials,
        products: itemsOfType('FINISHED_GOOD'),
        stores,
        dispatch: ofType('DISPATCH'),
        stock,
      };
    });
  }

  private async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
    lock = false,
  ): Promise<BatchRow> {
    const query = tx
      .select()
      .from(schema.productionBatches)
      .where(
        and(
          eq(schema.productionBatches.tenantId, actor.tenantId),
          eq(schema.productionBatches.id, id),
        ),
      );
    const [batch] = lock ? await query.for('update') : await query;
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
    const transfers = await this.transfersOf(tx, tenantId, ids);
    const accepted = transfers.length
      ? await tx
          .select()
          .from(schema.stockTransferLines)
          .where(
            and(
              eq(schema.stockTransferLines.tenantId, tenantId),
              inArray(
                schema.stockTransferLines.transferId,
                transfers.map((t) => t.id),
              ),
            ),
          )
      : [];
    const items = await tx
      .select({
        id: schema.catalogItems.id,
        name: schema.catalogItems.name,
        uom: schema.catalogItems.uom,
      })
      .from(schema.catalogItems)
      .where(
        and(
          eq(schema.catalogItems.tenantId, tenantId),
          inArray(schema.catalogItems.id, [
            ...new Set(
              [...materials, ...outputs, ...waste].map((l) => l.itemId),
            ),
          ]),
        ),
      );
    const people = await tx
      .select({
        id: schema.tenantMemberships.id,
        name: schema.tenantMemberships.displayName,
      })
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.tenantId, tenantId),
          inArray(schema.tenantMemberships.id, [
            ...new Set([
              ...batches.map((b) => b.createdByMembershipId),
              ...transfers.flatMap((t) => t.sentByMembershipId ?? []),
            ]),
          ]),
        ),
      );
    const nameOf = (id: string) =>
      people.find((p) => p.id === id)?.name ?? 'Staff';
    const itemOf = (itemId: string) => {
      const item = items.find((i) => i.id === itemId)!;
      return { itemId, itemName: item.name, uom: item.uom };
    };

    return batches.map((batch) => {
      const transfer = transfers.find((t) => t.batchId === batch.id);
      const mine = <T extends { batchId: string }>(rows: T[]) =>
        rows.filter((r) => r.batchId === batch.id);
      return {
        ...omit(batch, 'tenantId', 'reversedAt', 'reversedByMembershipId'),
        status: batch.status as ProductionBatchDto['status'],
        createdByName: nameOf(batch.createdByMembershipId),
        createdAt: batch.createdAt.toISOString(),
        transfer: transfer
          ? {
              id: transfer.id,
              number: transfer.number,
              status: transfer.status as TransferStatus,
              sentAt: transfer.createdAt.toISOString(),
              sentByName: nameOf(
                transfer.sentByMembershipId ?? batch.createdByMembershipId,
              ),
            }
          : null,
        materials: mine(materials).map((m) => ({
          ...itemOf(m.itemId),
          quantity: m.quantity,
          expectedLeft: m.expectedLeft,
          countedLeft: m.countedLeft,
        })),
        outputs: mine(outputs).map((o) => ({
          ...itemOf(o.itemId),
          quantity: o.quantity,
          expectedQuantity: o.expectedQuantity,
          yieldVariance: o.yieldVariance,
          yieldVariancePercent: o.yieldVariancePercent,
          acceptedQuantity:
            accepted.find(
              (l) => l.transferId === transfer?.id && l.itemId === o.itemId,
            )?.acceptedQuantity ?? null,
        })),
        waste: mine(waste).map((w) => ({
          ...itemOf(w.itemId),
          quantity: w.quantity,
          reason: w.reason as ProductionBatchDto['waste'][number]['reason'],
          note: w.note,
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
