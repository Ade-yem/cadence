/**
 * @file The only writer of customer receivables, always under a lock on the customer row.
 */
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type CreditAccountsDto,
  type CustomerLedgerDto,
  type DebtAgingDto,
  type RepaymentDto,
  type TenderType,
} from '@repo/shared';
import { and, asc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
} from '../common/pagination/index.js';
import { extractRows, type Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseAmount, toScaled } from '../ledger/money.js';
import { liveShiftId } from '../shifts/live-shift.js';
import type { RepaymentBodyDto } from './credit.dto.js';

const DAY = 86_400_000;

type LedgerRow = typeof schema.customerLedgerEntries.$inferSelect;
interface OpenCharge {
  row: LedgerRow;
  open: bigint;
}

/**
 * What is still owed on each charge, oldest first. Repayments settle the oldest charges first; a
 * reversal cancels its own charge. `rows` must be one customer's entries in date order.
 */
function openCharges(rows: readonly LedgerRow[]): OpenCharge[] {
  const reversed = new Set(rows.map((r) => r.reversesEntryId).filter(Boolean));
  let repaid = rows
    .filter((r) => r.entryType === 'REPAYMENT')
    .reduce((sum, r) => sum - toScaled(r.amount), 0n);
  const charges: OpenCharge[] = [];
  for (const row of rows) {
    if (row.entryType !== 'DEBT_CHARGE' || reversed.has(row.id)) continue;
    const amount = toScaled(row.amount);
    const settled = repaid < amount ? repaid : amount;
    repaid -= settled;
    if (amount > settled) charges.push({ row, open: amount - settled });
  }
  return charges;
}

function agingOf(charges: readonly OpenCharge[]): DebtAgingDto {
  const buckets = { days0to7: 0n, days8to14: 0n, days15to30: 0n, over30: 0n };
  for (const { row, open } of charges) {
    const age = Math.floor((Date.now() - row.createdAt.getTime()) / DAY);
    buckets[
      age <= 7
        ? 'days0to7'
        : age <= 14
          ? 'days8to14'
          : age <= 30
            ? 'days15to30'
            : 'over30'
    ] += open;
  }
  return {
    days0to7: fromScaled(buckets.days0to7),
    days8to14: fromScaled(buckets.days8to14),
    days15to30: fromScaled(buckets.days15to30),
    over30: fromScaled(buckets.over30),
  };
}

@Injectable()
export class CustomerLedgerService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
  ) {}

  /** Locks the customer for the rest of the transaction and returns what they owe. */
  async lock(tx: TenantTx, tenantId: string, customerId: string) {
    const [customer] = await tx
      .select()
      .from(schema.customers)
      .where(
        and(
          eq(schema.customers.tenantId, tenantId),
          eq(schema.customers.id, customerId),
        ),
      )
      .for('update');
    if (!customer)
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Customer not found.',
      });
    return { customer, balance: await this.balance(tx, tenantId, customerId) };
  }

  async balance(
    tx: TenantTx,
    tenantId: string,
    customerId: string,
  ): Promise<bigint> {
    const [row] = await tx
      .select({
        total: sql<string>`COALESCE(SUM(${schema.customerLedgerEntries.amount}), 0)::numeric(19,4)::text`,
      })
      .from(schema.customerLedgerEntries)
      .where(
        and(
          eq(schema.customerLedgerEntries.tenantId, tenantId),
          eq(schema.customerLedgerEntries.customerId, customerId),
        ),
      );
    return toScaled(row!.total);
  }

  /**
   * What the customer still has to pay on orders already sent to Dispatch.
   * It is not a ledger debt yet, but it uses up their credit limit all the same.
   */
  async unpaidSent(
    tx: TenantTx,
    tenantId: string,
    customerId: string,
    exceptOrderId?: string,
  ): Promise<bigint> {
    const paid = tx
      .select({
        orderId: schema.payments.orderId,
        amount: sql<string>`SUM(${schema.payments.amount})`.as('paid_amount'),
      })
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.tenantId, tenantId),
          eq(schema.payments.customerId, customerId),
        ),
      )
      .groupBy(schema.payments.orderId)
      .as('paid');
    const [row] = await tx
      .select({
        total: sql<string>`COALESCE(SUM(${schema.orders.totalAmount} - COALESCE(${paid.amount}, 0)), 0)::numeric(19,4)::text`,
      })
      .from(schema.orders)
      .leftJoin(paid, eq(paid.orderId, schema.orders.id))
      .where(
        and(
          eq(schema.orders.tenantId, tenantId),
          eq(schema.orders.customerId, customerId),
          inArray(schema.orders.status, ['PUSHED', 'FULFILLED']),
          inArray(schema.orders.paymentStatus, ['UNPAID', 'PARTIALLY_PAID']),
          exceptOrderId ? ne(schema.orders.id, exceptOrderId) : undefined,
        ),
      );
    return toScaled(row!.total);
  }

  repay(
    actor: ActorContext,
    customerId: string,
    dto: RepaymentBodyDto,
    idempotencyKey: string | undefined,
  ) {
    const amount = parseAmount(dto.amount);
    if (dto.tenderType === 'TRANSFER' && !dto.bankReference)
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'A transfer needs its bank reference.',
      });

    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'customer:repayment',
        path: `/customers/${customerId}/repayments`,
        body: dto,
      },
      async (tx): Promise<RepaymentDto> => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          'RECEPTION',
        );
        const { customer, balance } = await this.lock(
          tx,
          actor.tenantId,
          customerId,
        );
        if (amount > balance)
          throw new UnprocessableEntityException({
            code: ERROR_CODES.REPAYMENT_EXCEEDS_BALANCE,
            message: 'This is more than the customer owes.',
          });
        const currency = await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        );
        const [payment] = await tx
          .insert(schema.payments)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            customerId,
            purpose: 'DEBT_REPAYMENT',
            tenderType: dto.tenderType,
            amount: fromScaled(amount),
            currency,
            bankReference: dto.bankReference || null,
            shiftId: await liveShiftId(
              tx,
              actor.tenantId,
              location.departmentId,
            ),
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        await tx.insert(schema.customerLedgerEntries).values({
          tenantId: actor.tenantId,
          customerId,
          entryType: 'REPAYMENT',
          amount: fromScaled(-amount),
          currency,
          paymentId: payment!.id,
          createdByMembershipId: actor.membershipId,
        });
        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'customer:repayment',
          subjectType: 'customer',
          subjectId: customerId,
          requestId: actor.requestId,
          summary: { displayName: customer.displayName },
        });
        return {
          paymentId: payment!.id,
          customerId,
          amount: fromScaled(amount),
          tenderType: dto.tenderType,
          balance: fromScaled(balance - amount),
        };
      },
    );
  }

  view(
    actor: ActorContext,
    customerId: string,
    limit: number,
    cursor?: string,
  ): Promise<CustomerLedgerDto> {
    const after = cursor ? decodeKeysetCursor(cursor) : null;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const [customer] = await tx
        .select({ id: schema.customers.id })
        .from(schema.customers)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            eq(schema.customers.id, customerId),
          ),
        );
      if (!customer)
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Customer not found.',
        });

      // Timestamps are compared at millisecond precision, which is all the cursor carries.
      const result = await tx.execute(sql`
        SELECT entries.*, o.number AS order_number, p.tender_type FROM (
          SELECT id, entry_type, amount::text AS amount, currency, order_id, payment_id,
                 date_trunc('milliseconds', created_at) AS created_at,
                 (SUM(amount) OVER (ORDER BY date_trunc('milliseconds', created_at), id))::numeric(19,4)::text AS running
            FROM public.customer_ledger_entries
           WHERE tenant_id = ${actor.tenantId} AND customer_id = ${customerId}
        ) entries
        LEFT JOIN public.orders o ON o.tenant_id = ${actor.tenantId} AND o.id = entries.order_id
        LEFT JOIN public.payments p ON p.tenant_id = ${actor.tenantId} AND p.id = entries.payment_id AND entries.entry_type = 'REPAYMENT'
        ${after ? sql`WHERE (entries.created_at, entries.id) < (${after.createdAt}::timestamptz, ${after.id}::uuid)` : sql``}
        ORDER BY entries.created_at DESC, entries.id DESC
        LIMIT ${limit + 1}
      `);
      const rows = extractRows<
        Record<string, string | null> & { created_at: Date | string }
      >(result);
      const shown = rows.slice(0, limit);
      const last = shown.at(-1);
      return {
        balance: fromScaled(await this.balance(tx, actor.tenantId, customerId)),
        unpaidSentOrders: fromScaled(
          await this.unpaidSent(tx, actor.tenantId, customerId),
        ),
        aging: await this.aging(tx, actor.tenantId, customerId),
        data: shown.map((r) => ({
          id: r.id!,
          entryType:
            r.entry_type as CustomerLedgerDto['data'][number]['entryType'],
          amount: r.amount!,
          currency: r.currency!,
          orderId: r.order_id ?? null,
          orderNumber: r.order_number ?? null,
          paymentId: r.payment_id ?? null,
          tenderType: (r.tender_type as TenderType | null) ?? null,
          runningBalance: r.running!,
          createdAt: new Date(r.created_at).toISOString(),
        })),
        page: {
          limit,
          nextCursor:
            rows.length > limit && last
              ? encodeKeysetCursor(new Date(last.created_at), last.id!)
              : null,
        },
      };
    });
  }

  /** Every customer who owes money or has unpaid orders out, oldest debt first. */
  accounts(actor: ActorContext): Promise<CreditAccountsDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const entry = schema.customerLedgerEntries;
      const owing = tx
        .select({ id: entry.customerId })
        .from(entry)
        .where(eq(entry.tenantId, actor.tenantId))
        .groupBy(entry.customerId)
        .having(sql`SUM(${entry.amount}) <> 0`);
      const entries = await tx
        .select()
        .from(entry)
        .where(
          and(
            eq(entry.tenantId, actor.tenantId),
            inArray(entry.customerId, owing),
          ),
        )
        .orderBy(asc(entry.createdAt), asc(entry.id));
      const paid = tx
        .select({
          orderId: schema.payments.orderId,
          amount: sql<string>`SUM(${schema.payments.amount})`.as('paid_amount'),
        })
        .from(schema.payments)
        .where(eq(schema.payments.tenantId, actor.tenantId))
        .groupBy(schema.payments.orderId)
        .as('paid');
      const sent = await tx
        .select({
          customerId: schema.orders.customerId,
          total: sql<string>`SUM(${schema.orders.totalAmount} - COALESCE(${paid.amount}, 0))::numeric(19,4)::text`,
        })
        .from(schema.orders)
        .leftJoin(paid, eq(paid.orderId, schema.orders.id))
        .where(
          and(
            eq(schema.orders.tenantId, actor.tenantId),
            isNotNull(schema.orders.customerId),
            inArray(schema.orders.status, ['PUSHED', 'FULFILLED']),
            inArray(schema.orders.paymentStatus, ['UNPAID', 'PARTIALLY_PAID']),
          ),
        )
        .groupBy(schema.orders.customerId);
      const unpaidSent = new Map(sent.map((r) => [r.customerId!, r.total]));

      const byCustomer = new Map<string, LedgerRow[]>();
      for (const row of entries)
        byCustomer.set(row.customerId, [
          ...(byCustomer.get(row.customerId) ?? []),
          row,
        ]);
      const ids = [...new Set([...byCustomer.keys(), ...unpaidSent.keys()])];
      if (!ids.length)
        return { aging: agingOf([]), total: '0.0000', accounts: [] };

      const open = new Map(
        [...byCustomer].map(([id, rows]) => [id, openCharges(rows)] as const),
      );
      const customers = await tx
        .select()
        .from(schema.customers)
        .where(
          and(
            eq(schema.customers.tenantId, actor.tenantId),
            inArray(schema.customers.id, ids),
          ),
        );
      const oldestOrders = [...open.values()]
        .map((charges) => charges[0]?.row.orderId)
        .filter((id): id is string => Boolean(id));
      const numbers = new Map(
        oldestOrders.length
          ? (
              await tx
                .select({ id: schema.orders.id, number: schema.orders.number })
                .from(schema.orders)
                .where(
                  and(
                    eq(schema.orders.tenantId, actor.tenantId),
                    inArray(schema.orders.id, oldestOrders),
                  ),
                )
            ).map((o) => [o.id, o.number] as const)
          : [],
      );
      const accounts = customers.map((customer) => {
        const oldest = open.get(customer.id)?.[0]?.row;
        return {
          customerId: customer.id,
          displayName: customer.displayName,
          creditCeiling: customer.creditCeiling ?? '0.0000',
          currency: customer.currency,
          balance: fromScaled(
            (byCustomer.get(customer.id) ?? []).reduce(
              (sum, r) => sum + toScaled(r.amount),
              0n,
            ),
          ),
          unpaidSentOrders: unpaidSent.get(customer.id) ?? '0.0000',
          oldestUnpaid: oldest
            ? {
                orderId: oldest.orderId,
                orderNumber: numbers.get(oldest.orderId ?? '') ?? null,
                createdAt: oldest.createdAt.toISOString(),
              }
            : null,
        };
      });
      const age = (a: (typeof accounts)[number]) =>
        a.oldestUnpaid?.createdAt ?? '9999';
      return {
        aging: agingOf([...open.values()].flat()),
        total: fromScaled(
          accounts.reduce((sum, a) => sum + toScaled(a.balance), 0n),
        ),
        accounts: accounts.sort((a, b) => age(a).localeCompare(age(b))),
      };
    });
  }

  private async aging(
    tx: TenantTx,
    tenantId: string,
    customerId: string,
  ): Promise<DebtAgingDto> {
    const entries = await tx
      .select()
      .from(schema.customerLedgerEntries)
      .where(
        and(
          eq(schema.customerLedgerEntries.tenantId, tenantId),
          eq(schema.customerLedgerEntries.customerId, customerId),
        ),
      )
      .orderBy(
        asc(schema.customerLedgerEntries.createdAt),
        asc(schema.customerLedgerEntries.id),
      );
    return agingOf(openCharges(entries));
  }
}
