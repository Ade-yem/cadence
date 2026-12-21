import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type OffsetPage,
  type PurchaseOrderDto,
  type PurchaseOrderReceiptSummaryDto,
} from '@repo/shared';
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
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
import { DocumentNumberService } from '../ledger/document-number.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import {
  fromScaled,
  parseAmount,
  parseQuantity,
  toScaled,
} from '../ledger/money.js';
import type {
  CancelPurchaseOrderDto,
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
} from './purchase-orders.dto.js';
import { computePurchaseOrderStatus } from './purchase-orders.rules.js';

type PoRow = typeof schema.purchaseOrders.$inferSelect;
type PoLineRow = typeof schema.purchaseOrderLines.$inferSelect;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

/** Purchase orders for Store: create, list, detail, cancel, and receipt status tracking. */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreatePurchaseOrderDto,
    idempotencyKey: string | undefined,
  ): Promise<PurchaseOrderDto> {
    if (new Set(dto.lines.map((l) => l.itemId)).size !== dto.lines.length)
      throw invalid('Each item may appear only once on a purchase order.');

    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'purchase_order:create',
        path: '/procurement/purchase-orders',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          'STORE',
        );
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
            throw invalid('Purchase orders take active raw materials only.');
          return {
            itemId: item.id,
            quantity: fromScaled(parseQuantity(line.quantity, item.uom)),
            expectedUnitCost: fromScaled(
              parseAmount(line.expectedUnitCost, { allowZero: true }),
            ),
          };
        });

        const [po] = await tx
          .insert(schema.purchaseOrders)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            supplierId: dto.supplierId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'PO',
            ),
            status: 'OPEN',
            expectedOn: dto.expectedOn ?? null,
            notes: dto.notes || null,
            currency: await tenantCurrency(
              tx as unknown as Database,
              actor.tenantId,
            ),
            createdByMembershipId: actor.membershipId,
          })
          .returning();

        const savedLines = await tx
          .insert(schema.purchaseOrderLines)
          .values(
            lines.map((l) => ({
              tenantId: actor.tenantId,
              purchaseOrderId: po!.id,
              itemId: l.itemId,
              quantity: l.quantity,
              expectedUnitCost: l.expectedUnitCost,
            })),
          )
          .returning();

        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'purchase_order:create',
          subjectType: 'purchase_order',
          subjectId: po!.id,
          requestId: actor.requestId,
          summary: { number: po!.number, lineCount: savedLines.length },
        });

        return this.toDto(po!, savedLines, new Map());
      },
    );
  }

  list(
    actor: ActorContext,
    query: ListPurchaseOrdersQueryDto,
  ): Promise<OffsetPage<PurchaseOrderDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.purchaseOrders;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const conditions: (SQL | undefined)[] = [
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        this.departmentScope(actor),
        query.status ? eq(table.status, query.status) : undefined,
        query.supplierId ? eq(table.supplierId, query.supplierId) : undefined,
        query.departmentId
          ? eq(table.departmentId, query.departmentId)
          : undefined,
        query.search
          ? or(
              ilike(table.number, `%${query.search}%`),
              inArray(
                table.supplierId,
                tx
                  .select({ id: schema.suppliers.id })
                  .from(schema.suppliers)
                  .where(
                    and(
                      eq(schema.suppliers.tenantId, actor.tenantId),
                      ilike(schema.suppliers.name, `%${query.search}%`),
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
        async () => {
          const [row] = await tx
            .select({ value: count() })
            .from(table)
            .where(where);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );

      if (!page.data.length) return { page: page.page, data: [] };

      const poIds = page.data.map((p) => p.id);
      const lines = await tx
        .select()
        .from(schema.purchaseOrderLines)
        .where(
          and(
            eq(schema.purchaseOrderLines.tenantId, actor.tenantId),
            inArray(schema.purchaseOrderLines.purchaseOrderId, poIds),
          ),
        );
      const receivedByPo = await this.receivedMap(tx, actor.tenantId, poIds);

      return {
        page: page.page,
        data: page.data.map((po) =>
          this.toDto(
            po,
            lines.filter((l) => l.purchaseOrderId === po.id),
            receivedByPo.get(po.id) ?? new Map(),
          ),
        ),
      };
    });
  }

  get(actor: ActorContext, id: string): Promise<PurchaseOrderDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const po = await this.find(tx, actor, id);
      const lines = await tx
        .select()
        .from(schema.purchaseOrderLines)
        .where(
          and(
            eq(schema.purchaseOrderLines.tenantId, actor.tenantId),
            eq(schema.purchaseOrderLines.purchaseOrderId, id),
          ),
        );
      const receivedByPo = await this.receivedMap(tx, actor.tenantId, [id]);
      const receiptRows = await tx
        .select()
        .from(schema.procurementReceipts)
        .where(
          and(
            eq(schema.procurementReceipts.tenantId, actor.tenantId),
            eq(schema.procurementReceipts.purchaseOrderId, id),
          ),
        )
        .orderBy(desc(schema.procurementReceipts.createdAt));

      const receipts: PurchaseOrderReceiptSummaryDto[] = receiptRows.map(
        (r) => ({
          id: r.id,
          number: r.number,
          receivedOn: r.receivedOn,
          status: r.status as PurchaseOrderReceiptSummaryDto['status'],
          totalAmount: r.totalAmount,
          currency: r.currency,
        }),
      );

      return {
        ...this.toDto(po, lines, receivedByPo.get(id) ?? new Map()),
        receipts,
      };
    });
  }

  cancel(
    actor: ActorContext,
    id: string,
    dto: CancelPurchaseOrderDto,
    idempotencyKey: string | undefined,
  ): Promise<PurchaseOrderDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'purchase_order:cancel',
        path: `/procurement/purchase-orders/${id}/cancel`,
        body: dto,
      },
      async (tx) => {
        const po = await this.find(tx, actor, id, true);
        if (po.version !== dto.expectedVersion) {
          throw new ConflictException({
            code: ERROR_CODES.STALE_VERSION,
            message: 'This purchase order changed. Reload and try again.',
          });
        }
        const [receiptCountRow] = await tx
          .select({ value: count() })
          .from(schema.procurementReceipts)
          .where(
            and(
              eq(schema.procurementReceipts.tenantId, actor.tenantId),
              eq(schema.procurementReceipts.purchaseOrderId, id),
              eq(schema.procurementReceipts.status, 'POSTED'),
              isNull(schema.procurementReceipts.reversesReceiptId),
            ),
          );
        if (Number(receiptCountRow?.value ?? 0) > 0) {
          throw new ConflictException({
            code: ERROR_CODES.PO_HAS_RECEIPTS,
            message:
              'A purchase order with posted deliveries cannot be cancelled.',
          });
        }
        if (po.status !== 'OPEN') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'Only an open purchase order can be cancelled.',
          });
        }

        const [updated] = await tx
          .update(schema.purchaseOrders)
          .set({
            status: 'CANCELLED',
            cancelReason: dto.reason,
            cancelledAt: new Date(),
            cancelledByMembershipId: actor.membershipId,
            version: po.version + 1,
          })
          .where(eq(schema.purchaseOrders.id, id))
          .returning();

        const lines = await tx
          .select()
          .from(schema.purchaseOrderLines)
          .where(
            and(
              eq(schema.purchaseOrderLines.tenantId, actor.tenantId),
              eq(schema.purchaseOrderLines.purchaseOrderId, id),
            ),
          );

        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'purchase_order:cancel',
          subjectType: 'purchase_order',
          subjectId: id,
          requestId: actor.requestId,
          summary: { number: po.number, reason: dto.reason },
        });

        return this.toDto(updated!, lines, new Map());
      },
    );
  }

  /**
   * Validates an incoming receipt against a locked PO inside the receipt's
   * database transaction: checks scope, status, item membership, and no over-receipt.
   */
  async assertReceivable(
    tx: TenantTx,
    actor: ActorContext,
    poId: string,
    supplierId: string,
    departmentId: string,
    incomingLines: readonly { itemId: string; quantity: string }[],
  ): Promise<void> {
    const po = await this.find(tx, actor, poId, true);
    if (po.departmentId !== departmentId || po.supplierId !== supplierId) {
      throw invalid(
        'Delivery supplier and department must match the purchase order.',
      );
    }
    if (po.status === 'RECEIVED' || po.status === 'CANCELLED') {
      throw new ConflictException({
        code: ERROR_CODES.PO_CLOSED,
        message: 'This purchase order is already closed.',
      });
    }

    const poLines = await tx
      .select()
      .from(schema.purchaseOrderLines)
      .where(
        and(
          eq(schema.purchaseOrderLines.tenantId, actor.tenantId),
          eq(schema.purchaseOrderLines.purchaseOrderId, poId),
        ),
      );
    const receivedByPo = await this.receivedMap(tx, actor.tenantId, [poId]);
    const received = receivedByPo.get(poId) ?? new Map<string, bigint>();

    for (const line of incomingLines) {
      const poLine = poLines.find((l) => l.itemId === line.itemId);
      if (!poLine) {
        throw new UnprocessableEntityException({
          code: ERROR_CODES.PO_LINE_MISMATCH,
          message: 'All delivered materials must be on the purchase order.',
        });
      }
      const already = received.get(line.itemId) ?? 0n;
      const incoming = toScaled(line.quantity);
      const ordered = toScaled(poLine.quantity);
      if (already + incoming > ordered) {
        throw new UnprocessableEntityException({
          code: ERROR_CODES.PO_OVER_RECEIPT,
          message:
            'Delivered quantity exceeds the remaining quantity on the purchase order.',
        });
      }
    }
  }

  /**
   * Recomputes the PO status from all non-reversed posted receipts inside the
   * caller's transaction (after receipt post or reversal).
   */
  async recalculateStatus(
    tx: TenantTx,
    tenantId: string,
    poId: string,
  ): Promise<void> {
    const [po] = await tx
      .select()
      .from(schema.purchaseOrders)
      .where(
        and(
          eq(schema.purchaseOrders.tenantId, tenantId),
          eq(schema.purchaseOrders.id, poId),
        ),
      )
      .for('update');
    if (!po || po.status === 'CANCELLED') return;

    const poLines = await tx
      .select()
      .from(schema.purchaseOrderLines)
      .where(
        and(
          eq(schema.purchaseOrderLines.tenantId, tenantId),
          eq(schema.purchaseOrderLines.purchaseOrderId, poId),
        ),
      );
    const receivedByPo = await this.receivedMap(tx, tenantId, [poId]);
    const received = receivedByPo.get(poId) ?? new Map<string, bigint>();

    const nextStatus = computePurchaseOrderStatus(
      poLines.map((l) => ({
        orderedQuantity: l.quantity,
        receivedQuantity: fromScaled(received.get(l.itemId) ?? 0n),
      })),
    );
    await tx
      .update(schema.purchaseOrders)
      .set({ status: nextStatus, version: po.version + 1 })
      .where(eq(schema.purchaseOrders.id, poId));
  }

  private async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
    lock = false,
  ): Promise<PoRow> {
    const query = tx
      .select()
      .from(schema.purchaseOrders)
      .where(
        and(
          eq(schema.purchaseOrders.tenantId, actor.tenantId),
          eq(schema.purchaseOrders.id, id),
          this.locations.scope(
            actor,
            schema.purchaseOrders.branchId,
            schema.purchaseOrders.departmentId,
          ),
          this.departmentScope(actor),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    if (!row) {
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Purchase order not found.',
      });
    }
    return row;
  }

  private departmentScope(actor: ActorContext): SQL | undefined {
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) return undefined;
    return actor.departmentIds.length
      ? inArray(schema.purchaseOrders.departmentId, [...actor.departmentIds])
      : sql`false`;
  }

  private async receivedMap(
    tx: TenantTx,
    tenantId: string,
    poIds: string[],
  ): Promise<Map<string, Map<string, bigint>>> {
    const result = new Map<string, Map<string, bigint>>();
    if (!poIds.length) return result;
    const rows = await tx
      .select({
        poId: schema.procurementReceipts.purchaseOrderId,
        itemId: schema.procurementReceiptLines.itemId,
        total: sql<string>`COALESCE(SUM(${schema.procurementReceiptLines.quantity}), 0)`,
      })
      .from(schema.procurementReceiptLines)
      .innerJoin(
        schema.procurementReceipts,
        and(
          eq(
            schema.procurementReceipts.tenantId,
            schema.procurementReceiptLines.tenantId,
          ),
          eq(
            schema.procurementReceipts.id,
            schema.procurementReceiptLines.receiptId,
          ),
        ),
      )
      .where(
        and(
          eq(schema.procurementReceipts.tenantId, tenantId),
          inArray(schema.procurementReceipts.purchaseOrderId, poIds),
          eq(schema.procurementReceipts.status, 'POSTED'),
          isNull(schema.procurementReceipts.reversesReceiptId),
        ),
      )
      .groupBy(
        schema.procurementReceipts.purchaseOrderId,
        schema.procurementReceiptLines.itemId,
      );

    for (const row of rows) {
      if (!row.poId) continue;
      let byItem = result.get(row.poId);
      if (!byItem) {
        byItem = new Map();
        result.set(row.poId, byItem);
      }
      byItem.set(row.itemId, toScaled(row.total));
    }
    return result;
  }

  private toDto(
    po: PoRow,
    lines: PoLineRow[],
    receivedByItem: Map<string, bigint>,
  ): PurchaseOrderDto {
    return {
      id: po.id,
      number: po.number,
      branchId: po.branchId,
      departmentId: po.departmentId,
      supplierId: po.supplierId,
      status: po.status as PurchaseOrderDto['status'],
      expectedOn: po.expectedOn,
      notes: po.notes,
      currency: po.currency,
      cancelReason: po.cancelReason,
      cancelledAt: po.cancelledAt ? po.cancelledAt.toISOString() : null,
      cancelledByMembershipId: po.cancelledByMembershipId,
      version: po.version,
      createdByMembershipId: po.createdByMembershipId,
      createdAt: po.createdAt.toISOString(),
      lines: lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        orderedQuantity: l.quantity,
        receivedQuantity: fromScaled(receivedByItem.get(l.itemId) ?? 0n),
        expectedUnitCost: l.expectedUnitCost,
      })),
    };
  }
}
