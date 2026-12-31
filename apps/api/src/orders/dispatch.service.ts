import { omit } from '../common/omit.js';
/**
 * @file Push to Dispatch and fulfilment. Dispatch responses never carry money or contacts.
 */
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type FulfillmentOrderDto,
  type FulfillmentSummaryDto,
  type OffsetPage,
  type OrderStatus,
} from '@repo/shared';
import { and, asc, count, eq, gte, inArray, sql } from 'drizzle-orm';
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
import { InventoryLedgerService } from '../ledger/inventory-ledger.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, toScaled } from '../ledger/money.js';
import type { FulfilmentSummaryQueryDto } from './orders.dto.js';
import { OrdersService } from './orders.service.js';

type OrderRow = typeof schema.orders.$inferSelect;

const wrongState = (message: string) =>
  new ConflictException({
    code: ERROR_CODES.INVALID_STATUS_TRANSITION,
    message,
  });

@Injectable()
export class DispatchService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  /** Active dispatch departments in the branches the actor works in. */
  departments(actor: ActorContext): Promise<{ id: string; name: string }[]> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const rows = await this.dispatchDepartments(tx, actor.tenantId);
      return rows
        .filter(
          (d) =>
            actor.baseRoleKey === 'OWNER' ||
            actor.branchIds.includes(d.branchId),
        )
        .map(({ id, name }) => ({ id, name }));
    });
  }

  push(
    actor: ActorContext,
    id: string,
    dispatchDepartmentId: string | undefined,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'order:push',
        path: `/orders/${id}/push`,
        body: { dispatchDepartmentId },
      },
      async (tx) => {
        const order = await this.orders.find(tx, actor, id, true);
        if (order.status === 'PENDING_SETTLEMENT')
          await this.orders.assertMaySendUnpaid(tx, actor, order);
        else if (
          ![
            'PAID_PENDING_DISPATCH',
            'CREDIT_APPROVED_PENDING_DISPATCH',
          ].includes(order.status)
        )
          throw wrongState('This order can no longer be sent.');

        let target = dispatchDepartmentId;
        if (!target) {
          const choices = (
            await this.dispatchDepartments(tx, actor.tenantId)
          ).filter((d) => d.branchId === order.branchId);
          if (choices.length > 1)
            throw new BadRequestException({
              code: ERROR_CODES.VALIDATION_FAILED,
              message:
                'Choose which dispatch department should fulfil this order.',
            });
          target = choices[0]?.id;
        }
        const location = await this.locations.assert(
          tx,
          actor,
          target ?? order.departmentId,
          'DISPATCH',
          {
            branchId: order.branchId,
            outsideScope: true,
          },
        );
        const [updated] = await tx
          .update(schema.orders)
          .set({
            status: 'PUSHED',
            dispatchDepartmentId: location.departmentId,
            pushedAt: new Date(),
            pushedByMembershipId: actor.membershipId,
            version: order.version + 1,
          })
          .where(eq(schema.orders.id, id))
          .returning();
        await this.log(actor, 'order:push', order);
        return this.orders.toDto(tx, updated!);
      },
    );
  }

  queue(
    actor: ActorContext,
    query: OffsetPaginationQueryDto,
  ): Promise<OffsetPage<FulfillmentOrderDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.orders;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        eq(table.status, 'PUSHED'),
        this.locations.scope(actor, table.branchId, table.dispatchDepartmentId),
      );
      const page = await paginate(
        () =>
          tx
            .select()
            .from(table)
            .where(where)
            .orderBy(asc(table.pushedAt), asc(table.id))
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

  summary(
    actor: ActorContext,
    query: FulfilmentSummaryQueryDto,
  ): Promise<FulfillmentSummaryDto> {
    const { orders, stockTransfers } = schema;
    const from = query.from ? new Date(query.from) : null;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const mine = and(
        eq(orders.tenantId, actor.tenantId),
        this.locations.scope(
          actor,
          orders.branchId,
          orders.dispatchDepartmentId,
        ),
        query.departmentId
          ? eq(orders.dispatchDepartmentId, query.departmentId)
          : undefined,
      );
      const [fulfilled] = await tx
        .select({ value: count() })
        .from(orders)
        .where(
          and(
            mine,
            eq(orders.status, 'FULFILLED'),
            from ? gte(orders.fulfilledAt, from) : undefined,
          ),
        );
      const [waiting] = await tx
        .select({ value: count() })
        .from(orders)
        .where(and(mine, eq(orders.status, 'PUSHED')));
      const [accepted] = await tx
        .select({ value: count() })
        .from(stockTransfers)
        .where(
          and(
            eq(stockTransfers.tenantId, actor.tenantId),
            inArray(stockTransfers.status, [
              'ACCEPTED',
              'ACCEPTED_WITH_DISCREPANCY',
            ]),
            this.locations.scope(
              actor,
              stockTransfers.branchId,
              stockTransfers.destinationDepartmentId,
            ),
            query.departmentId
              ? eq(stockTransfers.destinationDepartmentId, query.departmentId)
              : undefined,
            from ? gte(stockTransfers.acceptedAt, from) : undefined,
          ),
        );
      return {
        batchesAccepted: Number(accepted?.value ?? 0),
        ordersFulfilled: Number(fulfilled?.value ?? 0),
        ordersWaiting: Number(waiting?.value ?? 0),
      };
    });
  }

  fulfil(
    actor: ActorContext,
    id: string,
    deviceId: string | undefined,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'order:fulfill',
        path: `/orders/${id}/fulfill`,
        body: { deviceId },
      },
      async (tx) => {
        const [order] = await tx
          .select()
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.tenantId, actor.tenantId),
              eq(schema.orders.id, id),
            ),
          )
          .for('update');
        if (!order)
          throw new NotFoundException({
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'Order not found.',
          });
        if (order.status === 'FULFILLED')
          throw wrongState(
            'It was already fulfilled, perhaps on another device. Stock went down once.',
          );
        if (order.status !== 'PUSHED' || !order.dispatchDepartmentId)
          throw wrongState('This order is not waiting to be fulfilled.');
        this.locations.assertInScope(
          actor,
          order.dispatchDepartmentId,
          order.branchId,
        );

        const lines = await tx
          .select({ line: schema.orderItems, uom: schema.catalogItems.uom })
          .from(schema.orderItems)
          .innerJoin(
            schema.catalogItems,
            eq(schema.catalogItems.id, schema.orderItems.itemId),
          )
          .where(
            and(
              eq(schema.orderItems.tenantId, actor.tenantId),
              eq(schema.orderItems.orderId, id),
            ),
          );
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: lines.map(({ line, uom }) => ({
            branchId: order.branchId,
            departmentId: order.dispatchDepartmentId!,
            itemId: line.itemId,
            uom,
            delta: fromScaled(-toScaled(line.quantity)),
            movementType: 'FULFILLMENT' as const,
            sourceType: 'order',
            sourceId: order.id,
            sourceLineId: line.id,
          })),
        });
        const [updated] = await tx
          .update(schema.orders)
          .set({
            status: 'FULFILLED',
            fulfilledAt: new Date(),
            fulfilledByMembershipId: actor.membershipId,
            fulfilledDeviceId: deviceId ?? null,
            version: order.version + 1,
          })
          .where(eq(schema.orders.id, id))
          .returning();
        await this.log(actor, 'order:fulfill', order);
        return (await this.toDtos(tx, actor.tenantId, [updated!]))[0]!;
      },
    );
  }

  private dispatchDepartments(tx: TenantTx, tenantId: string) {
    return tx
      .select({
        id: schema.departments.id,
        name: schema.departments.name,
        branchId: schema.departments.branchId,
      })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, tenantId),
          eq(schema.departments.type, 'DISPATCH'),
          eq(schema.departments.status, 'ACTIVE'),
        ),
      )
      .orderBy(asc(schema.departments.name));
  }

  private async toDtos(
    tx: TenantTx,
    tenantId: string,
    orders: OrderRow[],
  ): Promise<FulfillmentOrderDto[]> {
    if (!orders.length) return [];
    const lines = await tx
      .select({
        orderId: schema.orderItems.orderId,
        itemId: schema.orderItems.itemId,
        quantity: schema.orderItems.quantity,
        name: schema.catalogItems.name,
        uom: schema.catalogItems.uom,
        onHand: sql<string>`COALESCE(${schema.inventoryBalances.quantity}, 0)::numeric(19,4)::text`,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
      .leftJoin(
        schema.inventoryBalances,
        and(
          eq(schema.inventoryBalances.tenantId, tenantId),
          eq(schema.inventoryBalances.itemId, schema.orderItems.itemId),
          eq(
            schema.inventoryBalances.departmentId,
            schema.orders.dispatchDepartmentId,
          ),
        ),
      )
      .innerJoin(
        schema.catalogItems,
        eq(schema.catalogItems.id, schema.orderItems.itemId),
      )
      .where(
        and(
          eq(schema.orderItems.tenantId, tenantId),
          inArray(
            schema.orderItems.orderId,
            orders.map((o) => o.id),
          ),
        ),
      )
      .orderBy(asc(schema.catalogItems.name));
    const customerIds = orders
      .map((o) => o.customerId)
      .filter((c): c is string => Boolean(c));
    const customers = customerIds.length
      ? await tx
          .select({
            id: schema.customers.id,
            name: schema.customers.displayName,
          })
          .from(schema.customers)
          .where(
            and(
              eq(schema.customers.tenantId, tenantId),
              inArray(schema.customers.id, customerIds),
            ),
          )
      : [];
    return orders.map((order) => ({
      id: order.id,
      number: order.number,
      status: order.status as OrderStatus,
      customerName:
        customers.find((c) => c.id === order.customerId)?.name ?? null,
      dispatchDepartmentId: order.dispatchDepartmentId!,
      pushedAt: order.pushedAt!.toISOString(),
      fulfilledAt: order.fulfilledAt?.toISOString() ?? null,
      items: lines
        .filter((l) => l.orderId === order.id)
        .map((line) => omit(line, 'orderId')),
    }));
  }

  private log(actor: ActorContext, action: string, order: OrderRow) {
    return this.audit.log({
      tenantId: actor.tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType: 'order',
      subjectId: order.id,
      requestId: actor.requestId,
      summary: { number: order.number },
    });
  }
}
