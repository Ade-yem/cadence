/**
 * @file The only writer of `inventory_movements` and `inventory_balances`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ERROR_CODES, type MovementType } from '@repo/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';
import { fromScaled, toScaled } from './money.js';

export interface MovementInput {
  branchId: string;
  /** Stock location. */
  departmentId: string;
  itemId: string;
  uom: string;
  /** Signed decimal string. */
  delta: string;
  movementType: MovementType;
  sourceType: string;
  sourceId: string;
  sourceLineId: string;
  reversesMovementId?: string | null;
  shiftId?: string | null;
  clientTimestamp?: Date | null;
}

export type MovementRow = typeof schema.inventoryMovements.$inferSelect;

@Injectable()
export class InventoryLedgerService {
  /**
   * Posts movements and updates balances atomically inside the caller's transaction.
   *
   * @throws {ConflictException} `STOCK_INSUFFICIENT` if any balance would become negative, or
   *   `CONFLICT` if a source line already posted this movement.
   */
  async post(
    tx: TenantTx,
    input: {
      tenantId: string;
      actorMembershipId: string;
      movements: MovementInput[];
    },
  ): Promise<MovementRow[]> {
    const { tenantId, movements } = input;
    if (movements.length === 0) return [];

    const totals = new Map<
      string,
      { departmentId: string; itemId: string; delta: bigint }
    >();
    for (const movement of movements) {
      const delta = toScaled(movement.delta);
      if (delta === 0n)
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'A movement cannot be zero.',
        });
      const key = `${movement.departmentId}:${movement.itemId}`;
      const total = totals.get(key) ?? {
        departmentId: movement.departmentId,
        itemId: movement.itemId,
        delta: 0n,
      };
      total.delta += delta;
      totals.set(key, total);
    }
    // One global lock order prevents two multi-line postings from deadlocking each other.
    const keys = [...totals.keys()].sort();

    for (const key of keys) {
      const { departmentId, itemId } = totals.get(key)!;
      await tx
        .insert(schema.inventoryBalances)
        .values({ tenantId, departmentId, itemId, quantity: '0' })
        .onConflictDoNothing();
    }

    const short: string[] = [];
    const next: { departmentId: string; itemId: string; quantity: string }[] =
      [];
    for (const key of keys) {
      const { departmentId, itemId, delta } = totals.get(key)!;
      const [row] = await tx
        .select({ quantity: schema.inventoryBalances.quantity })
        .from(schema.inventoryBalances)
        .where(
          and(
            eq(schema.inventoryBalances.tenantId, tenantId),
            eq(schema.inventoryBalances.departmentId, departmentId),
            eq(schema.inventoryBalances.itemId, itemId),
          ),
        )
        .for('update');
      const quantity = toScaled(row!.quantity) + delta;
      if (quantity < 0n) short.push(itemId);
      next.push({ departmentId, itemId, quantity: fromScaled(quantity) });
    }
    if (short.length > 0)
      throw new ConflictException({
        code: ERROR_CODES.STOCK_INSUFFICIENT,
        message: 'There is not enough stock to complete this.',
        details: { itemIds: [...new Set(short)] },
      });

    const inserted = await tx
      .insert(schema.inventoryMovements)
      .values(
        movements.map((m) => ({
          tenantId,
          branchId: m.branchId,
          departmentId: m.departmentId,
          itemId: m.itemId,
          uom: m.uom,
          quantityDelta: m.delta,
          movementType: m.movementType,
          sourceType: m.sourceType,
          sourceId: m.sourceId,
          sourceLineId: m.sourceLineId,
          reversesMovementId: m.reversesMovementId ?? null,
          createdByMembershipId: input.actorMembershipId,
          shiftId: m.shiftId ?? null,
          clientTimestamp: m.clientTimestamp ?? null,
        })),
      )
      .onConflictDoNothing()
      .returning();
    if (inserted.length !== movements.length)
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: 'This record has already been posted to stock.',
      });

    for (const balance of next) {
      await tx
        .update(schema.inventoryBalances)
        .set({ quantity: balance.quantity, updatedAt: sql`now()` })
        .where(
          and(
            eq(schema.inventoryBalances.tenantId, tenantId),
            eq(schema.inventoryBalances.departmentId, balance.departmentId),
            eq(schema.inventoryBalances.itemId, balance.itemId),
          ),
        );
    }
    return inserted;
  }

  /** @description Movements previously posted by one source record, for reversals. */
  async movementsOf(
    tx: TenantTx,
    tenantId: string,
    sourceType: string,
    sourceId: string,
    types: MovementType[],
  ) {
    return tx
      .select()
      .from(schema.inventoryMovements)
      .where(
        and(
          eq(schema.inventoryMovements.tenantId, tenantId),
          eq(schema.inventoryMovements.sourceType, sourceType),
          eq(schema.inventoryMovements.sourceId, sourceId),
          inArray(schema.inventoryMovements.movementType, types),
        ),
      );
  }
}
