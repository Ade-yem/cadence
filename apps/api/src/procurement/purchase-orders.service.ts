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
  type PurchasingSummaryDto,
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
import { extractRows } from '../database/database.types.js';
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
  multiply,
  parseAmount,
  parseQuantity,
  toScaled,
} from '../ledger/money.js';
import type {
  CancelPurchaseOrderDto,
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  PurchasingSummaryQueryDto,
} from './purchase-orders.dto.js';
import { loadNames } from './names.js';
import { computePurchaseOrderStatus } from './purchase-orders.rules.js';

type PoRow = typeof schema.purchaseOrders.$inferSelect;
type PoLineRow = typeof schema.purchaseOrderLines.$inferSelect;

type Bare = Omit<
  PurchaseOrderDto,
  'supplierName' | 'createdByName' | 'totalAmount' | 'lines'
> & {
  lines: Omit<PurchaseOrderDto['lines'][number], 'itemName' | 'uom'>[];
};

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

        return (
          await this.named(tx, actor.tenantId, [
            this.toDto(po!, savedLines, new Map()),
          ])
        )[0]!;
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
        data: await this.named(
          tx,
          actor.tenantId,
          page.data.map((po) =>
            this.toDto(
              po,
              lines.filter((l) => l.purchaseOrderId === po.id),
              receivedByPo.get(po.id) ?? new Map(),
            ),
          ),
        ),
      };
    });
  }

  /** Totals since a date, and what suppliers still owe from every order. */
  summary(
    actor: ActorContext,
    query: PurchasingSummaryQueryDto,
  ): Promise<PurchasingSummaryDto> {
    const { purchaseOrders: po, procurementReceipts: receipt } = schema;
    const since = sql`${query.from}::timestamptz`;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const orderScope = and(
        eq(po.tenantId, actor.tenantId),
        this.locations.scope(actor, po.branchId, po.departmentId),
      );
      const ids = tx.select({ id: po.id }).from(po).where(orderScope);
      const [ordered] = extractRows<{ count: string; amount: string }>(
        await tx.execute(sql`
          SELECT count(DISTINCT o.id) AS count,
                 COALESCE(SUM(round(l.quantity * l.expected_unit_cost, 4)), 0)::numeric(19,4)::text AS amount
            FROM public.purchase_orders o
            JOIN public.purchase_order_lines l ON l.tenant_id = o.tenant_id AND l.purchase_order_id = o.id
           WHERE o.tenant_id = ${actor.tenantId}::uuid AND o.id IN ${ids}
             AND o.status <> 'CANCELLED' AND o.created_at >= ${since}`),
      );
      const [delivered] = await tx
        .select({
          count: count(),
          amount: sql<string>`COALESCE(SUM(${receipt.totalAmount}), 0)::numeric(19,4)::text`,
        })
        .from(receipt)
        .where(
          and(
            eq(receipt.tenantId, actor.tenantId),
            this.locations.scope(actor, receipt.branchId, receipt.departmentId),
            eq(receipt.status, 'POSTED'),
            isNull(receipt.reversesReceiptId),
            sql`${receipt.createdAt} >= ${since}`,
          ),
        );
      const toCome = extractRows<{
        id: string;
        number: string;
        supplier: string;
        item_id: string;
        item: string;
        uom: string;
        left: string;
        amount: string;
        expected_on: string | null;
      }>(
        await tx.execute(sql`
          SELECT * FROM (
            SELECT o.id, o.number, s.name AS supplier, i.id AS item_id, i.name AS item, i.uom,
                   o.expected_on::text AS expected_on, o.created_at,
                   (l.quantity - COALESCE(got.quantity, 0))::numeric(19,4)::text AS left,
                   round((l.quantity - COALESCE(got.quantity, 0)) * l.expected_unit_cost, 4)::text AS amount
              FROM public.purchase_orders o
              JOIN public.purchase_order_lines l ON l.tenant_id = o.tenant_id AND l.purchase_order_id = o.id
              JOIN public.suppliers s ON s.tenant_id = o.tenant_id AND s.id = o.supplier_id
              JOIN public.catalog_items i ON i.tenant_id = o.tenant_id AND i.id = l.item_id
              LEFT JOIN LATERAL (
                SELECT SUM(rl.quantity) AS quantity
                  FROM public.procurement_receipts r
                  JOIN public.procurement_receipt_lines rl ON rl.tenant_id = r.tenant_id AND rl.receipt_id = r.id
                 WHERE r.tenant_id = o.tenant_id AND r.purchase_order_id = o.id AND rl.item_id = l.item_id
                   AND r.status = 'POSTED' AND r.reverses_receipt_id IS NULL) got ON TRUE
             WHERE o.tenant_id = ${actor.tenantId}::uuid AND o.id IN ${ids}
               AND o.status IN ('OPEN', 'PARTIALLY_RECEIVED')) due
           WHERE due.left::numeric > 0
           ORDER BY due.expected_on NULLS LAST, due.created_at, due.item`),
      );
      return {
        currency: await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        ),
        ordered: { count: Number(ordered!.count), amount: ordered!.amount },
        delivered: {
          count: Number(delivered!.count),
          amount: delivered!.amount,
        },
        outstanding: {
          count: new Set(toCome.map((row) => row.id)).size,
          amount: fromScaled(
            toCome.reduce((sum, row) => sum + toScaled(row.amount), 0n),
          ),
        },
        toCome: toCome.slice(0, 50).map((row) => ({
          purchaseOrderId: row.id,
          number: row.number,
          supplierName: row.supplier,
          itemId: row.item_id,
          itemName: row.item,
          uom: row.uom,
          quantity: row.left,
          expectedOn: row.expected_on,
        })),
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
        ...(
          await this.named(tx, actor.tenantId, [
            this.toDto(po, lines, receivedByPo.get(id) ?? new Map()),
          ])
        )[0]!,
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
        // What was delivered stays in the store; only the rest is no longer expected.
        if (po.status !== 'OPEN' && po.status !== 'PARTIALLY_RECEIVED') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message:
              'Only a purchase order with something still to come can be cancelled.',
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

        const received = await this.receivedMap(tx, actor.tenantId, [id]);
        return (
          await this.named(tx, actor.tenantId, [
            this.toDto(updated!, lines, received.get(id) ?? new Map()),
          ])
        )[0]!;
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

  private async named(
    tx: TenantTx,
    tenantId: string,
    orders: Bare[],
  ): Promise<PurchaseOrderDto[]> {
    const names = await loadNames(tx, tenantId, {
      suppliers: orders.map((o) => o.supplierId),
      members: orders.map((o) => o.createdByMembershipId),
      items: orders.flatMap((o) => o.lines.map((l) => l.itemId)),
    });
    return orders.map((order) => ({
      ...order,
      supplierName: names.supplier(order.supplierId),
      createdByName: names.member(order.createdByMembershipId),
      totalAmount: fromScaled(
        order.lines.reduce(
          (sum, l) =>
            sum +
            multiply(toScaled(l.orderedQuantity), toScaled(l.expectedUnitCost)),
          0n,
        ),
      ),
      lines: order.lines.map((l) => ({ ...l, ...names.item(l.itemId) })),
    }));
  }

  private toDto(
    po: PoRow,
    lines: PoLineRow[],
    receivedByItem: Map<string, bigint>,
  ): Bare {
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
