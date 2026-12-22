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
  type StockCountDto,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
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
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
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
} from './inventory.dto.js';

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

@Injectable()
export class InventoryService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly ledger: InventoryLedgerService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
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

    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(balance.tenantId, actor.tenantId),
        inArray(item.itemType, types),
        or(...visible),
        query.departmentId
          ? eq(balance.departmentId, query.departmentId)
          : undefined,
        query.itemType ? eq(item.itemType, query.itemType) : undefined,
      );
      return paginate(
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
