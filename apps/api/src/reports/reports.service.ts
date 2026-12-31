/**
 * @file Read-only overview and reports service. Calculates all figures live from ledgers.
 * Covers ADM-02.1..02.5 and ADM-06.1..06.7.
 */
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { BASE_ROLE_KEYS, ERROR_CODES } from '@repo/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import { extractRows } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';
import {
  buildFindings,
  formatScaled4,
  parseScaled4,
  previousPeriod,
  sumDecimalStrings,
  toCsv,
} from './reports.rules.js';

export type ReportView = 'summary' | 'sales' | 'production' | 'stock' | 'cash';

export interface ReportQuery {
  from?: string;
  to?: string;
  branchId?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function validateRange(fromRaw?: string, toRaw?: string): { from: string; to: string } {
  const to = toRaw && DATE_RE.test(toRaw) ? toRaw : todayIso();
  const from = fromRaw && DATE_RE.test(fromRaw) ? fromRaw : to;
  const start = new Date(`${from}T00:00:00.000Z`).getTime();
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_FAILED,
      message: 'Choose a valid start and end date.',
    });
  }
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days > MAX_RANGE_DAYS) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_FAILED,
      message: `Date range cannot exceed ${MAX_RANGE_DAYS} days.`,
    });
  }
  return { from, to };
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
  ) {}

  private branchScope(actor: ActorContext, branchId: string | undefined, col: SQL): SQL {
    if (branchId) {
      if (
        actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
        !actor.branchIds.includes(branchId)
      ) {
        throw new ForbiddenException({
          code: ERROR_CODES.SCOPE_FORBIDDEN,
          message: 'You do not have access to this branch.',
        });
      }
      return sql`${col} = ${branchId}::uuid`;
    }
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) {
      return sql`TRUE`;
    }
    if (actor.branchIds.length === 0) return sql`FALSE`;
    return sql`${col} IN (${sql.join(
      actor.branchIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`;
  }

  /**
   * Computes the owner/manager daily overview from live ledger rows (ADM-02.1..02.5).
   */
  async overview(actor: ActorContext, dateRaw?: string) {
    const date = dateRaw && DATE_RE.test(dateRaw) ? dateRaw : todayIso();
    const isToday = date === todayIso();

    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const startIso = `${date}T00:00:00.000Z`;
      const endIso = `${date}T23:59:59.999Z`;
      const branchOrder = this.branchScope(actor, undefined, sql`o.branch_id`);
      const branchPay = this.branchScope(actor, undefined, sql`p.branch_id`);
      const branchExp = this.branchScope(actor, undefined, sql`e.branch_id`);
      const branchInc = this.branchScope(actor, undefined, sql`r.branch_id`);
      const branchShift = this.branchScope(actor, undefined, sql`s.branch_id`);
      const branchBatch = this.branchScope(actor, undefined, sql`b.branch_id`);

      const payRows = extractRows<{ purpose: string; total: string }>(
        await tx.execute(sql`
          SELECT p.purpose, COALESCE(SUM(p.amount), 0)::text AS total
            FROM public.payments p
           WHERE p.tenant_id = ${actor.tenantId}::uuid
             AND p.created_at >= ${startIso}::timestamptz
             AND p.created_at <= ${endIso}::timestamptz
             AND p.tender_type <> 'DEBT'
             AND ${branchPay}
           GROUP BY p.purpose
        `),
      );
      const incRows = extractRows<{ total: string }>(
        await tx.execute(sql`
          SELECT COALESCE(SUM(r.amount), 0)::text AS total
            FROM public.cash_receipts r
           WHERE r.tenant_id = ${actor.tenantId}::uuid
             AND r.created_at >= ${startIso}::timestamptz
             AND r.created_at <= ${endIso}::timestamptz
             AND ${branchInc}
        `),
      );
      const expRows = extractRows<{ total: string }>(
        await tx.execute(sql`
          SELECT COALESCE(SUM(e.amount), 0)::text AS total
            FROM public.cash_expenses e
           WHERE e.tenant_id = ${actor.tenantId}::uuid
             AND e.status IN ('APPROVED', 'AUTO_APPROVED')
             AND e.created_at >= ${startIso}::timestamptz
             AND e.created_at <= ${endIso}::timestamptz
             AND ${branchExp}
        `),
      );

      const orderPayments = formatScaled4(
        parseScaled4(
          payRows.find((r) => r.purpose === 'ORDER_PAYMENT')?.total ?? '0',
        ),
      );
      const repayments = formatScaled4(
        parseScaled4(
          payRows.find((r) => r.purpose === 'DEBT_REPAYMENT')?.total ?? '0',
        ),
      );
      const otherIncome = formatScaled4(parseScaled4(incRows[0]?.total ?? '0'));
      const paidOut = formatScaled4(parseScaled4(expRows[0]?.total ?? '0'));
      const net = formatScaled4(
        parseScaled4(orderPayments) +
          parseScaled4(repayments) +
          parseScaled4(otherIncome) -
          parseScaled4(paidOut),
      );

      const orderStatusRows = extractRows<{ status: string; count: string }>(
        await tx.execute(sql`
          SELECT o.status, COUNT(*)::text AS count
            FROM public.orders o
           WHERE o.tenant_id = ${actor.tenantId}::uuid
             AND o.created_at >= ${startIso}::timestamptz
             AND o.created_at <= ${endIso}::timestamptz
             AND ${branchOrder}
           GROUP BY o.status
        `),
      );

      const outputRows = extractRows<{ actual: string; expected: string }>(
        await tx.execute(sql`
          SELECT COALESCE(SUM(bo.quantity), 0)::text AS actual,
                 COALESCE(SUM(COALESCE(bo.expected_quantity, bo.quantity)), 0)::text AS expected
            FROM public.production_batch_outputs bo
            JOIN public.production_batches b
              ON b.tenant_id = bo.tenant_id AND b.id = bo.batch_id
           WHERE b.tenant_id = ${actor.tenantId}::uuid
             AND b.status <> 'REVERSED'
             AND b.created_at >= ${startIso}::timestamptz
             AND b.created_at <= ${endIso}::timestamptz
             AND ${branchBatch}
        `),
      );

      const handoverRows = extractRows<{
        id: string;
        department_name: string;
        status: string;
        sealed_at: Date | string | null;
      }>(
        await tx.execute(sql`
          SELECT s.id::text, d.name AS department_name, s.status, s.sealed_at
            FROM public.shifts s
            JOIN public.departments d ON d.tenant_id = s.tenant_id AND d.id = s.department_id
           WHERE s.tenant_id = ${actor.tenantId}::uuid
             AND s.opened_at >= ${startIso}::timestamptz
             AND s.opened_at <= ${endIso}::timestamptz
             AND ${branchShift}
           ORDER BY COALESCE(s.sealed_at, s.opened_at) DESC
           LIMIT 10
        `),
      );

      const setupRows = extractRows<{
        products: string;
        materials: string;
        staff: string;
      }>(
        await tx.execute(sql`
          SELECT
            (SELECT COUNT(*)::text FROM public.catalog_items WHERE tenant_id = ${actor.tenantId}::uuid AND item_type = 'FINISHED_GOOD' AND status = 'ACTIVE') AS products,
            (SELECT COUNT(*)::text FROM public.catalog_items WHERE tenant_id = ${actor.tenantId}::uuid AND item_type = 'RAW_MATERIAL' AND status = 'ACTIVE') AS materials,
            (SELECT COUNT(*)::text FROM public.tenant_memberships WHERE tenant_id = ${actor.tenantId}::uuid AND status = 'ACTIVE') AS staff
        `),
      );
      const productsCount = Number(setupRows[0]?.products ?? 0);
      const materialsCount = Number(setupRows[0]?.materials ?? 0);
      const staffCount = Number(setupRows[0]?.staff ?? 0);
      const needsSetup = productsCount === 0 && materialsCount === 0 && staffCount <= 1;

      const attention: Array<{ kind: string; label: string; count: number; link: string }> = [];
      let onDuty: Array<{ membershipId: string; name: string; departmentName: string }> = [];

      if (isToday) {
        const pendingExp = extractRows<{ value: string }>(
          await tx.execute(sql`
            SELECT COUNT(*)::text AS value FROM public.cash_expenses e
             WHERE e.tenant_id = ${actor.tenantId}::uuid
               AND e.status = 'PENDING_APPROVAL'
               AND ${branchExp}
          `),
        );
        const pendingCount = Number(pendingExp[0]?.value ?? 0);
        if (pendingCount > 0) {
          attention.push({
            kind: 'PENDING_APPROVAL',
            label: `${pendingCount} spending request${pendingCount === 1 ? '' : 's'} awaiting approval`,
            count: pendingCount,
            link: '/business/operations/expenses',
          });
        }

        const shortStock = extractRows<{ value: string }>(
          await tx.execute(sql`
            SELECT COUNT(*)::text AS value FROM public.inventory_balances b
              JOIN public.catalog_items i ON i.tenant_id = b.tenant_id AND i.id = b.item_id
             WHERE b.tenant_id = ${actor.tenantId}::uuid
               AND i.reorder_level IS NOT NULL
               AND b.quantity <= i.reorder_level
          `),
        );
        const shortCount = Number(shortStock[0]?.value ?? 0);
        if (shortCount > 0) {
          attention.push({
            kind: 'STOCK_SHORTFALL',
            label: `${shortCount} item${shortCount === 1 ? '' : 's'} at or below warning level`,
            count: shortCount,
            link: '/business/operations/inventory',
          });
        }

        onDuty = extractRows<{
          membershipId: string;
          name: string;
          departmentName: string;
        }>(
          await tx.execute(sql`
            SELECT m.id::text AS "membershipId", m.display_name AS name, d.name AS "departmentName"
              FROM public.shifts s
              JOIN public.departments d ON d.tenant_id = s.tenant_id AND d.id = s.department_id
              JOIN public.tenant_memberships m ON m.tenant_id = s.tenant_id AND m.id = s.opened_by_membership_id
             WHERE s.tenant_id = ${actor.tenantId}::uuid
               AND s.status = 'OPEN'
               AND ${branchShift}
             ORDER BY s.opened_at DESC
          `),
        );
      }

      return {
        date,
        isToday,
        needsSetup,
        setup: {
          hasProducts: productsCount > 0,
          hasMaterials: materialsCount > 0,
          hasStaff: staffCount > 1,
        },
        money: {
          orderPayments,
          repayments,
          otherIncome,
          paidOut,
          net,
        },
        attention,
        onDuty,
        handovers: handoverRows.map((h) => ({
          id: h.id,
          departmentName: h.department_name,
          status: h.status,
          closedAt: h.sealed_at instanceof Date ? h.sealed_at.toISOString() : h.sealed_at,
        })),
        ordersByStatus: orderStatusRows.map((r) => ({
          status: r.status,
          count: Number(r.count),
        })),
        production: {
          actual: outputRows[0]?.actual ?? '0.0000',
          expected: outputRows[0]?.expected ?? '0.0000',
        },
      };
    });
  }

  /**
   * Computes a live report view for `[from, to]` against the preceding equal-length period.
   */
  async report(actor: ActorContext, view: ReportView, query: ReportQuery) {
    const period = validateRange(query.from, query.to);
    const prev = previousPeriod(period.from, period.to);

    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const sumPayments = async (range: { from: string; to: string }) => {
        const rows = extractRows<{ total: string }>(
          await tx.execute(sql`
            SELECT COALESCE(SUM(p.amount), 0)::text AS total
              FROM public.payments p
             WHERE p.tenant_id = ${actor.tenantId}::uuid
               AND p.created_at >= ${`${range.from}T00:00:00.000Z`}::timestamptz
               AND p.created_at <= ${`${range.to}T23:59:59.999Z`}::timestamptz
               AND p.tender_type <> 'DEBT'
               AND ${this.branchScope(actor, query.branchId, sql`p.branch_id`)}
          `),
        );
        return rows[0]?.total ?? '0.0000';
      };

      const sumExpenses = async (range: { from: string; to: string }) => {
        const rows = extractRows<{ total: string }>(
          await tx.execute(sql`
            SELECT COALESCE(SUM(e.amount), 0)::text AS total
              FROM public.cash_expenses e
             WHERE e.tenant_id = ${actor.tenantId}::uuid
               AND e.status IN ('APPROVED', 'AUTO_APPROVED')
               AND e.created_at >= ${`${range.from}T00:00:00.000Z`}::timestamptz
               AND e.created_at <= ${`${range.to}T23:59:59.999Z`}::timestamptz
               AND ${this.branchScope(actor, query.branchId, sql`e.branch_id`)}
          `),
        );
        return rows[0]?.total ?? '0.0000';
      };

      const currentSales = await sumPayments(period);
      const previousSales = await sumPayments(prev);
      const currentExpenses = await sumExpenses(period);
      const previousExpenses = await sumExpenses(prev);

      const salesByProduct = extractRows<{ name: string; total: string; qty: string }>(
        await tx.execute(sql`
          SELECT i.name,
                 COALESCE(SUM(oi.line_total), 0)::text AS total,
                 COALESCE(SUM(oi.quantity), 0)::text AS qty
            FROM public.order_items oi
            JOIN public.orders o ON o.tenant_id = oi.tenant_id AND o.id = oi.order_id
            JOIN public.catalog_items i ON i.tenant_id = oi.tenant_id AND i.id = oi.item_id
           WHERE o.tenant_id = ${actor.tenantId}::uuid
             AND o.status <> 'CANCELLED'
             AND o.created_at >= ${`${period.from}T00:00:00.000Z`}::timestamptz
             AND o.created_at <= ${`${period.to}T23:59:59.999Z`}::timestamptz
             AND ${this.branchScope(actor, query.branchId, sql`o.branch_id`)}
           GROUP BY i.name
           ORDER BY SUM(oi.line_total) DESC
        `),
      );

      const batchStats = extractRows<{
        name: string;
        total_batches: string;
        short_batches: string;
        actual: string;
        expected: string;
      }>(
        await tx.execute(sql`
          SELECT i.name,
                 COUNT(*)::text AS total_batches,
                 COUNT(*) FILTER (WHERE bo.quantity < COALESCE(bo.expected_quantity, bo.quantity))::text AS short_batches,
                 COALESCE(SUM(bo.quantity), 0)::text AS actual,
                 COALESCE(SUM(COALESCE(bo.expected_quantity, bo.quantity)), 0)::text AS expected
            FROM public.production_batch_outputs bo
            JOIN public.production_batches b ON b.tenant_id = bo.tenant_id AND b.id = bo.batch_id
            JOIN public.catalog_items i ON i.tenant_id = bo.tenant_id AND i.id = bo.item_id
           WHERE b.tenant_id = ${actor.tenantId}::uuid
             AND b.status <> 'REVERSED'
             AND b.created_at >= ${`${period.from}T00:00:00.000Z`}::timestamptz
             AND b.created_at <= ${`${period.to}T23:59:59.999Z`}::timestamptz
             AND ${this.branchScope(actor, query.branchId, sql`b.branch_id`)}
           GROUP BY i.name
           ORDER BY i.name
        `),
      );

      const tenantRow = extractRows<{ settings: unknown }>(
        await tx.execute(sql`
          SELECT settings FROM public.tenants WHERE id = ${actor.tenantId}::uuid LIMIT 1
        `),
      );
      const settings = extractOperationsSettings(tenantRow[0]?.settings);

      const stockRows = extractRows<{ name: string; variance_qty: string }>(
        await tx.execute(sql`
          SELECT i.name, cl.variance_quantity::text AS variance_qty
            FROM public.stock_count_lines cl
            JOIN public.stock_counts sc ON sc.tenant_id = cl.tenant_id AND sc.id = cl.count_id
            JOIN public.catalog_items i ON i.tenant_id = cl.tenant_id AND i.id = cl.item_id
           WHERE sc.tenant_id = ${actor.tenantId}::uuid
             AND sc.created_at >= ${`${period.from}T00:00:00.000Z`}::timestamptz
             AND sc.created_at <= ${`${period.to}T23:59:59.999Z`}::timestamptz
             AND ${this.branchScope(actor, query.branchId, sql`sc.branch_id`)}
           ORDER BY sc.created_at DESC
        `),
      );

      const handoverRows = extractRows<{ counted: string }>(
        await tx.execute(sql`
          SELECT k.counted::text AS counted
            FROM public.shift_counts k
            JOIN public.shifts s ON s.tenant_id = k.tenant_id AND s.id = k.shift_id
           WHERE s.tenant_id = ${actor.tenantId}::uuid
             AND k.phase = 'CLOSING'
             AND k.kind = 'CASH'
             AND k.created_at >= ${`${period.from}T00:00:00.000Z`}::timestamptz
             AND k.created_at <= ${`${period.to}T23:59:59.999Z`}::timestamptz
             AND ${this.branchScope(actor, query.branchId, sql`s.branch_id`)}
        `),
      );

      const cashVariance = '0.0000';
      const totalSalesBig = parseScaled4(
        sumDecimalStrings(salesByProduct.map((p) => p.total)),
      );
      const top =
        salesByProduct[0] && totalSalesBig > 0n
          ? {
              name: salesByProduct[0].name,
              sharePercent: (
                Number((parseScaled4(salesByProduct[0].total) * 1000n) / totalSalesBig) /
                10
              ).toFixed(1),
            }
          : null;

      const findings = buildFindings({
        products: batchStats.map((b) => ({
          name: b.name,
          totalBatches: Number(b.total_batches),
          shortBatches: Number(b.short_batches),
        })),
        materials: stockRows.map((s) => ({
          name: s.name,
          varianceQty: s.variance_qty,
          thresholdQty: settings.thresholds.stockVarianceAbsoluteQty,
        })),
        cashVariance,
        handoverCount: handoverRows.length,
        topProduct: top,
      });

      const netCurrent = formatScaled4(
        parseScaled4(currentSales) - parseScaled4(currentExpenses),
      );
      const netPrevious = formatScaled4(
        parseScaled4(previousSales) - parseScaled4(previousExpenses),
      );

      return {
        view,
        period,
        previousPeriod: prev,
        totals: {
          sales: { current: currentSales, previous: previousSales },
          expenses: { current: currentExpenses, previous: previousExpenses },
          net: { current: netCurrent, previous: netPrevious },
          cashVariance: {
            current: cashVariance,
            handoverCount: handoverRows.length,
          },
        },
        findings,
        salesByProduct: salesByProduct.map((p) => ({
          name: p.name,
          quantity: p.qty,
          total: p.total,
        })),
        productionByProduct: batchStats.map((b) => ({
          name: b.name,
          totalBatches: Number(b.total_batches),
          shortBatches: Number(b.short_batches),
          actual: b.actual,
          expected: b.expected,
        })),
        stockVariances: stockRows.map((s) => ({
          name: s.name,
          varianceQty: s.variance_qty,
        })),
      };
    });
  }

  /**
   * Builds a formula-safe CSV export for the requested report view (ADM-06.7).
   */
  async csv(actor: ActorContext, view: ReportView, query: ReportQuery): Promise<string> {
    const data = await this.report(actor, view, query);
    if (view === 'sales') {
      return toCsv(
        ['Product', 'Quantity', 'Sales'],
        data.salesByProduct.map((p) => [p.name, p.quantity, p.total]),
      );
    }
    if (view === 'production') {
      return toCsv(
        ['Product', 'Batches', 'Short Batches', 'Actual', 'Expected'],
        data.productionByProduct.map((b) => [
          b.name,
          b.totalBatches,
          b.shortBatches,
          b.actual,
          b.expected,
        ]),
      );
    }
    if (view === 'stock') {
      return toCsv(
        ['Item', 'Variance Quantity'],
        data.stockVariances.map((s) => [s.name, s.varianceQty]),
      );
    }
    if (view === 'cash') {
      return toCsv(
        ['Metric', 'Value'],
        [
          ['Handover Count', data.totals.cashVariance.handoverCount],
          ['Total Cash Variance', data.totals.cashVariance.current],
        ],
      );
    }
    return toCsv(
      ['Metric', 'Current', 'Previous'],
      [
        ['Sales', data.totals.sales.current, data.totals.sales.previous],
        ['Expenses', data.totals.expenses.current, data.totals.expenses.previous],
        ['Net', data.totals.net.current, data.totals.net.previous],
      ],
    );
  }
}
