import { omit } from '../common/omit.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type OffsetPage,
  type OrderDto,
  type TenderType,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  or,
} from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import { CustomerLedgerService } from '../credit/customer-ledger.service.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { IncidentService } from '../incidents/incident.service.js';
import { Optional } from '@nestjs/common';
import { CapabilityService } from '../ledger/capability.service.js';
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
import { liveShiftId } from '../shifts/live-shift.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';
import { settleOrder } from './order-settlement.js';
import type {
  CreateOrderDto,
  ListOrdersQueryDto,
  TenderDto,
} from './orders.dto.js';

type OrderRow = typeof schema.orders.$inferSelect;
interface Tender {
  tenderType: TenderType;
  amount: bigint;
  bankReference: string | null;
}

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });
const wrongState = (message: string) =>
  new ConflictException({
    code: ERROR_CODES.INVALID_STATUS_TRANSITION,
    message,
  });
const UNPUSHED = [
  'PENDING_SETTLEMENT',
  'PAID_PENDING_DISPATCH',
  'CREDIT_APPROVED_PENDING_DISPATCH',
];

function parseTenders(
  tenders: TenderDto[],
  customerId: string | null,
): Tender[] {
  return tenders.map((t) => {
    if (t.tenderType === 'TRANSFER' && !t.bankReference)
      throw invalid('A transfer needs its bank reference.');
    if (t.tenderType === 'DEBT' && !customerId)
      throw invalid('Credit needs a customer.');
    return {
      tenderType: t.tenderType,
      amount: parseAmount(t.amount),
      bankReference: t.tenderType === 'TRANSFER' ? t.bankReference! : null,
    };
  });
}

/** Reception's side of an order. Prices and totals are always computed here. */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly credit: CustomerLedgerService,
    private readonly incidents: IncidentService,
    private readonly audit: AuditService,
    @Optional() private readonly capabilities?: CapabilityService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreateOrderDto,
    idempotencyKey: string | undefined,
  ) {
    if (new Set(dto.lines.map((l) => l.itemId)).size !== dto.lines.length)
      throw invalid('Each product may appear only once on an order.');
    const tenders = parseTenders(dto.tenders ?? [], dto.customerId ?? null);
    if (
      tenders.length &&
      !actor.permissions.has(PERMISSION_KEYS.PAYMENTS_CREATE)
    )
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You cannot take payments.',
      });

    return this.mutations.run(
      actor,
      { idempotencyKey, operation: 'order:create', path: '/orders', body: dto },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          'RECEPTION',
        );
        if (this.capabilities) {
          await this.capabilities.assert(
            tx,
            actor,
            location.departmentId,
            'take_orders',
          );
          if (tenders.length > 0) {
            await this.capabilities.assert(
              tx,
              actor,
              location.departmentId,
              'take_payments',
            );
          }
          if (tenders.some((t) => t.tenderType === 'DEBT')) {
            await this.capabilities.assert(
              tx,
              actor,
              location.departmentId,
              'sell_on_credit',
            );
          }
        }
        const currency = await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        );
        if (dto.customerId) {
          const [customer] = await tx
            .select({
              status: schema.customers.status,
              currency: schema.customers.currency,
            })
            .from(schema.customers)
            .where(
              and(
                eq(schema.customers.tenantId, actor.tenantId),
                eq(schema.customers.id, dto.customerId),
              ),
            );
          if (customer?.status !== 'ACTIVE')
            throw invalid('Choose an active customer.');
          if (customer.currency !== currency)
            throw invalid('This customer’s account uses another currency.');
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
            item.itemType !== 'FINISHED_GOOD'
          )
            throw invalid('Orders take active finished products only.');
          if (!item.sellingPrice || toScaled(item.sellingPrice) <= 0n)
            throw invalid(`${item.name} has no selling price.`);
          if (item.currency !== currency)
            throw invalid(`${item.name} is priced in another currency.`);
          const quantity = parseQuantity(line.quantity, item.uom);
          return {
            itemId: item.id,
            quantity: fromScaled(quantity),
            unitPrice: item.sellingPrice,
            total: multiply(quantity, toScaled(item.sellingPrice)),
          };
        });
        const total = lines.reduce((sum, l) => sum + l.total, 0n);

        const [order] = await tx
          .insert(schema.orders)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            customerId: dto.customerId ?? null,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'ORD',
            ),
            currency,
            totalAmount: fromScaled(total),
            shiftId: await liveShiftId(
              tx,
              actor.tenantId,
              location.departmentId,
            ),
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        await tx.insert(schema.orderItems).values(
          lines.map((l) => ({
            tenantId: actor.tenantId,
            orderId: order!.id,
            itemId: l.itemId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            lineTotal: fromScaled(l.total),
          })),
        );
        await this.log(actor, 'order:create', order!.id, {
          number: order!.number,
          lineCount: lines.length,
        });
        const updated = tenders.length
          ? await this.postTenders(tx, actor, order!, tenders)
          : order!;
        return this.toDto(tx, updated);
      },
    );
  }

  addPayments(
    actor: ActorContext,
    id: string,
    tenders: TenderDto[],
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'order:payment',
        path: `/orders/${id}/payments`,
        body: { tenders },
      },
      async (tx) => {
        const order = await this.find(tx, actor, id, true);
        // An overpayment, sent or not, is refused by `settleOrder`.
        if (order.status === 'CANCELLED')
          throw wrongState('Payments cannot be added to this order.');
        const updated = await this.postTenders(
          tx,
          actor,
          order,
          parseTenders(tenders, order.customerId),
        );
        return this.toDto(tx, updated);
      },
    );
  }

  cancel(
    actor: ActorContext,
    id: string,
    reason: string,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'order:cancel',
        path: `/orders/${id}/cancel`,
        body: { reason },
      },
      async (tx) => {
        const order = await this.find(tx, actor, id, true);
        if (!UNPUSHED.includes(order.status))
          throw wrongState('This order can no longer be cancelled.');
        const paid = await tx
          .select()
          .from(schema.payments)
          .where(
            and(
              eq(schema.payments.tenantId, actor.tenantId),
              eq(schema.payments.orderId, id),
            ),
          );
        if (paid.length) {
          // The money goes back out of today's drawer, whichever shift took it in.
          const shiftId = await liveShiftId(
            tx,
            actor.tenantId,
            order.departmentId,
          );
          await tx.insert(schema.payments).values(
            paid.map((p) => ({
              ...omit(p, 'id', 'createdAt', 'createdByMembershipId'),
              amount: fromScaled(-toScaled(p.amount)),
              reversesPaymentId: p.id,
              shiftId,
              createdByMembershipId: actor.membershipId,
            })),
          );
        }
        await this.reverseDebt(tx, actor, order);
        const [updated] = await tx
          .update(schema.orders)
          .set({
            status: 'CANCELLED',
            paymentStatus: 'UNPAID',
            cancelledAt: new Date(),
            cancelledByMembershipId: actor.membershipId,
            cancelReason: reason,
            version: order.version + 1,
          })
          .where(eq(schema.orders.id, id))
          .returning();
        await this.log(actor, 'order:cancel', id, { number: order.number });
        return this.toDto(tx, updated!);
      },
    );
  }

  /** One order with the department and staff names the detail view shows. */
  get(actor: ActorContext, id: string): Promise<OrderDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const order = await this.find(tx, actor, id);
      const dto = await this.toDto(tx, order);
      const departmentIds = [
        order.departmentId,
        order.dispatchDepartmentId,
      ].filter((value): value is string => Boolean(value));
      const takers = new Map(
        (
          await tx
            .select({
              id: schema.payments.id,
              by: schema.payments.createdByMembershipId,
            })
            .from(schema.payments)
            .where(
              and(
                eq(schema.payments.tenantId, order.tenantId),
                eq(schema.payments.orderId, order.id),
              ),
            )
        ).map((row) => [row.id, row.by] as const),
      );
      const membershipIds = [
        order.createdByMembershipId,
        order.pushedByMembershipId,
        order.fulfilledByMembershipId,
        order.cancelledByMembershipId,
        ...takers.values(),
      ].filter((value): value is string => Boolean(value));
      const departments = await tx
        .select({ id: schema.departments.id, name: schema.departments.name })
        .from(schema.departments)
        .where(
          and(
            eq(schema.departments.tenantId, order.tenantId),
            inArray(schema.departments.id, departmentIds),
          ),
        );
      const members = await tx
        .select({
          id: schema.tenantMemberships.id,
          name: schema.tenantMemberships.displayName,
        })
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.tenantId, order.tenantId),
            inArray(schema.tenantMemberships.id, membershipIds),
          ),
        );
      const department = (value: string | null) =>
        departments.find((row) => row.id === value)?.name ?? null;
      const member = (value: string | null) =>
        members.find((row) => row.id === value)?.name ?? null;
      return {
        ...dto,
        payments: dto.payments.map((p) => ({
          ...p,
          createdByName: member(takers.get(p.id) ?? null),
        })),
        departmentName: department(order.departmentId),
        dispatchDepartmentName: department(order.dispatchDepartmentId),
        createdByName: member(order.createdByMembershipId),
        pushedByName: member(order.pushedByMembershipId),
        fulfilledByName: member(order.fulfilledByMembershipId),
        cancelledByName: member(order.cancelledByMembershipId),
      };
    });
  }

  list(
    actor: ActorContext,
    query: ListOrdersQueryDto,
  ): Promise<OffsetPage<OrderDto>> {
    const { status, ...pagination } = query;
    if (status && actor.baseRoleKey === BASE_ROLE_KEYS.DISPATCH_OFFICER) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'Dispatch uses the fulfillment queue to view pushed orders.',
      });
    }
    const norm = normalizeOffsetPagination(pagination, ['createdAt']);
    const table = schema.orders;
    const search = norm.search
      ? `%${norm.search.trim().replace(/[\\%_]/g, '\\$&')}%`
      : null;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        status ? inArray(table.status, status) : undefined,
        query.customerId ? eq(table.customerId, query.customerId) : undefined,
        query.from ? gte(table.createdAt, new Date(query.from)) : undefined,
        search
          ? or(
              ilike(table.number, search),
              inArray(
                table.customerId,
                tx
                  .select({ id: schema.customers.id })
                  .from(schema.customers)
                  .where(
                    and(
                      eq(schema.customers.tenantId, actor.tenantId),
                      ilike(schema.customers.displayName, search),
                    ),
                  ),
              ),
            )
          : undefined,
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
      const data: OrderDto[] = [];
      for (const row of page.data) data.push(await this.toDto(tx, row));
      return { page: page.page, data };
    });
  }

  /** Locks and returns an order the actor may work with. */
  async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
    lock = false,
  ): Promise<OrderRow> {
    const query = tx
      .select()
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.tenantId, actor.tenantId),
          eq(schema.orders.id, id),
        ),
      );
    const [order] = await (lock ? query.for('update') : query);
    if (!order)
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Order not found.',
      });
    this.locations.assertInScope(actor, order.departmentId, order.branchId);
    return order;
  }

  /** Inserts tender rows and any debt, then recomputes the order's settlement. */
  private async postTenders(
    tx: TenantTx,
    actor: ActorContext,
    order: OrderRow,
    tenders: Tender[],
  ): Promise<OrderRow> {
    const existing = await tx
      .select({
        tenderType: schema.payments.tenderType,
        amount: schema.payments.amount,
      })
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.tenantId, actor.tenantId),
          eq(schema.payments.orderId, order.id),
        ),
      );
    const settlement = settleOrder(toScaled(order.totalAmount), [
      ...existing.map((p) => ({
        tenderType: p.tenderType as TenderType,
        amount: toScaled(p.amount),
      })),
      ...tenders,
    ]);

    const newDebt = tenders.reduce(
      (sum, t) => (t.tenderType === 'DEBT' ? sum + t.amount : sum),
      0n,
    );
    // Paying for an order that has already left must not move it back a stage.
    const status = UNPUSHED.includes(order.status)
      ? settlement.status
      : order.status;
    let breach: { balance: bigint; ceiling: string } | null = null;
    if (newDebt > 0n) {
      const { customer, balance } = await this.credit.lock(
        tx,
        actor.tenantId,
        order.customerId!,
      );
      if (customer.status !== 'ACTIVE')
        throw invalid('Choose an active customer.');
      const ceiling = customer.creditCeiling ?? '0';
      const committed =
        balance +
        newDebt +
        (await this.credit.unpaidSent(
          tx,
          actor.tenantId,
          customer.id,
          order.id,
        ));
      if (committed > toScaled(ceiling)) {
        const [tenant] = await tx
          .select({ settings: schema.tenants.settings })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId));
        if (
          extractOperationsSettings(tenant?.settings).credit
            .blockSalesOverCeiling
        )
          throw new UnprocessableEntityException({
            code: ERROR_CODES.CREDIT_CEILING_EXCEEDED,
            message: 'This would take the customer over their credit limit.',
          });
        breach = { balance: committed, ceiling };
      }
    }

    const shiftId = await liveShiftId(tx, actor.tenantId, order.departmentId);
    for (const tender of tenders) {
      const [payment] = await tx
        .insert(schema.payments)
        .values({
          tenantId: actor.tenantId,
          branchId: order.branchId,
          departmentId: order.departmentId,
          orderId: order.id,
          customerId: order.customerId,
          purpose: 'ORDER_TENDER',
          tenderType: tender.tenderType,
          amount: fromScaled(tender.amount),
          currency: order.currency,
          bankReference: tender.bankReference,
          shiftId,
          createdByMembershipId: actor.membershipId,
        })
        .returning();
      if (tender.tenderType === 'DEBT')
        await tx.insert(schema.customerLedgerEntries).values({
          tenantId: actor.tenantId,
          customerId: order.customerId!,
          entryType: 'DEBT_CHARGE',
          amount: fromScaled(tender.amount),
          currency: order.currency,
          paymentId: payment!.id,
          orderId: order.id,
          createdByMembershipId: actor.membershipId,
        });
    }
    if (breach)
      await this.incidents.raise(tx, {
        tenantId: actor.tenantId,
        branchId: order.branchId,
        departmentId: order.departmentId,
        type: 'DEBT_CEILING_BREACH',
        severity: 'HIGH',
        subjectType: 'order',
        subjectId: order.id,
        summary: {
          number: order.number,
          customerId: order.customerId,
          balance: fromScaled(breach.balance),
          creditCeiling: breach.ceiling,
        },
      });

    const [updated] = await tx
      .update(schema.orders)
      .set({
        status,
        paymentStatus: settlement.paymentStatus,
        version: order.version + 1,
      })
      .where(eq(schema.orders.id, order.id))
      .returning();
    await this.log(actor, 'order:payment', order.id, {
      number: order.number,
      status,
    });
    return updated!;
  }

  /**
   * Lets an order leave before it is fully paid, but only for a named customer
   * whose debts, other unpaid orders and this one together fit their credit limit.
   */
  async assertMaySendUnpaid(
    tx: TenantTx,
    actor: ActorContext,
    order: OrderRow,
  ): Promise<void> {
    if (!order.customerId)
      throw wrongState(
        'Take payment first. Only a named customer’s order can be sent before it is paid.',
      );
    const { customer, balance } = await this.credit.lock(
      tx,
      actor.tenantId,
      order.customerId,
    );
    if (customer.status !== 'ACTIVE')
      throw invalid('Choose an active customer.');
    const payments = await tx
      .select({ amount: schema.payments.amount })
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.tenantId, actor.tenantId),
          eq(schema.payments.orderId, order.id),
        ),
      );
    const unpaid = payments.reduce(
      (left, p) => left - toScaled(p.amount),
      toScaled(order.totalAmount),
    );
    const others = await this.credit.unpaidSent(
      tx,
      actor.tenantId,
      customer.id,
      order.id,
    );
    if (balance + others + unpaid > toScaled(customer.creditCeiling ?? '0'))
      throw new UnprocessableEntityException({
        code: ERROR_CODES.CREDIT_CEILING_EXCEEDED,
        message:
          'This would take the customer over their credit limit. Take payment before sending it.',
      });
  }

  private async reverseDebt(
    tx: TenantTx,
    actor: ActorContext,
    order: OrderRow,
  ): Promise<void> {
    if (!order.customerId) return;
    const charges = await tx
      .select()
      .from(schema.customerLedgerEntries)
      .where(
        and(
          eq(schema.customerLedgerEntries.tenantId, actor.tenantId),
          eq(schema.customerLedgerEntries.orderId, order.id),
          eq(schema.customerLedgerEntries.entryType, 'DEBT_CHARGE'),
        ),
      );
    if (!charges.length) return;
    const { balance } = await this.credit.lock(
      tx,
      actor.tenantId,
      order.customerId,
    );
    const debt = charges.reduce((sum, c) => sum + toScaled(c.amount), 0n);
    if (debt > balance)
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message:
          'The customer has already repaid part of this credit, so the order cannot be cancelled.',
      });
    await tx.insert(schema.customerLedgerEntries).values(
      charges.map((charge) => ({
        tenantId: actor.tenantId,
        customerId: order.customerId!,
        entryType: 'REVERSAL',
        amount: fromScaled(-toScaled(charge.amount)),
        currency: charge.currency,
        orderId: order.id,
        reversesEntryId: charge.id,
        createdByMembershipId: actor.membershipId,
      })),
    );
  }

  /** Money-bearing view for Reception and managers. */
  async toDto(tx: TenantTx, order: OrderRow): Promise<OrderDto> {
    const items = await tx
      .select({ line: schema.orderItems, name: schema.catalogItems.name })
      .from(schema.orderItems)
      .innerJoin(
        schema.catalogItems,
        eq(schema.catalogItems.id, schema.orderItems.itemId),
      )
      .where(
        and(
          eq(schema.orderItems.tenantId, order.tenantId),
          eq(schema.orderItems.orderId, order.id),
        ),
      )
      .orderBy(asc(schema.catalogItems.name));
    const payments = await tx
      .select()
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.tenantId, order.tenantId),
          eq(schema.payments.orderId, order.id),
        ),
      )
      .orderBy(asc(schema.payments.createdAt), asc(schema.payments.id));
    const [customer] = order.customerId
      ? await tx
          .select({ name: schema.customers.displayName })
          .from(schema.customers)
          .where(eq(schema.customers.id, order.customerId))
      : [];
    return {
      id: order.id,
      number: order.number,
      branchId: order.branchId,
      departmentId: order.departmentId,
      customerId: order.customerId,
      customerName: customer?.name ?? null,
      status: order.status as OrderDto['status'],
      paymentStatus: order.paymentStatus as OrderDto['paymentStatus'],
      currency: order.currency,
      totalAmount: order.totalAmount,
      paidAmount: fromScaled(
        payments.reduce((sum, p) => sum + toScaled(p.amount), 0n),
      ),
      items: items.map(({ line, name }) => ({
        itemId: line.itemId,
        name,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        tenderType: p.tenderType as TenderType,
        amount: p.amount,
        bankReference: p.bankReference,
        reversesPaymentId: p.reversesPaymentId,
        createdAt: p.createdAt.toISOString(),
      })),
      dispatchDepartmentId: order.dispatchDepartmentId,
      pushedAt: order.pushedAt?.toISOString() ?? null,
      fulfilledAt: order.fulfilledAt?.toISOString() ?? null,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
      cancelReason: order.cancelReason,
      shiftId: order.shiftId,
      createdByMembershipId: order.createdByMembershipId,
      createdAt: order.createdAt.toISOString(),
    };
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
      subjectType: 'order',
      subjectId,
      requestId: actor.requestId,
      summary,
    });
  }
}
