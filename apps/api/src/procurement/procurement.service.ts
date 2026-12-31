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
  type ProcurementReceiptDto,
} from '@repo/shared';
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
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
import {
  fromScaled,
  multiply,
  parseAmount,
  parseQuantity,
  toScaled,
} from '../ledger/money.js';
import type {
  CreateReceiptDto,
  ListReceiptsQueryDto,
} from './procurement.dto.js';
import { loadNames } from './names.js';
import { PurchaseOrdersService } from './purchase-orders.service.js';
import { liveShiftId } from '../shifts/live-shift.js';

const SOURCE = 'procurement_receipt';
type ReceiptRow = typeof schema.procurementReceipts.$inferSelect;
type LineRow = typeof schema.procurementReceiptLines.$inferSelect;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

type Bare = Omit<
  ProcurementReceiptDto,
  'supplierName' | 'createdByName' | 'purchaseOrderNumber' | 'lines'
> & {
  lines: Omit<ProcurementReceiptDto['lines'][number], 'itemName' | 'uom'>[];
};

function toDto(receipt: ReceiptRow, lines: LineRow[]): Bare {
  return {
    id: receipt.id,
    number: receipt.number,
    branchId: receipt.branchId,
    departmentId: receipt.departmentId,
    supplierId: receipt.supplierId,
    supplierReference: receipt.supplierReference,
    receivedOn: receipt.receivedOn,
    status: receipt.status as ProcurementReceiptDto['status'],
    totalAmount: receipt.totalAmount,
    currency: receipt.currency,
    notes: receipt.notes,
    reversesReceiptId: receipt.reversesReceiptId,
    reversalReason: receipt.reversalReason,
    purchaseOrderId: receipt.purchaseOrderId,
    shiftId: receipt.shiftId,
    createdByMembershipId: receipt.createdByMembershipId,
    createdAt: receipt.createdAt.toISOString(),
    lines: lines.map(({ id, itemId, quantity, unitCost, lineTotal }) => ({
      id,
      itemId,
      quantity,
      unitCost,
      lineTotal,
    })),
  };
}

/** Raw-material receipts: header, lines, stock movements and audit posted together. */
@Injectable()
export class ProcurementService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
    private readonly purchaseOrders: PurchaseOrdersService,
    @Optional() private readonly capabilities?: CapabilityService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreateReceiptDto,
    idempotencyKey: string | undefined,
  ) {
    if (new Set(dto.lines.map((l) => l.itemId)).size !== dto.lines.length)
      throw invalid('Each item may appear only once on a receipt.');

    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'procurement_receipt:create',
        path: '/procurement/receipts',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          'STORE',
        );
        if (this.capabilities) {
          await this.capabilities.assert(
            tx,
            actor,
            location.departmentId,
            'purchasing',
          );
        }
        const [supplier] = await tx
          .select({ status: schema.suppliers.status })
          .from(schema.suppliers)
          .where(
            and(
              eq(schema.suppliers.tenantId, actor.tenantId),
              eq(schema.suppliers.id, dto.supplierId),
            ),
          );
        if (supplier?.status !== 'ACTIVE')
          throw invalid('Choose an active supplier.');

        if (dto.purchaseOrderId) {
          await this.purchaseOrders.assertReceivable(
            tx,
            actor,
            dto.purchaseOrderId,
            dto.supplierId,
            dto.departmentId,
            dto.lines,
          );
        }

        const items = await tx
          .select()
          .from(schema.catalogItems)
          .where(
            and(
              eq(schema.catalogItems.tenantId, actor.tenantId),
              inArray(
                schema.catalogItems.id,
                dto.lines.map((l) => l.itemId),
              ),
            ),
          );
        const lines = dto.lines.map((line) => {
          const item = items.find((i) => i.id === line.itemId);
          if (
            !item ||
            item.status !== 'ACTIVE' ||
            item.itemType !== 'RAW_MATERIAL'
          )
            throw invalid('Receipts take active raw materials only.');
          const quantity = parseQuantity(line.quantity, item.uom);
          const unitCost = parseAmount(line.unitCost, { allowZero: true });
          return {
            itemId: item.id,
            uom: item.uom,
            quantity: fromScaled(quantity),
            unitCost: fromScaled(unitCost),
            total: multiply(quantity, unitCost),
          };
        });

        const [receipt] = await tx
          .insert(schema.procurementReceipts)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            supplierId: dto.supplierId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'RCV',
            ),
            supplierReference: dto.supplierReference,
            receivedOn: dto.receivedOn,
            totalAmount: fromScaled(
              lines.reduce((sum, l) => sum + l.total, 0n),
            ),
            currency: await tenantCurrency(
              tx as unknown as Database,
              actor.tenantId,
            ),
            notes: dto.notes || null,
            purchaseOrderId: dto.purchaseOrderId ?? null,
            shiftId: await liveShiftId(
              tx,
              actor.tenantId,
              location.departmentId,
            ),
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        const saved = await tx
          .insert(schema.procurementReceiptLines)
          .values(
            lines.map((l) => ({
              tenantId: actor.tenantId,
              receiptId: receipt!.id,
              itemId: l.itemId,
              quantity: l.quantity,
              unitCost: l.unitCost,
              lineTotal: fromScaled(l.total),
            })),
          )
          .returning();

        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: saved.map((line) => ({
            branchId: location.branchId,
            departmentId: location.departmentId,
            itemId: line.itemId,
            uom: lines.find((l) => l.itemId === line.itemId)!.uom,
            delta: line.quantity,
            movementType: 'PROCUREMENT_RECEIPT' as const,
            sourceType: SOURCE,
            sourceId: receipt!.id,
            sourceLineId: line.id,
          })),
        });
        if (dto.purchaseOrderId) {
          await this.purchaseOrders.recalculateStatus(
            tx,
            actor.tenantId,
            dto.purchaseOrderId,
          );
        }
        await this.log(actor, 'procurement_receipt:create', receipt!.id, {
          number: receipt!.number,
          lineCount: saved.length,
        });
        return (
          await this.named(tx, actor.tenantId, [toDto(receipt!, saved)])
        )[0]!;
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
        operation: 'procurement_receipt:reverse',
        path: `/procurement/receipts/${id}/reverse`,
        body: { reason },
      },
      async (tx) => {
        const original = await this.find(tx, actor, id, true);
        if (original.status !== 'POSTED' || original.reversesReceiptId)
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'This receipt cannot be reversed.',
          });
        const originalLines = await this.linesOf(tx, actor.tenantId, [id]);

        const [reversal] = await tx
          .insert(schema.procurementReceipts)
          .values({
            tenantId: actor.tenantId,
            branchId: original.branchId,
            departmentId: original.departmentId,
            supplierId: original.supplierId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              original.branchId,
              'RCV',
            ),
            supplierReference: original.supplierReference,
            receivedOn: original.receivedOn,
            totalAmount: fromScaled(-toScaled(original.totalAmount)),
            currency: original.currency,
            reversesReceiptId: original.id,
            reversalReason: reason,
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        const lines = await tx
          .insert(schema.procurementReceiptLines)
          .values(
            originalLines.map((l) => ({
              tenantId: actor.tenantId,
              receiptId: reversal!.id,
              itemId: l.itemId,
              quantity: fromScaled(-toScaled(l.quantity)),
              unitCost: l.unitCost,
              lineTotal: fromScaled(-toScaled(l.lineTotal)),
            })),
          )
          .returning();

        const posted = await this.ledger.movementsOf(
          tx,
          actor.tenantId,
          SOURCE,
          id,
          ['PROCUREMENT_RECEIPT'],
        );
        const movements: MovementInput[] = posted.map((m) => ({
          branchId: m.branchId,
          departmentId: m.departmentId,
          itemId: m.itemId,
          uom: m.uom,
          delta: fromScaled(-toScaled(m.quantityDelta)),
          movementType: 'PROCUREMENT_REVERSAL',
          sourceType: SOURCE,
          sourceId: reversal!.id,
          sourceLineId: lines.find((l) => l.itemId === m.itemId)!.id,
          reversesMovementId: m.id,
        }));
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements,
        });
        await tx
          .update(schema.procurementReceipts)
          .set({ status: 'REVERSED' })
          .where(eq(schema.procurementReceipts.id, id));
        if (original.purchaseOrderId) {
          await this.purchaseOrders.recalculateStatus(
            tx,
            actor.tenantId,
            original.purchaseOrderId,
          );
        }
        await this.log(actor, 'procurement_receipt:reverse', reversal!.id, {
          number: reversal!.number,
          reversedNumber: original.number,
        });
        return (
          await this.named(tx, actor.tenantId, [toDto(reversal!, lines)])
        )[0]!;
      },
    );
  }

  get(actor: ActorContext, id: string): Promise<ProcurementReceiptDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const receipt = await this.find(tx, actor, id);
      const lines = await this.linesOf(tx, actor.tenantId, [id]);
      return (
        await this.named(tx, actor.tenantId, [toDto(receipt, lines)])
      )[0]!;
    });
  }

  list(
    actor: ActorContext,
    query: ListReceiptsQueryDto,
  ): Promise<OffsetPage<ProcurementReceiptDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.procurementReceipts;
    const pattern =
      query.search && `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const conditions: (SQL | undefined)[] = [
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        query.supplierId ? eq(table.supplierId, query.supplierId) : undefined,
        query.departmentId
          ? eq(table.departmentId, query.departmentId)
          : undefined,
        query.from ? gte(table.receivedOn, query.from) : undefined,
        query.to ? lte(table.receivedOn, query.to) : undefined,
        query.deliveriesOnly ? isNull(table.reversesReceiptId) : undefined,
        pattern
          ? or(
              ilike(table.number, pattern),
              ilike(table.supplierReference, pattern),
              inArray(
                table.supplierId,
                tx
                  .select({ id: schema.suppliers.id })
                  .from(schema.suppliers)
                  .where(
                    and(
                      eq(schema.suppliers.tenantId, actor.tenantId),
                      ilike(schema.suppliers.name, pattern),
                    ),
                  ),
              ),
            )
          : undefined,
      ];
      const where = and(...conditions);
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
      const lines = await this.linesOf(
        tx,
        actor.tenantId,
        page.data.map((r) => r.id),
      );
      return {
        page: page.page,
        data: await this.named(
          tx,
          actor.tenantId,
          page.data.map((r) =>
            toDto(
              r,
              lines.filter((l) => l.receiptId === r.id),
            ),
          ),
        ),
      };
    });
  }

  private async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
    lock = false,
  ) {
    const query = tx
      .select()
      .from(schema.procurementReceipts)
      .where(
        and(
          eq(schema.procurementReceipts.tenantId, actor.tenantId),
          eq(schema.procurementReceipts.id, id),
        ),
      );
    const [receipt] = await (lock ? query.for('update') : query);
    if (!receipt)
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Receipt not found.',
      });
    this.locations.assertInScope(actor, receipt.departmentId, receipt.branchId);
    return receipt;
  }

  private async named(
    tx: TenantTx,
    tenantId: string,
    receipts: Bare[],
  ): Promise<ProcurementReceiptDto[]> {
    const names = await loadNames(tx, tenantId, {
      suppliers: receipts.map((r) => r.supplierId),
      members: receipts.map((r) => r.createdByMembershipId),
      items: receipts.flatMap((r) => r.lines.map((l) => l.itemId)),
    });
    const orderIds = receipts.flatMap((r) => r.purchaseOrderId ?? []);
    const orders = orderIds.length
      ? await tx
          .select({
            id: schema.purchaseOrders.id,
            number: schema.purchaseOrders.number,
          })
          .from(schema.purchaseOrders)
          .where(
            and(
              eq(schema.purchaseOrders.tenantId, tenantId),
              inArray(schema.purchaseOrders.id, orderIds),
            ),
          )
      : [];
    return receipts.map((r) => ({
      ...r,
      supplierName: names.supplier(r.supplierId),
      createdByName: names.member(r.createdByMembershipId),
      purchaseOrderNumber:
        orders.find((o) => o.id === r.purchaseOrderId)?.number ?? null,
      lines: r.lines.map((l) => ({ ...l, ...names.item(l.itemId) })),
    }));
  }

  private async linesOf(tx: TenantTx, tenantId: string, receiptIds: string[]) {
    if (receiptIds.length === 0) return [];
    return tx
      .select()
      .from(schema.procurementReceiptLines)
      .where(
        and(
          eq(schema.procurementReceiptLines.tenantId, tenantId),
          inArray(schema.procurementReceiptLines.receiptId, receiptIds),
        ),
      );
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
