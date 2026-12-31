import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type ActivityItemDto,
  type ActivityType,
  type KeysetPage,
} from '@repo/shared';
import { sql, type SQL } from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { extractRows } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { toCsv } from '../reports/reports.rules.js';
import type { ListActivityQueryDto } from './activity.dto.js';
import {
  decodeActivityCursor,
  encodeActivityCursor,
  toActivityItemDto,
} from './activity.mapper.js';

interface RawActivityRow {
  id: string;
  source: string;
  type: ActivityType;
  occurred_at: Date | string;
  title: string;
  actor_name: string;
  detail: string | null;
  amount: string | null;
  currency: string | null;
  status: string;
  target_kind: string;
  target_id: string;
  department_name: string;
}

@Injectable()
export class ActivityService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
  ) {}

  async list(
    actor: ActorContext,
    query: ListActivityQueryDto,
  ): Promise<KeysetPage<ActivityItemDto>> {
    const limit = query.limit ?? 50;
    const cursor = query.cursor ? decodeActivityCursor(query.cursor) : null;
    if (query.cursor && !cursor) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Invalid activity cursor.',
      });
    }

    const canProc = actor.permissions.has(PERMISSION_KEYS.PROCUREMENT_READ);
    const canLedger = actor.permissions.has(
      PERMISSION_KEYS.CUSTOMERS_LEDGER_READ,
    );
    // Whoever runs a till sees their own department's cash records.
    const canCash =
      canLedger || actor.permissions.has(PERMISSION_KEYS.EXPENSES_READ);
    const canCount = actor.permissions.has(PERMISSION_KEYS.INVENTORY_COUNT);
    const canAdjust = actor.permissions.has(PERMISSION_KEYS.INVENTORY_ADJUST);
    const canShifts = actor.permissions.has(PERMISSION_KEYS.SHIFTS_READ);
    const canProduce = actor.permissions.has(PERMISSION_KEYS.PRODUCTION_READ);
    const canAccept = actor.permissions.has(PERMISSION_KEYS.TRANSFER_ACCEPT);
    const canFulfil = actor.permissions.has(PERMISSION_KEYS.FULFILLMENT_READ);

    if (
      !canProc &&
      !canCash &&
      !canCount &&
      !canAdjust &&
      !canShifts &&
      !canProduce &&
      !canAccept &&
      !canFulfil
    ) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You do not have permission to view department activity.',
      });
    }

    if (
      actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER &&
      actor.departmentIds.length === 0
    ) {
      return { data: [], page: { limit, nextCursor: null } };
    }

    const deptIds = [...actor.departmentIds];
    const deptFilter = (col: SQL) =>
      actor.baseRoleKey === BASE_ROLE_KEYS.OWNER
        ? sql`TRUE`
        : sql`${col} IN (${sql.join(
            deptIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`;

    const branches: SQL[] = [];
    if (canProc) {
      branches.push(sql`
        SELECT r.id::text AS id, 'receipt'::text AS source,
               CASE WHEN r.reverses_receipt_id IS NOT NULL THEN 'RECEIPT_REVERSED' ELSE 'RECEIPT_POSTED' END AS type,
               date_trunc('milliseconds', r.created_at) AS occurred_at,
               (r.number || CASE WHEN r.reverses_receipt_id IS NOT NULL THEN ' reversed a delivery' ELSE ' received' END) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               (SELECT concat_ws(' from ', string_agg(trim_scale(l.quantity)::text || ' ' || i.name, ', ' ORDER BY i.name), sup.name)
                  FROM public.procurement_receipt_lines l
                  JOIN public.catalog_items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
                 WHERE l.tenant_id = r.tenant_id AND l.receipt_id = r.id) AS detail,
               r.total_amount::text AS amount, r.currency AS currency,
               r.status AS status, 'receipt'::text AS target_kind, r.id::text AS target_id, r.department_id AS department_id
          FROM public.procurement_receipts r
          JOIN public.suppliers sup ON sup.tenant_id = r.tenant_id AND sup.id = r.supplier_id
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = r.tenant_id AND m.id = r.created_by_membership_id
         WHERE r.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`r.department_id`)}
      `);
      branches.push(sql`
        SELECT p.id::text AS id, 'po'::text AS source,
               CASE WHEN p.status = 'CANCELLED' THEN 'PO_CANCELLED' ELSE 'PO_RAISED' END AS type,
               date_trunc('milliseconds', p.created_at) AS occurred_at,
               (p.number || CASE WHEN p.status = 'CANCELLED' THEN ' raised, then cancelled' ELSE ' raised' END) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               (SELECT concat_ws(' from ', string_agg(trim_scale(l.quantity)::text || ' ' || i.name, ', ' ORDER BY i.name), sup.name)
                  FROM public.purchase_order_lines l
                  JOIN public.catalog_items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
                 WHERE l.tenant_id = p.tenant_id AND l.purchase_order_id = p.id) AS detail,
               NULL::text AS amount, NULL::text AS currency,
               p.status AS status, 'purchase_order'::text AS target_kind, p.id::text AS target_id, p.department_id AS department_id
          FROM public.purchase_orders p
          JOIN public.suppliers sup ON sup.tenant_id = p.tenant_id AND sup.id = p.supplier_id
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = p.tenant_id AND m.id = p.created_by_membership_id
         WHERE p.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`p.department_id`)}
      `);
    }
    if (canCash) {
      branches.push(sql`
        SELECT e.id::text AS id, 'expense'::text AS source,
               CASE
                 WHEN e.kind = 'HANDOVER' AND e.status = 'APPROVED' AND e.reverses_expense_id IS NULL
                   THEN 'CASH_HANDED_OVER'
                 WHEN e.status = 'APPROVED' THEN 'CASH_APPROVED'
                 WHEN e.status = 'REJECTED' THEN 'CASH_REJECTED'
                 WHEN e.status = 'REVERSED' THEN 'CASH_REVERSED'
                 ELSE 'CASH_RECORDED'
               END AS type,
               date_trunc('milliseconds', e.created_at) AS occurred_at,
               CASE WHEN e.reverses_expense_id IS NOT NULL THEN 'Cash record put back ' || e.number
                    ELSE 'Cash taken out ' || e.number END AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               CASE WHEN e.kind = 'HANDOVER' THEN concat_ws(', ', 'Given to ' || e.payee, e.reason) ELSE concat_ws(', ', e.reason, 'paid to ' || e.payee) END AS detail,
               e.amount::text AS amount, e.currency AS currency,
               e.status AS status, 'expense'::text AS target_kind, e.id::text AS target_id, e.department_id AS department_id
          FROM public.cash_expenses e
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = e.tenant_id AND m.id = e.created_by_membership_id
         WHERE e.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`e.department_id`)}
      `);
    }
    if (canLedger) {
      branches.push(sql`
        SELECT i.id::text AS id, 'income'::text AS source,
               CASE WHEN i.reverses_receipt_id IS NOT NULL THEN 'INCOME_REVERSED' ELSE 'INCOME_RECORDED' END AS type,
               date_trunc('milliseconds', i.created_at) AS occurred_at,
               (i.number || CASE WHEN i.reverses_receipt_id IS NOT NULL THEN ' put back' ELSE ' money received' END) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               concat_ws(', ', i.reason, 'from ' || i.payer) AS detail,
               i.amount::text AS amount, i.currency AS currency,
               'RECORDED'::text AS status, 'income'::text AS target_kind, i.id::text AS target_id, i.department_id AS department_id
          FROM public.cash_receipts i
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = i.tenant_id AND m.id = i.created_by_membership_id
         WHERE i.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`i.department_id`)}
      `);
    }
    if (canCount) {
      branches.push(sql`
        SELECT c.id::text AS id, 'count'::text AS source,
               'COUNT_RECORDED'::text AS type,
               date_trunc('milliseconds', c.created_at) AS occurred_at,
               ('Stock count ' || c.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               NULL::text AS detail,
               NULL::text AS amount, NULL::text AS currency,
               'RECORDED'::text AS status, 'count'::text AS target_kind, c.id::text AS target_id, c.department_id AS department_id
          FROM public.stock_counts c
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = c.tenant_id AND m.id = c.created_by_membership_id
         WHERE c.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`c.department_id`)}
      `);
    }
    if (canAdjust) {
      branches.push(sql`
        SELECT a.id::text AS id, 'adjustment'::text AS source,
               'STOCK_ADJUSTED'::text AS type,
               date_trunc('milliseconds', a.created_at) AS occurred_at,
               ('Adjustment ' || a.number) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               (SELECT concat_ws(', ', CASE WHEN a.quantity_delta > 0 THEN '+' ELSE '' END || trim_scale(a.quantity_delta)::text || ' ' || i.name, a.reason)
                  FROM public.catalog_items i WHERE i.tenant_id = a.tenant_id AND i.id = a.item_id) AS detail,
               NULL::text AS amount, NULL::text AS currency,
               'POSTED'::text AS status, 'adjustment'::text AS target_kind, a.id::text AS target_id, a.department_id AS department_id
          FROM public.inventory_adjustments a
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = a.tenant_id AND m.id = a.created_by_membership_id
         WHERE a.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`a.department_id`)}
      `);
    }
    if (canLedger) {
      const orderEvent = (
        type: 'ORDER_TAKEN' | 'ORDER_SENT' | 'ORDER_CANCELLED',
        at: SQL,
        by: SQL,
        verb: string,
        detail: SQL,
      ) => sql`
        SELECT o.id::text AS id, ${type.toLowerCase()}::text AS source,
               ${type}::text AS type,
               date_trunc('milliseconds', ${at}) AS occurred_at,
               (o.number || ${` ${verb}`}::text) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               ${detail} AS detail,
               o.total_amount::text AS amount, o.currency AS currency,
               o.status AS status, 'order'::text AS target_kind, o.id::text AS target_id, o.department_id AS department_id
          FROM public.orders o
          LEFT JOIN public.customers c
            ON c.tenant_id = o.tenant_id AND c.id = o.customer_id
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = o.tenant_id AND m.id = ${by}
         WHERE o.tenant_id = ${actor.tenantId}::uuid
           AND ${at} IS NOT NULL
           AND ${deptFilter(sql`o.department_id`)}
      `;
      const customer = sql`COALESCE(c.display_name, 'Walk-in customer')`;
      branches.push(
        orderEvent(
          'ORDER_TAKEN',
          sql`o.created_at`,
          sql`o.created_by_membership_id`,
          'taken',
          customer,
        ),
        orderEvent(
          'ORDER_SENT',
          sql`o.pushed_at`,
          sql`o.pushed_by_membership_id`,
          'sent to Dispatch',
          customer,
        ),
        orderEvent(
          'ORDER_CANCELLED',
          sql`o.cancelled_at`,
          sql`o.cancelled_by_membership_id`,
          'cancelled',
          sql`COALESCE(o.cancel_reason, ${customer})`,
        ),
        sql`
        SELECT p.id::text AS id, 'payment'::text AS source,
               CASE WHEN p.reverses_payment_id IS NOT NULL THEN 'PAYMENT_REVERSED'
                    WHEN p.purpose = 'DEBT_REPAYMENT' THEN 'REPAYMENT_TAKEN'
                    ELSE 'PAYMENT_TAKEN' END AS type,
               date_trunc('milliseconds', p.created_at) AS occurred_at,
               CASE WHEN p.reverses_payment_id IS NOT NULL THEN 'Payment returned on ' || o.number
                    WHEN p.purpose = 'DEBT_REPAYMENT' THEN 'Repayment from ' || ${customer}
                    WHEN p.tender_type = 'DEBT' THEN o.number || ' put on credit'
                    ELSE 'Payment for ' || o.number END AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               CASE p.tender_type WHEN 'CASH' THEN 'Cash' WHEN 'TRANSFER' THEN 'Bank transfer' ELSE ${customer} END AS detail,
               p.amount::text AS amount, p.currency AS currency,
               'RECORDED'::text AS status,
               CASE WHEN p.order_id IS NULL THEN 'customer' ELSE 'order' END AS target_kind,
               COALESCE(p.order_id, p.customer_id)::text AS target_id, p.department_id AS department_id
          FROM public.payments p
          LEFT JOIN public.orders o
            ON o.tenant_id = p.tenant_id AND o.id = p.order_id
          LEFT JOIN public.customers c
            ON c.tenant_id = p.tenant_id AND c.id = COALESCE(p.customer_id, o.customer_id)
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = p.tenant_id AND m.id = p.created_by_membership_id
         WHERE p.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`p.department_id`)}
      `,
      );
    }
    if (canProduce) {
      // `148 Family Loaf, 80 Butter Rolls`; a quantity reads without its trailing zeros.
      const made = sql`(
        SELECT string_agg(trim_scale(o.quantity)::text || ' ' || i.name, ', ' ORDER BY i.name)
          FROM public.production_batch_outputs o
          JOIN public.catalog_items i ON i.tenant_id = o.tenant_id AND i.id = o.item_id
         WHERE o.tenant_id = b.tenant_id AND o.batch_id = b.id)`;
      const wasted = sql`(
        SELECT string_agg(trim_scale(w.quantity)::text || ' ' || i.name || ' wasted', ', ' ORDER BY i.name)
          FROM public.production_batch_waste w
          JOIN public.catalog_items i ON i.tenant_id = w.tenant_id AND i.id = w.item_id
         WHERE w.tenant_id = b.tenant_id AND w.batch_id = b.id)`;
      const batchRows = (row: {
        source: string;
        type: ActivityType;
        at: SQL;
        title: SQL;
        detail: SQL;
        by: SQL;
        when?: SQL;
        join?: SQL;
      }) => sql`
        SELECT b.id::text AS id, ${row.source}::text AS source,
               ${row.type}::text AS type,
               date_trunc('milliseconds', ${row.at}) AS occurred_at,
               ${row.title} AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               ${row.detail} AS detail,
               NULL::text AS amount, NULL::text AS currency,
               b.status AS status, 'batch'::text AS target_kind, b.id::text AS target_id, b.department_id AS department_id
          FROM public.production_batches b
          ${row.join ?? sql``}
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = b.tenant_id AND m.id = ${row.by}
         WHERE b.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`b.department_id`)}
           ${row.when ?? sql``}
      `;
      branches.push(
        batchRows({
          source: 'batch',
          type: 'BATCH_RECORDED',
          at: sql`b.created_at`,
          title: sql`(b.number || ' recorded')`,
          detail: sql`concat_ws(', ', ${made}, ${wasted}, b.difference_reason)`,
          by: sql`b.created_by_membership_id`,
        }),
        batchRows({
          source: 'batch_sent',
          type: 'BATCH_SENT',
          at: sql`t.created_at`,
          title: sql`(b.number || ' sent to Dispatch')`,
          detail: made,
          by: sql`COALESCE(t.sent_by_membership_id, b.created_by_membership_id)`,
          join: sql`JOIN public.stock_transfers t ON t.tenant_id = b.tenant_id AND t.batch_id = b.id`,
        }),
        batchRows({
          source: 'batch_reversed',
          type: 'BATCH_REVERSED',
          at: sql`b.reversed_at`,
          title: sql`(b.number || ' reversed')`,
          detail: sql`b.reversal_reason`,
          by: sql`b.reversed_by_membership_id`,
          when: sql`AND b.reversed_at IS NOT NULL`,
        }),
      );
    }
    if (canAccept) {
      const counted = sql`(
        SELECT string_agg(trim_scale(l.accepted_quantity)::text || ' ' || i.name, ', ' ORDER BY i.name)
          FROM public.stock_transfer_lines l
          JOIN public.catalog_items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
         WHERE l.tenant_id = t.tenant_id AND l.transfer_id = t.id)`;
      branches.push(sql`
        SELECT t.id::text AS id, 'transfer'::text AS source,
               'TRANSFER_ACCEPTED'::text AS type,
               date_trunc('milliseconds', t.accepted_at) AS occurred_at,
               (t.number || CASE WHEN t.status = 'ACCEPTED' THEN ' accepted'
                                 ELSE ' accepted with a difference' END) AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               concat_ws(', ', ${counted}, t.discrepancy_reason) AS detail,
               NULL::text AS amount, NULL::text AS currency,
               t.status AS status, 'transfer'::text AS target_kind, t.id::text AS target_id, t.destination_department_id AS department_id
          FROM public.stock_transfers t
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = t.tenant_id AND m.id = t.accepted_by_membership_id
         WHERE t.tenant_id = ${actor.tenantId}::uuid
           AND t.accepted_at IS NOT NULL
           AND ${deptFilter(sql`t.destination_department_id`)}
      `);
    }
    if (canFulfil) {
      // Dispatch sees what left and for whom, never what it was worth.
      const left = sql`(
        SELECT string_agg(trim_scale(l.quantity)::text || ' ' || i.name, ', ' ORDER BY i.name)
          FROM public.order_items l
          JOIN public.catalog_items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
         WHERE l.tenant_id = o.tenant_id AND l.order_id = o.id)`;
      branches.push(sql`
        SELECT o.id::text AS id, 'order_fulfilled'::text AS source,
               'ORDER_FULFILLED'::text AS type,
               date_trunc('milliseconds', o.fulfilled_at) AS occurred_at,
               (o.number || ' fulfilled') AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               concat_ws(', ', ${left}, COALESCE(c.display_name, 'Walk-in customer')) AS detail,
               NULL::text AS amount, NULL::text AS currency,
               o.status AS status, 'fulfilment'::text AS target_kind, o.id::text AS target_id, o.dispatch_department_id AS department_id
          FROM public.orders o
          LEFT JOIN public.customers c
            ON c.tenant_id = o.tenant_id AND c.id = o.customer_id
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = o.tenant_id AND m.id = o.fulfilled_by_membership_id
         WHERE o.tenant_id = ${actor.tenantId}::uuid
           AND o.fulfilled_at IS NOT NULL
           AND ${deptFilter(sql`o.dispatch_department_id`)}
      `);
    }
    if (canShifts) {
      // Only people who handle cash see what the drawer opened with.
      const float = canCash
        ? sql`(SELECT k.counted::text FROM public.shift_counts k
                WHERE k.tenant_id = s.tenant_id AND k.shift_id = s.id
                  AND k.phase = 'OPENING' AND k.kind = 'CASH' LIMIT 1)`
        : sql`NULL::text`;
      // The drawer count each handover signature was about; a disputed one may be counted again.
      const counted = canCash
        ? sql`(SELECT k.counted::text FROM public.shift_counts k
                WHERE k.tenant_id = h.tenant_id AND k.shift_id = h.shift_id
                  AND k.phase = 'CLOSING' AND k.kind = 'CASH'
                  AND k.created_at <= h.signed_at
                ORDER BY k.created_at DESC LIMIT 1)`
        : sql`NULL::text`;
      const currency = canCash
        ? sql`(SELECT t.default_currency FROM public.tenants t WHERE t.id = s.tenant_id)`
        : sql`NULL::text`;
      branches.push(sql`
        SELECT s.id::text AS id, 'shift'::text AS source,
               'SHIFT_OPENED'::text AS type,
               date_trunc('milliseconds', s.opened_at) AS occurred_at,
               'Shift opened' AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               NULL::text AS detail,
               ${float} AS amount, ${currency} AS currency,
               s.status AS status, 'shift'::text AS target_kind, s.id::text AS target_id, s.department_id AS department_id
          FROM public.shifts s
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = s.tenant_id AND m.id = s.opened_by_membership_id
         WHERE s.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`s.department_id`)}
      `);
      branches.push(sql`
        SELECT h.id::text AS id, 'signature'::text AS source,
               CASE h.decision
                 WHEN 'SUBMITTED' THEN 'HANDOVER_SUBMITTED'
                 WHEN 'DISPUTED' THEN 'HANDOVER_DISPUTED'
                 ELSE 'SHIFT_SEALED'
               END AS type,
               date_trunc('milliseconds', h.signed_at) AS occurred_at,
               CASE h.decision
                 WHEN 'SUBMITTED' THEN 'Counted for handover'
                 WHEN 'DISPUTED' THEN 'Problem reported at handover'
                 ELSE 'Handover accepted, shift closed'
               END AS title,
               COALESCE(m.display_name, 'Staff') AS actor_name,
               ${canCash ? sql`h.comment` : sql`NULL::text`} AS detail,
               ${counted} AS amount, ${currency} AS currency,
               h.decision AS status, 'shift'::text AS target_kind, s.id::text AS target_id, s.department_id AS department_id
          FROM public.handover_signatures h
          JOIN public.shifts s
            ON s.tenant_id = h.tenant_id AND s.id = h.shift_id
          LEFT JOIN public.tenant_memberships m
            ON m.tenant_id = h.tenant_id AND m.id = h.membership_id
         WHERE h.tenant_id = ${actor.tenantId}::uuid
           AND ${deptFilter(sql`s.department_id`)}
      `);
    }

    const unionSql = sql.join(branches, sql` UNION ALL `);
    const typeFilter =
      query.types && query.types.length > 0
        ? sql`AND act.type IN (${sql.join(
            query.types.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``;
    const fromFilter = query.from
      ? sql`AND act.occurred_at >= ${query.from}::timestamptz`
      : sql``;
    const toFilter = query.to
      ? sql`AND act.occurred_at < ${query.to}::timestamptz`
      : sql``;
    const departmentFilter = query.departmentId
      ? sql`AND act.department_id = ${query.departmentId}::uuid`
      : sql``;
    const pattern = query.q ? `%${query.q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const searchFilter = pattern
      ? sql`AND (act.title ILIKE ${pattern} OR act.detail ILIKE ${pattern} OR act.actor_name ILIKE ${pattern})`
      : sql``;
    const cursorFilter = cursor
      ? sql`AND (act.occurred_at, act.source, act.id) < (${cursor.occurredAt}::timestamptz, ${cursor.source}, ${cursor.id})`
      : sql``;

    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const result = await tx.execute(sql`
        SELECT act.*, d.name AS department_name
          FROM (${unionSql}) act
          JOIN public.departments d
            ON d.tenant_id = ${actor.tenantId}::uuid AND d.id = act.department_id
         WHERE TRUE
           ${typeFilter}
           ${fromFilter}
           ${toFilter}
           ${departmentFilter}
           ${searchFilter}
           ${cursorFilter}
         ORDER BY act.occurred_at DESC, act.source DESC, act.id DESC
         LIMIT ${limit + 1}
      `);
      const rows = extractRows<RawActivityRow>(result);
      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        data: pageRows.map((row) =>
          toActivityItemDto({
            id: row.id,
            type: row.type,
            occurredAt:
              row.occurred_at instanceof Date
                ? row.occurred_at
                : new Date(row.occurred_at),
            title: row.title,
            actorName: row.actor_name,
            departmentName: row.department_name,
            detail: row.detail,
            amount: row.amount,
            currency: row.currency,
            status: row.status,
            targetKind: row.target_kind,
            targetId: row.target_id,
          }),
        ),
        page: {
          limit,
          nextCursor:
            hasMore && last
              ? encodeActivityCursor({
                  occurredAt: (last.occurred_at instanceof Date
                    ? last.occurred_at
                    : new Date(last.occurred_at)
                  ).toISOString(),
                  source: last.source,
                  id: last.id,
                })
              : null,
        },
      };
    });
  }

  /**
   * Exports filtered activity rows as a formula-safe CSV (max 10,000 rows; ADM-05.5).
   */
  async csv(actor: ActorContext, query: ListActivityQueryDto): Promise<string> {
    if (!actor.permissions.has(PERMISSION_KEYS.AUDIT_READ)) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You do not have permission to download logs.',
      });
    }
    const maxRows = 10_000;
    const collected: ActivityItemDto[] = [];
    let cursor: string | undefined = undefined;
    while (true) {
      const page = await this.list(actor, { ...query, cursor, limit: 100 });
      collected.push(...page.data);
      if (collected.length > maxRows) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'Too many log rows to download at once. Choose a shorter date range.',
        });
      }
      if (!page.page.nextCursor) break;
      cursor = page.page.nextCursor;
    }
    return toCsv(
      ['Time', 'Department', 'Person', 'Action', 'Detail', 'Amount', 'Status'],
      collected.map((item) => [
        item.occurredAt,
        item.departmentName,
        item.actorName,
        item.title,
        item.detail ?? '',
        item.amount ?? '',
        item.status,
      ]),
    );
  }
}
