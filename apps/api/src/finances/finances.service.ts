/**
 * @file All money in and out over a period, worked out from the ledgers each time: order payments,
 * repayments, other income and spending. Credit is not money, so it never appears.
 */
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type CashTrailDto,
  type FinanceMovementDto,
  type FinanceSummaryDto,
  type OffsetPage,
} from '@repo/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import { extractRows, type Database } from '../database/database.types.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { fromScaled, toScaled } from '../ledger/money.js';
import type {
  FinanceMovementsQueryDto,
  FinancePeriodQueryDto,
} from './finances.dto.js';

const total = (condition: SQL) =>
  sql`COALESCE(SUM(amount) FILTER (WHERE ${condition}), 0)::numeric(19,4)::text`;

interface MovementRow {
  id: string;
  source: FinanceMovementDto['source'];
  amount_text: string;
  currency: string;
  method: FinanceMovementDto['method'];
  number: string | null;
  order_id: string | null;
  customer_name: string | null;
  category: FinanceMovementDto['category'];
  reason: string | null;
  reversal_reason: string | null;
  party: string | null;
  bank_reference: string | null;
  department_name: string;
  created_by_membership_id: string;
  recorded_by_name: string;
  status: FinanceMovementDto['status'];
  version: number | null;
  reversal: boolean;
  reversible: boolean;
  awaiting_receipt: boolean;
  created_at: string | Date;
}

@Injectable()
export class FinancesService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
  ) {}

  summary(
    actor: ActorContext,
    query: FinancePeriodQueryDto,
  ): Promise<FinanceSummaryDto> {
    const { from, to } = this.period(query);
    const inBranches = this.branches(actor, query.branchId);
    const inPeriod = sql`created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz`;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const [paid] = extractRows<{ orders: string; repayments: string }>(
        await tx.execute(sql`
          SELECT ${total(sql`purpose = 'ORDER_TENDER'`)} AS orders,
                 ${total(sql`purpose = 'DEBT_REPAYMENT'`)} AS repayments
            FROM public.payments
           WHERE tenant_id = ${actor.tenantId}::uuid AND tender_type <> 'DEBT'
             AND ${inBranches(sql`branch_id`)} AND ${inPeriod}`),
      );
      const [income] = extractRows<{ total: string }>(
        await tx.execute(sql`
          SELECT ${total(sql`TRUE`)} AS total FROM public.cash_receipts
           WHERE tenant_id = ${actor.tenantId}::uuid
             AND ${inBranches(sql`branch_id`)} AND ${inPeriod}`),
      );
      // A reversed expense stays; the reversal beside it is negative, so the two cancel out.
      const [spent] = extractRows<{ out: string; waiting: string }>(
        await tx.execute(sql`
          SELECT ${total(sql`status IN ('APPROVED', 'REVERSED')`)} AS out,
                 ${total(sql`status = 'PENDING_APPROVAL'`)} AS waiting
            FROM public.cash_expenses
           WHERE tenant_id = ${actor.tenantId}::uuid AND kind = 'SPENDING'
             AND ${inBranches(sql`branch_id`)} AND ${inPeriod}`),
      );
      return {
        currency: await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        ),
        orderPayments: paid!.orders,
        repayments: paid!.repayments,
        otherIncome: income!.total,
        paidOut: spent!.out,
        net: fromScaled(
          toScaled(paid!.orders) +
            toScaled(paid!.repayments) +
            toScaled(income!.total) -
            toScaled(spent!.out),
        ),
        awaitingApproval: spent!.waiting,
        cashTrail: await this.cashTrail(tx, actor, inBranches, from, to),
      };
    });
  }

  movements(
    actor: ActorContext,
    query: FinanceMovementsQueryDto,
  ): Promise<OffsetPage<FinanceMovementDto>> {
    const { from, to } = this.period(query);
    const inBranches = this.branches(actor, query.branchId);
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const own = (alias: string) => {
      const col = (name: string) => sql.raw(`${alias}.${name}`);
      return sql`${col('tenant_id')} = ${actor.tenantId}::uuid AND ${inBranches(col('branch_id'))}
        AND ${col('created_at')} >= ${from}::timestamptz AND ${col('created_at')} < ${to}::timestamptz`;
    };
    // Reversed income has no status of its own: another row points at it.
    const all = sql`
      SELECT p.id, CASE p.purpose WHEN 'ORDER_TENDER' THEN 'ORDER' ELSE 'REPAYMENT' END AS source,
             p.amount, p.currency, p.tender_type AS method, o.number, p.order_id,
             c.display_name AS customer_name, NULL::text AS category, NULL::text AS reason,
             NULL::text AS reversal_reason,
             NULL::text AS party, p.bank_reference, p.department_id,
             p.created_by_membership_id, 'APPROVED'::text AS status, NULL::int AS version,
             p.reverses_payment_id IS NOT NULL AS reversal, FALSE AS reversible,
             FALSE AS awaiting_receipt, p.created_at
        FROM public.payments p
        LEFT JOIN public.orders o ON o.tenant_id = p.tenant_id AND o.id = p.order_id
        LEFT JOIN public.customers c ON c.tenant_id = p.tenant_id
             AND c.id = COALESCE(p.customer_id, o.customer_id)
       WHERE p.tender_type <> 'DEBT' AND ${own('p')}
      UNION ALL
      SELECT r.id, 'INCOME', r.amount, r.currency, r.method, r.number, NULL, NULL, r.category,
             COALESCE(t.reason, r.reason), CASE WHEN t.id IS NOT NULL THEN r.reason END, r.payer, NULL, r.department_id, r.created_by_membership_id,
             CASE WHEN x.id IS NULL THEN 'APPROVED' ELSE 'REVERSED' END, NULL,
             r.reverses_receipt_id IS NOT NULL,
             r.reverses_receipt_id IS NULL AND x.id IS NULL, FALSE, r.created_at
        FROM public.cash_receipts r
        LEFT JOIN public.cash_receipts x ON x.tenant_id = r.tenant_id AND x.reverses_receipt_id = r.id
        LEFT JOIN public.cash_receipts t ON t.tenant_id = r.tenant_id AND t.id = r.reverses_receipt_id
       WHERE ${own('r')}
      UNION ALL
      SELECT e.id, e.kind, -e.amount, e.currency, e.method, e.number, NULL, NULL, e.category,
             COALESCE(t.reason, e.reason), CASE WHEN t.id IS NOT NULL THEN e.reason END, e.payee, e.reference, e.department_id, e.created_by_membership_id,
             e.status, e.version, e.reverses_expense_id IS NOT NULL,
             e.reverses_expense_id IS NULL AND e.status = 'APPROVED',
             e.recipient_membership_id IS NOT NULL AND e.status = 'APPROVED'
               AND e.reverses_expense_id IS NULL AND e.received_at IS NULL, e.created_at
        FROM public.cash_expenses e
        LEFT JOIN public.cash_expenses t ON t.tenant_id = e.tenant_id AND t.id = e.reverses_expense_id
       WHERE ${own('e')}`;
    // A reversal belongs with what it takes back, so direction goes by the kind of record.
    const direction = query.direction
      ? query.direction === 'IN'
        ? sql`f.source IN ('ORDER', 'REPAYMENT', 'INCOME')`
        : sql`f.source = 'SPENDING'`
      : sql`TRUE`;
    const matching = sql`FROM (${all}) f WHERE ${direction}
      AND ${query.method ? sql`f.method = ${query.method}` : sql`TRUE`}`;

    return this.tenantDb.withTenantTransaction(actor.tenantId, (tx) =>
      paginate(
        async () => {
          const rows = extractRows<MovementRow>(
            await tx.execute(sql`
              SELECT page.*, page.amount::numeric(19,4)::text AS amount_text,
                     d.name AS department_name,
                     COALESCE(m.display_name, 'Staff') AS recorded_by_name
                FROM (SELECT f.* ${matching}
                       ORDER BY (f.status = 'PENDING_APPROVAL') DESC, f.created_at DESC, f.id DESC
                       LIMIT ${norm.pageSize} OFFSET ${norm.offset}) page
                JOIN public.departments d ON d.tenant_id = ${actor.tenantId}::uuid AND d.id = page.department_id
                LEFT JOIN public.tenant_memberships m
                  ON m.tenant_id = ${actor.tenantId}::uuid AND m.id = page.created_by_membership_id
               ORDER BY (page.status = 'PENDING_APPROVAL') DESC, page.created_at DESC, page.id DESC`),
          );
          return rows.map((row): FinanceMovementDto => ({
            id: row.id,
            source: row.source,
            amount: row.amount_text,
            currency: row.currency,
            method: row.method,
            number: row.number,
            orderId: row.order_id,
            customerName: row.customer_name,
            category: row.category,
            reason: row.reason,
            reversalReason: row.reversal_reason,
            party: row.party,
            bankReference: row.bank_reference,
            departmentName: row.department_name,
            recordedByMembershipId: row.created_by_membership_id,
            recordedByName: row.recorded_by_name,
            status: row.status,
            version: row.version,
            reversal: row.reversal,
            reversible: row.reversible,
            awaitingReceipt: row.awaiting_receipt,
            at: new Date(row.created_at).toISOString(),
          }));
        },
        async () =>
          Number(
            extractRows<{ value: string }>(
              await tx.execute(sql`SELECT count(*) AS value ${matching}`),
            )[0]!.value,
          ),
        norm.page,
        norm.pageSize,
      ),
    );
  }

  /**
   * Reception's cash. The float is what was counted into the shift open when the period began, moved
   * on to that moment, or into the first shift opened during it.
   */
  private async cashTrail(
    tx: TenantTx,
    actor: ActorContext,
    inBranches: (column: SQL) => SQL,
    from: string,
    to: string,
  ): Promise<CashTrailDto | null> {
    const cash = (column: SQL, start: SQL, end: SQL) => sql`(
      COALESCE((SELECT SUM(p.amount) FROM public.payments p
                 WHERE p.tenant_id = ${actor.tenantId}::uuid AND p.department_id = ${column}
                   AND p.tender_type = 'CASH' AND p.created_at >= ${start} AND p.created_at < ${end}), 0)
      + COALESCE((SELECT SUM(r.amount) FROM public.cash_receipts r
                 WHERE r.tenant_id = ${actor.tenantId}::uuid AND r.department_id = ${column}
                   AND r.method = 'CASH' AND r.created_at >= ${start} AND r.created_at < ${end}), 0))`;
    const out = (column: SQL, start: SQL, end: SQL, kind: SQL) => sql`
      COALESCE((SELECT SUM(e.amount) FROM public.cash_expenses e
                 WHERE e.tenant_id = ${actor.tenantId}::uuid AND e.department_id = ${column}
                   AND e.method = 'CASH' AND e.status IN ('APPROVED', 'REVERSED') AND ${kind}
                   AND e.created_at >= ${start} AND e.created_at < ${end}), 0)`;
    const start = sql`${from}::timestamptz`;
    const end = sql`${to}::timestamptz`;
    const dept = sql`s.department_id`;
    const [row] = extractRows<{
      shifts: string;
      opening: string;
      taken: string;
      paid_out: string;
      given: string;
    }>(
      await tx.execute(sql`
        WITH s AS (
          SELECT DISTINCT ON (s.department_id) s.department_id, s.opened_at,
                 COALESCE((SELECT c.counted FROM public.shift_counts c
                            WHERE c.tenant_id = s.tenant_id AND c.shift_id = s.id
                              AND c.phase = 'OPENING' AND c.kind = 'CASH' LIMIT 1), 0) AS counted
            FROM public.shifts s
            JOIN public.departments d ON d.tenant_id = s.tenant_id AND d.id = s.department_id
           WHERE s.tenant_id = ${actor.tenantId}::uuid AND d.type = 'RECEPTION'
             AND ${inBranches(sql`s.branch_id`)}
             AND s.opened_at < ${end} AND (s.sealed_at IS NULL OR s.sealed_at > ${start})
           ORDER BY s.department_id, s.opened_at)
        SELECT count(*) AS shifts,
               COALESCE(SUM(s.counted + CASE WHEN s.opened_at < ${start} THEN
                 ${cash(dept, sql`s.opened_at`, start)} - ${out(dept, sql`s.opened_at`, start, sql`TRUE`)}
                 ELSE 0 END), 0)::numeric(19,4)::text AS opening,
               COALESCE(SUM(${cash(dept, start, end)}), 0)::numeric(19,4)::text AS taken,
               COALESCE(SUM(${out(dept, start, end, sql`e.kind = 'SPENDING'`)}), 0)::numeric(19,4)::text AS paid_out,
               COALESCE(SUM(${out(dept, start, end, sql`e.kind = 'HANDOVER'`)}), 0)::numeric(19,4)::text AS given
          FROM s`),
    );
    if (!Number(row!.shifts)) return null;
    return {
      openingFloat: row!.opening,
      cashTaken: row!.taken,
      paidOut: row!.paid_out,
      givenToSomeone: row!.given,
      left: fromScaled(
        toScaled(row!.opening) +
          toScaled(row!.taken) -
          toScaled(row!.paid_out) -
          toScaled(row!.given),
      ),
    };
  }

  private period({ from, to }: { from: string; to: string }) {
    if (new Date(from) >= new Date(to))
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'The period must end after it starts.',
      });
    return { from, to };
  }

  /** Owners see every branch and managers their own; nobody else holds this money. */
  private branches(actor: ActorContext, branchId?: string) {
    const owner = actor.baseRoleKey === BASE_ROLE_KEYS.OWNER;
    if (!owner && actor.baseRoleKey !== BASE_ROLE_KEYS.MANAGER)
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'Only the owner and managers see all money.',
      });
    if (branchId && !owner && !actor.branchIds.includes(branchId))
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You do not have access to this branch.',
      });
    const ids = branchId ? [branchId] : owner ? null : [...actor.branchIds];
    return (column: SQL): SQL =>
      ids === null
        ? sql`TRUE`
        : ids.length
          ? sql`${column} IN (${sql.join(
              ids.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})`
          : sql`FALSE`;
  }
}
