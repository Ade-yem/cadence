/**
 * @file Stock views, physical counts and approved adjustments. No response carries cost or value.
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
  type AvailabilityDto,
  type InventoryAdjustmentDto,
  type InventoryBalanceDto,
  type InventoryMovementDto,
  type KeysetPage,
  type MovementType,
  type OffsetPage,
  type StockChangeDto,
  type StockCountDto,
  type StockHistoryRowDto,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { AuditService } from '../audit/audit.service.js';
import { liveShiftId } from '../shifts/live-shift.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  normalizeOffsetPagination,
  OffsetPaginationQueryDto,
  paginate,
} from '../common/pagination/index.js';
import { extractRows } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { Optional } from '@nestjs/common';
import { CapabilityService } from '../ledger/capability.service.js';
import { DocumentNumberService } from '../ledger/document-number.service.js';
import { InventoryLedgerService } from '../ledger/inventory-ledger.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseQuantity, toScaled } from '../ledger/money.js';
import type {
  BalanceQueryDto,
  CreateAdjustmentDto,
  CreateCountDto,
  MovementQueryDto,
  StockHistoryQueryDto,
} from './inventory.dto.js';

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

/** The number on the record behind a movement `m`. */
const sourceNumber = sql`CASE m.source_type
  WHEN 'order' THEN (SELECT o.number FROM public.orders o
    WHERE o.tenant_id = m.tenant_id AND o.id = m.source_id)
  WHEN 'stock_transfer' THEN (SELECT t.number FROM public.stock_transfers t
    WHERE t.tenant_id = m.tenant_id AND t.id = m.source_id)
  WHEN 'procurement_receipt' THEN (SELECT r.number FROM public.procurement_receipts r
    WHERE r.tenant_id = m.tenant_id AND r.id = m.source_id)
  WHEN 'production_batch' THEN (SELECT b.number FROM public.production_batches b
    WHERE b.tenant_id = m.tenant_id AND b.id = m.source_id)
  WHEN 'inventory_adjustment' THEN (SELECT a.number FROM public.inventory_adjustments a
    WHERE a.tenant_id = m.tenant_id AND a.id = m.source_id)
END`;
const iso = (value: Date | string) => new Date(value).toISOString();

@Injectable()
export class InventoryService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
    @Optional() private readonly capabilities?: CapabilityService,
  ) {}

  balances(
    actor: ActorContext,
    query: BalanceQueryDto,
  ): Promise<OffsetPage<InventoryBalanceDto>> {
    const raw = actor.permissions.has(PERMISSION_KEYS.INVENTORY_RAW_READ);
    const finished = actor.permissions.has(PERMISSION_KEYS.INVENTORY_READ);
    if (!raw && !finished)
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You cannot view stock.',
      });

    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const balance = schema.inventoryBalances;
    const item = schema.catalogItems;
    const department = schema.departments;
    const none = sql`false`;
    const inBranches = actor.branchIds.length
      ? inArray(department.branchId, [...actor.branchIds])
      : none;
    const inDepartments = actor.departmentIds.length
      ? inArray(department.id, [...actor.departmentIds])
      : none;
    // Raw stock sits in stores that production staff are not assigned to, so it is branch-wide;
    // finished stock follows department scope. Managers see their branches, owners everything.
    const visible: (SQL | undefined)[] = [];
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) visible.push(sql`true`);
    else if (actor.baseRoleKey === BASE_ROLE_KEYS.MANAGER)
      visible.push(inBranches);
    else {
      if (raw) visible.push(and(eq(item.itemType, 'RAW_MATERIAL'), inBranches));
      if (finished)
        visible.push(and(eq(item.itemType, 'FINISHED_GOOD'), inDepartments));
    }
    const types = [
      ...(raw ? ['RAW_MATERIAL'] : []),
      ...(finished ? ['FINISHED_GOOD'] : []),
    ];

    const search = norm.search?.trim().replace(/[\\%_]/g, '\\$&');
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(balance.tenantId, actor.tenantId),
        inArray(item.itemType, types),
        or(...visible),
        query.departmentId
          ? eq(balance.departmentId, query.departmentId)
          : undefined,
        query.itemType ? eq(item.itemType, query.itemType) : undefined,
        search ? ilike(item.name, `%${search}%`) : undefined,
        query.low ? lte(balance.quantity, item.reorderLevel) : undefined,
      );
      const page = await paginate(
        () =>
          tx
            .select({
              departmentId: balance.departmentId,
              departmentName: department.name,
              itemId: balance.itemId,
              itemName: item.name,
              itemType: item.itemType,
              uom: item.uom,
              quantity: balance.quantity,
              reorderLevel: item.reorderLevel,
            })
            .from(balance)
            .innerJoin(item, eq(item.id, balance.itemId))
            .innerJoin(department, eq(department.id, balance.departmentId))
            .where(where)
            .orderBy(asc(department.name), asc(item.name), asc(balance.itemId))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () => {
          const [row] = await tx
            .select({ value: count() })
            .from(balance)
            .innerJoin(item, eq(item.id, balance.itemId))
            .innerJoin(department, eq(department.id, balance.departmentId))
            .where(where);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
      const changes = await this.lastChanges(tx, actor.tenantId, page.data);
      return {
        page: page.page,
        data: page.data.map((row) => ({
          ...row,
          low:
            row.reorderLevel !== null &&
            toScaled(row.quantity) <= toScaled(row.reorderLevel),
          lastChange: changes.get(`${row.departmentId}:${row.itemId}`) ?? null,
        })),
      };
    });
  }

  private async lastChanges(
    tx: TenantTx,
    tenantId: string,
    rows: { departmentId: string; itemId: string }[],
  ): Promise<Map<string, StockChangeDto>> {
    if (!rows.length) return new Map();
    const keys = sql.join(
      rows.map((r) => sql`(${r.departmentId}::uuid, ${r.itemId}::uuid)`),
      sql`, `,
    );
    const found = extractRows<{
      department_id: string;
      item_id: string;
      movement_type: string;
      created_at: Date | string;
      source_number: string | null;
    }>(
      await tx.execute(sql`
        SELECT m.department_id, m.item_id, m.movement_type, m.created_at,
               ${sourceNumber} AS source_number
          FROM (VALUES ${keys}) AS k(department_id, item_id)
         CROSS JOIN LATERAL (
           SELECT * FROM public.inventory_movements i
            WHERE i.tenant_id = ${tenantId}::uuid
              AND i.department_id = k.department_id AND i.item_id = k.item_id
            ORDER BY i.created_at DESC, i.id DESC
            LIMIT 1) m
      `),
    );
    return new Map(
      found.map((row) => [
        `${row.department_id}:${row.item_id}`,
        {
          movementType: row.movement_type as MovementType,
          sourceNumber: row.source_number,
          at: iso(row.created_at),
        },
      ]),
    );
  }

  /** One item in one department: every movement, latest first, with what was left after it. */
  history(
    actor: ActorContext,
    query: StockHistoryQueryDto,
  ): Promise<KeysetPage<StockHistoryRowDto>> {
    const limit = query.limit ?? 20;
    const after = query.cursor ? decodeKeysetCursor(query.cursor) : null;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const location = await this.locations.assert(
        tx,
        actor,
        query.departmentId,
        null,
      );
      const [item] = await tx
        .select({ type: schema.catalogItems.itemType })
        .from(schema.catalogItems)
        .where(
          and(
            eq(schema.catalogItems.tenantId, actor.tenantId),
            eq(schema.catalogItems.id, query.itemId),
          ),
        );
      if (!item) throw invalid('That item does not exist.');
      if (
        item.type !== 'FINISHED_GOOD' &&
        !actor.permissions.has(PERMISSION_KEYS.INVENTORY_RAW_READ)
      )
        throw new ForbiddenException({
          code: ERROR_CODES.SCOPE_FORBIDDEN,
          message: 'You cannot view this stock.',
        });
      const rows = extractRows<{
        id: string;
        movement_type: string;
        source_number: string | null;
        quantity_delta: string;
        balance: string;
        display_name: string | null;
        moment: Date | string;
      }>(
        await tx.execute(sql`
          SELECT m.id::text, m.movement_type, ${sourceNumber} AS source_number,
                 m.quantity_delta::text, m.balance, m.moment, p.display_name
            FROM (
              SELECT i.*, date_trunc('milliseconds', i.created_at) AS moment,
                     (SUM(i.quantity_delta) OVER (
                       ORDER BY date_trunc('milliseconds', i.created_at), i.id
                     ))::numeric(19,4)::text AS balance
                FROM public.inventory_movements i
               WHERE i.tenant_id = ${actor.tenantId}::uuid
                 AND i.department_id = ${location.departmentId}::uuid
                 AND i.item_id = ${query.itemId}::uuid) m
            LEFT JOIN public.tenant_memberships p
              ON p.tenant_id = m.tenant_id AND p.id = m.created_by_membership_id
           WHERE ${
             after
               ? sql`(m.moment, m.id) < (${after.createdAt}::timestamptz, ${after.id}::uuid)`
               : sql`TRUE`
           }
           ORDER BY m.moment DESC, m.id DESC
           LIMIT ${limit + 1}
        `),
      );
      const shown = rows.slice(0, limit);
      const last = shown.at(-1);
      return {
        data: shown.map((row) => ({
          id: row.id,
          movementType: row.movement_type as MovementType,
          sourceNumber: row.source_number,
          quantityDelta: row.quantity_delta,
          balance: row.balance,
          createdByName: row.display_name ?? 'Staff',
          createdAt: iso(row.moment),
        })),
        page: {
          limit,
          nextCursor:
            rows.length > limit && last
              ? encodeKeysetCursor(new Date(last.moment), last.id)
              : null,
        },
      };
    });
  }

  movements(
    actor: ActorContext,
    query: MovementQueryDto,
  ): Promise<KeysetPage<InventoryMovementDto>> {
    const limit = query.limit ?? 50;
    const after = query.cursor ? decodeKeysetCursor(query.cursor) : null;
    const table = schema.inventoryMovements;
    const moment = sql`date_trunc('milliseconds', ${table.createdAt})`;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const rows = await tx
        .select()
        .from(table)
        .where(
          and(
            eq(table.tenantId, actor.tenantId),
            this.locations.scope(actor, table.branchId, table.departmentId),
            query.departmentId
              ? eq(table.departmentId, query.departmentId)
              : undefined,
            query.itemId ? eq(table.itemId, query.itemId) : undefined,
            query.from
              ? gte(table.createdAt, new Date(`${query.from}T00:00:00Z`))
              : undefined,
            query.to
              ? lt(
                  table.createdAt,
                  new Date(
                    new Date(`${query.to}T00:00:00Z`).getTime() + 86_400_000,
                  ),
                )
              : undefined,
            after
              ? sql`(${moment}, ${table.id}) < (${after.createdAt}::timestamptz, ${after.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(moment), desc(table.id))
        .limit(limit + 1);
      const shown = rows.slice(0, limit);
      const last = shown.at(-1);
      return {
        data: shown.map((m) => ({
          id: m.id,
          departmentId: m.departmentId,
          itemId: m.itemId,
          uom: m.uom,
          quantityDelta: m.quantityDelta,
          movementType: m.movementType as MovementType,
          sourceType: m.sourceType,
          sourceId: m.sourceId,
          createdByMembershipId: m.createdByMembershipId,
          createdAt: m.createdAt.toISOString(),
        })),
        page: {
          limit,
          nextCursor:
            rows.length > limit && last
              ? encodeKeysetCursor(last.createdAt, last.id)
              : null,
        },
      };
    });
  }

  /** Finished goods on hand in the dispatch departments of the actor's branches. */
  availability(actor: ActorContext): Promise<AvailabilityDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const departments = (
        await tx
          .select({
            id: schema.departments.id,
            name: schema.departments.name,
            branchId: schema.departments.branchId,
          })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.tenantId, actor.tenantId),
              eq(schema.departments.type, 'DISPATCH'),
              eq(schema.departments.status, 'ACTIVE'),
            ),
          )
          .orderBy(asc(schema.departments.name))
      ).filter(
        (d) =>
          actor.baseRoleKey === BASE_ROLE_KEYS.OWNER ||
          actor.branchIds.includes(d.branchId),
      );
      if (!departments.length) return { departments: [], items: [] };
      const items = await tx
        .select({
          departmentId: schema.inventoryBalances.departmentId,
          itemId: schema.inventoryBalances.itemId,
          name: schema.catalogItems.name,
          uom: schema.catalogItems.uom,
          quantity: schema.inventoryBalances.quantity,
        })
        .from(schema.inventoryBalances)
        .innerJoin(
          schema.catalogItems,
          eq(schema.catalogItems.id, schema.inventoryBalances.itemId),
        )
        .where(
          and(
            eq(schema.inventoryBalances.tenantId, actor.tenantId),
            inArray(
              schema.inventoryBalances.departmentId,
              departments.map((d) => d.id),
            ),
            eq(schema.catalogItems.itemType, 'FINISHED_GOOD'),
            gt(schema.inventoryBalances.quantity, '0'),
          ),
        )
        .orderBy(asc(schema.catalogItems.name));
      return {
        departments: departments.map(({ id, name }) => ({ id, name })),
        items,
      };
    });
  }

  count(
    actor: ActorContext,
    dto: CreateCountDto,
    idempotencyKey: string | undefined,
  ) {
    if (new Set(dto.lines.map((l) => l.itemId)).size !== dto.lines.length)
      throw invalid('Each item may appear only once in a count.');
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'inventory:count',
        path: '/inventory/counts',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          null,
        );
        if (this.capabilities && location.type === 'DISPATCH') {
          await this.capabilities.assert(
            tx,
            actor,
            location.departmentId,
            'count_stock',
          );
        }
        const items = await this.items(
          tx,
          actor.tenantId,
          dto.lines.map((l) => l.itemId),
        );
        const counted = dto.lines.map((line) => {
          const item = items.find((i) => i.id === line.itemId);
          if (!item) throw invalid('A counted item does not exist.');
          return {
            itemId: item.id,
            quantity: parseQuantity(line.countedQuantity, item.uom, {
              allowZero: true,
            }),
          };
        });
        // Locking the balances makes the expected figure a consistent snapshot.
        const balances = await tx
          .select()
          .from(schema.inventoryBalances)
          .where(
            and(
              eq(schema.inventoryBalances.tenantId, actor.tenantId),
              eq(schema.inventoryBalances.departmentId, location.departmentId),
              inArray(
                schema.inventoryBalances.itemId,
                counted.map((c) => c.itemId),
              ),
            ),
          )
          .orderBy(asc(schema.inventoryBalances.itemId))
          .for('update');
        const [header] = await tx
          .insert(schema.stockCounts)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'CNT',
            ),
            note: dto.note || null,
            shiftId: await liveShiftId(
              tx,
              actor.tenantId,
              location.departmentId,
            ),
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        const lines = await tx
          .insert(schema.stockCountLines)
          .values(
            counted.map((c) => {
              const expected = toScaled(
                balances.find((b) => b.itemId === c.itemId)?.quantity ?? '0',
              );
              return {
                tenantId: actor.tenantId,
                countId: header!.id,
                itemId: c.itemId,
                countedQuantity: fromScaled(c.quantity),
                expectedQuantity: fromScaled(expected),
                varianceQuantity: fromScaled(c.quantity - expected),
              };
            }),
          )
          .returning();
        await this.log(actor, 'inventory:count', 'stock_count', header!.id, {
          number: header!.number,
          lineCount: lines.length,
        });
        return this.countDto(header!, lines);
      },
    );
  }

  counts(
    actor: ActorContext,
    query: OffsetPaginationQueryDto,
  ): Promise<OffsetPage<StockCountDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.stockCounts;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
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
      const lines = page.data.length
        ? await tx
            .select()
            .from(schema.stockCountLines)
            .where(
              and(
                eq(schema.stockCountLines.tenantId, actor.tenantId),
                inArray(
                  schema.stockCountLines.countId,
                  page.data.map((c) => c.id),
                ),
              ),
            )
        : [];
      return {
        page: page.page,
        data: page.data.map((c) =>
          this.countDto(
            c,
            lines.filter((l) => l.countId === c.id),
          ),
        ),
      };
    });
  }

  adjust(
    actor: ActorContext,
    dto: CreateAdjustmentDto,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'inventory:adjust',
        path: '/inventory/adjustments',
        body: dto,
      },
      async (tx): Promise<InventoryAdjustmentDto> => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          null,
        );
        if (
          this.capabilities &&
          (location.type === 'STORE' || location.type === 'MANAGER')
        ) {
          await this.capabilities.assert(
            tx,
            actor,
            location.departmentId,
            'stock_corrections',
          );
        }
        const [item] = await this.items(tx, actor.tenantId, [dto.itemId]);
        if (!item) throw invalid('That item does not exist.');
        const quantity = fromScaled(
          parseQuantity(dto.quantity, item.uom, { signed: true }),
        );
        if (dto.countId) {
          const [match] = await tx
            .select({ id: schema.stockCounts.id })
            .from(schema.stockCounts)
            .innerJoin(
              schema.stockCountLines,
              eq(schema.stockCountLines.countId, schema.stockCounts.id),
            )
            .where(
              and(
                eq(schema.stockCounts.tenantId, actor.tenantId),
                eq(schema.stockCounts.id, dto.countId),
                eq(schema.stockCounts.departmentId, location.departmentId),
                eq(schema.stockCountLines.itemId, item.id),
              ),
            );
          if (!match)
            throw invalid('That count is not for this item and department.');
        }
        const [adjustment] = await tx
          .insert(schema.inventoryAdjustments)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            itemId: item.id,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'ADJ',
            ),
            quantityDelta: quantity,
            reason: dto.reason,
            countId: dto.countId ?? null,
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        await this.ledger.post(tx, {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          movements: [
            {
              branchId: location.branchId,
              departmentId: location.departmentId,
              itemId: item.id,
              uom: item.uom,
              delta: quantity,
              movementType: 'ADJUSTMENT',
              sourceType: 'inventory_adjustment',
              sourceId: adjustment!.id,
              sourceLineId: adjustment!.id,
            },
          ],
        });
        await this.log(
          actor,
          'inventory:adjust',
          'inventory_adjustment',
          adjustment!.id,
          { number: adjustment!.number },
        );
        return {
          id: adjustment!.id,
          number: adjustment!.number,
          departmentId: location.departmentId,
          itemId: item.id,
          quantity: adjustment!.quantityDelta,
          reason: adjustment!.reason,
          countId: adjustment!.countId,
          createdAt: adjustment!.createdAt.toISOString(),
        };
      },
    );
  }

  private items(tx: TenantTx, tenantId: string, ids: string[]) {
    return tx
      .select({ id: schema.catalogItems.id, uom: schema.catalogItems.uom })
      .from(schema.catalogItems)
      .where(
        and(
          eq(schema.catalogItems.tenantId, tenantId),
          inArray(schema.catalogItems.id, ids),
        ),
      );
  }

  private countDto(
    header: typeof schema.stockCounts.$inferSelect,
    lines: (typeof schema.stockCountLines.$inferSelect)[],
  ): StockCountDto {
    return {
      id: header.id,
      number: header.number,
      departmentId: header.departmentId,
      note: header.note,
      shiftId: header.shiftId,
      createdByMembershipId: header.createdByMembershipId,
      createdAt: header.createdAt.toISOString(),
      lines: lines.map(
        ({ itemId, countedQuantity, expectedQuantity, varianceQuantity }) => ({
          itemId,
          countedQuantity,
          expectedQuantity,
          varianceQuantity,
        }),
      ),
    };
  }

  private log(
    actor: ActorContext,
    action: string,
    subjectType: string,
    subjectId: string,
    summary: Record<string, unknown>,
  ) {
    return this.audit.log({
      tenantId: actor.tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType,
      subjectId,
      requestId: actor.requestId,
      summary,
    });
  }
}
