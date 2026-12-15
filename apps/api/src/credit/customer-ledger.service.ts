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
  type CustomerLedgerDto,
  type DebtAgingDto,
  type RepaymentDto,
} from '@repo/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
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
import type { RepaymentBodyDto } from './credit.dto.js';

const DAY = 86_400_000;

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
        SELECT * FROM (
          SELECT id, entry_type, amount::text AS amount, currency, order_id, payment_id,
                 date_trunc('milliseconds', created_at) AS created_at,
                 (SUM(amount) OVER (ORDER BY date_trunc('milliseconds', created_at), id))::numeric(19,4)::text AS running
            FROM public.customer_ledger_entries
           WHERE tenant_id = ${actor.tenantId} AND customer_id = ${customerId}
        ) entries
        ${after ? sql`WHERE (created_at, id) < (${after.createdAt}::timestamptz, ${after.id}::uuid)` : sql``}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit + 1}
      `);
      const rows = extractRows<
        Record<string, string | null> & { created_at: Date | string }
      >(result);
      const shown = rows.slice(0, limit);
      const last = shown.at(-1);
      return {
        balance: fromScaled(await this.balance(tx, actor.tenantId, customerId)),
        aging: await this.aging(tx, actor.tenantId, customerId),
        data: shown.map((r) => ({
          id: r.id!,
          entryType:
            r.entry_type as CustomerLedgerDto['data'][number]['entryType'],
          amount: r.amount!,
          currency: r.currency!,
          orderId: r.order_id ?? null,
          paymentId: r.payment_id ?? null,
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

  /** Repayments settle the oldest charges first; a reversal cancels its own charge. */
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
    const reversed = new Set(
      entries.map((e) => e.reversesEntryId).filter(Boolean),
    );
    let repaid = entries
      .filter((e) => e.entryType === 'REPAYMENT')
      .reduce((sum, e) => sum - toScaled(e.amount), 0n);

    const buckets = { days0to7: 0n, days8to14: 0n, days15to30: 0n, over30: 0n };
    for (const charge of entries.filter(
      (e) => e.entryType === 'DEBT_CHARGE' && !reversed.has(e.id),
    )) {
      const amount = toScaled(charge.amount);
      const settled = repaid < amount ? repaid : amount;
      repaid -= settled;
      const open = amount - settled;
      const age = Math.floor((Date.now() - charge.createdAt.getTime()) / DAY);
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
}
