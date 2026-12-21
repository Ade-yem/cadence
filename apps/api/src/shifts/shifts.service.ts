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
  type ShiftDto,
  type ShiftReconciliationDto,
} from '@repo/shared';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseAmount, toScaled } from '../ledger/money.js';
import type {
  CoSignDto,
  DraftHandoverDto,
  OpenShiftDto,
  ShiftCountInputDto,
} from './shifts.dto.js';
import { computeVarianceLines, type VarianceInput } from './shifts.rules.js';

type ShiftRow = typeof schema.shifts.$inferSelect;
type CountRow = typeof schema.shiftCounts.$inferSelect;
type SigRow = typeof schema.handoverSignatures.$inferSelect;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });

@Injectable()
export class ShiftsService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
  ) {}

  open(
    actor: ActorContext,
    dto: OpenShiftDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:open',
        path: '/shifts/open',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          null,
        );
        const [existing] = await tx
          .select({ id: schema.shifts.id })
          .from(schema.shifts)
          .where(
            and(
              eq(schema.shifts.tenantId, actor.tenantId),
              eq(schema.shifts.departmentId, location.departmentId),
              ne(schema.shifts.status, 'SEALED'),
            ),
          );
        if (existing) {
          throw new ConflictException({
            code: ERROR_CODES.SHIFT_ALREADY_OPEN,
            message: 'A shift is already open for this department.',
          });
        }

        const currency = await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        );
        const normalizedCounts = this.normalizeCounts(dto.counts, currency);

        const [shift] = await tx
          .insert(schema.shifts)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            status: 'OPEN',
            openedByMembershipId: actor.membershipId,
          })
          .returning();

        const counts = await tx
          .insert(schema.shiftCounts)
          .values(
            normalizedCounts.map((c) => ({
              tenantId: actor.tenantId,
              shiftId: shift!.id,
              phase: 'OPENING',
              kind: c.kind,
              itemId: c.itemId,
              counted: c.counted,
              currency: c.currency,
            })),
          )
          .returning();

        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'shift:open',
          subjectType: 'shift',
          subjectId: shift!.id,
          requestId: actor.requestId,
          summary: { departmentId: location.departmentId },
        });

        return this.hydrate(tx, actor.tenantId, shift!, counts, []);
      },
    );
  }

  async current(
    actor: ActorContext,
    departmentId?: string,
  ): Promise<ShiftDto | null> {
    const targetDept = departmentId ?? actor.departmentIds[0];
    if (!targetDept) return null;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const [shift] = await tx
        .select()
        .from(schema.shifts)
        .where(
          and(
            eq(schema.shifts.tenantId, actor.tenantId),
            eq(schema.shifts.departmentId, targetDept),
            this.departmentScope(actor),
            ne(schema.shifts.status, 'SEALED'),
          ),
        )
        .orderBy(desc(schema.shifts.openedAt))
        .limit(1);
      if (!shift) return null;
      return this.loadFull(tx, actor.tenantId, shift);
    });
  }

  get(actor: ActorContext, id: string): Promise<ShiftDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const shift = await this.find(tx, actor, id);
      return this.loadFull(tx, actor.tenantId, shift);
    });
  }

  reconciliation(
    actor: ActorContext,
    id: string,
  ): Promise<ShiftReconciliationDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const shift = await this.find(tx, actor, id);
      const counts = await tx
        .select()
        .from(schema.shiftCounts)
        .where(
          and(
            eq(schema.shiftCounts.tenantId, actor.tenantId),
            eq(schema.shiftCounts.shiftId, id),
          ),
        );
      return this.computeReconciliation(tx, actor.tenantId, shift, counts);
    });
  }

  draftHandover(
    actor: ActorContext,
    id: string,
    dto: DraftHandoverDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:draft_handover',
        path: `/shifts/${id}/draft-handover`,
        body: dto,
      },
      async (tx) => {
        const shift = await this.find(tx, actor, id, true);
        if (shift.version !== dto.expectedVersion) {
          throw new ConflictException({
            code: ERROR_CODES.STALE_VERSION,
            message: 'This shift changed. Reload and try again.',
          });
        }
        if (shift.status === 'SEALED') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'A sealed shift cannot be modified.',
          });
        }

        const currency = await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        );
        const normalizedClosing = this.normalizeCounts(dto.counts, currency);

        const openingCounts = await tx
          .select()
          .from(schema.shiftCounts)
          .where(
            and(
              eq(schema.shiftCounts.tenantId, actor.tenantId),
              eq(schema.shiftCounts.shiftId, id),
              eq(schema.shiftCounts.phase, 'OPENING'),
            ),
          );

        const syntheticClosing: CountRow[] = normalizedClosing.map(
          (c, idx) => ({
            id: `closing-${idx}`,
            tenantId: actor.tenantId,
            shiftId: id,
            phase: 'CLOSING',
            kind: c.kind,
            itemId: c.itemId,
            counted: c.counted,
            currency: c.currency,
            createdAt: new Date(),
          }),
        );

        const recon = await this.computeReconciliation(
          tx,
          actor.tenantId,
          shift,
          [...openingCounts, ...syntheticClosing],
        );

        if (recon.hasVariance && !dto.explanation?.trim()) {
          throw new UnprocessableEntityException({
            code: ERROR_CODES.SHIFT_VARIANCE_REASON_REQUIRED,
            message:
              'Explain any non-zero cash or stock variance before submitting handover.',
          });
        }

        await tx.insert(schema.shiftCounts).values(
          normalizedClosing.map((c) => ({
            tenantId: actor.tenantId,
            shiftId: id,
            phase: 'CLOSING',
            kind: c.kind,
            itemId: c.itemId,
            counted: c.counted,
            currency: c.currency,
          })),
        );

        await tx.insert(schema.handoverSignatures).values({
          tenantId: actor.tenantId,
          shiftId: id,
          membershipId: actor.membershipId,
          role: 'OUTGOING',
          decision: 'SUBMITTED',
          comment: dto.explanation?.trim() || null,
        });

        const [updated] = await tx
          .update(schema.shifts)
          .set({
            status: 'AWAITING_INCOMING_SIGNOFF',
            version: shift.version + 1,
          })
          .where(eq(schema.shifts.id, id))
          .returning();

        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'shift:draft_handover',
          subjectType: 'shift',
          subjectId: id,
          requestId: actor.requestId,
          summary: { hasVariance: recon.hasVariance },
        });

        return this.loadFull(tx, actor.tenantId, updated!);
      },
    );
  }

  coSign(
    actor: ActorContext,
    id: string,
    dto: CoSignDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:co_sign',
        path: `/shifts/${id}/co-sign`,
        body: dto,
      },
      async (tx) => {
        const shift = await this.find(tx, actor, id, true);
        if (shift.version !== dto.expectedVersion) {
          throw new ConflictException({
            code: ERROR_CODES.STALE_VERSION,
            message: 'This shift changed. Reload and try again.',
          });
        }
        if (shift.status !== 'AWAITING_INCOMING_SIGNOFF') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'Handover must be submitted before co-signing.',
          });
        }

        const sigs = await tx
          .select()
          .from(schema.handoverSignatures)
          .where(
            and(
              eq(schema.handoverSignatures.tenantId, actor.tenantId),
              eq(schema.handoverSignatures.shiftId, id),
              eq(schema.handoverSignatures.role, 'OUTGOING'),
            ),
          )
          .orderBy(desc(schema.handoverSignatures.signedAt))
          .limit(1);

        const outgoingMembershipId =
          sigs[0]?.membershipId ?? shift.openedByMembershipId;
        if (outgoingMembershipId === actor.membershipId) {
          throw new ForbiddenException({
            code: ERROR_CODES.SCOPE_FORBIDDEN,
            message: 'A different staff member must co-sign the handover.',
          });
        }

        await tx.insert(schema.handoverSignatures).values({
          tenantId: actor.tenantId,
          shiftId: id,
          membershipId: actor.membershipId,
          role: 'INCOMING',
          decision: dto.decision,
          comment: dto.comment?.trim() || null,
        });

        const nextStatus = dto.decision === 'CO_SIGNED' ? 'SEALED' : 'DISPUTED';
        const [updated] = await tx
          .update(schema.shifts)
          .set({
            status: nextStatus,
            ...(nextStatus === 'SEALED' ? { sealedAt: new Date() } : {}),
            version: shift.version + 1,
          })
          .where(eq(schema.shifts.id, id))
          .returning();

        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: nextStatus === 'SEALED' ? 'shift:seal' : 'shift:dispute',
          subjectType: 'shift',
          subjectId: id,
          requestId: actor.requestId,
          summary: { decision: dto.decision },
        });

        return this.loadFull(tx, actor.tenantId, updated!);
      },
    );
  }

  private normalizeCounts(
    inputs: readonly ShiftCountInputDto[],
    defaultCurrency: string,
  ) {
    return inputs.map((c) => {
      if (c.kind === 'ITEM' && !c.itemId) {
        throw invalid('Item counts require an itemId.');
      }
      return {
        kind: c.kind,
        itemId: c.kind === 'ITEM' ? c.itemId! : null,
        counted: fromScaled(parseAmount(c.counted, { allowZero: true })),
        currency: c.kind === 'CASH' ? (c.currency ?? defaultCurrency) : null,
      };
    });
  }

  private async computeReconciliation(
    tx: TenantTx,
    tenantId: string,
    shift: ShiftRow,
    counts: CountRow[],
  ): Promise<ShiftReconciliationDto> {
    const currency = await tenantCurrency(tx as unknown as Database, tenantId);
    const openingCash =
      counts.find((c) => c.phase === 'OPENING' && c.kind === 'CASH')?.counted ??
      '0.0000';
    const closingCash =
      [...counts]
        .reverse()
        .find((c) => c.phase === 'CLOSING' && c.kind === 'CASH')?.counted ??
      '0.0000';

    const expenseRows = await tx
      .select({
        amount: schema.cashExpenses.amount,
        status: schema.cashExpenses.status,
      })
      .from(schema.cashExpenses)
      .where(
        and(
          eq(schema.cashExpenses.tenantId, tenantId),
          eq(schema.cashExpenses.shiftId, shift.id),
        ),
      );
    let cashDelta = 0n;
    for (const ex of expenseRows) {
      if (ex.status === 'APPROVED' || ex.status === 'REVERSED') {
        cashDelta -= toScaled(ex.amount);
      }
    }

    const itemIds = [
      ...new Set(
        counts
          .filter((c) => c.kind === 'ITEM' && c.itemId)
          .map((c) => c.itemId!),
      ),
    ];
    const items = itemIds.length
      ? await tx
          .select({
            id: schema.catalogItems.id,
            name: schema.catalogItems.name,
          })
          .from(schema.catalogItems)
          .where(
            and(
              eq(schema.catalogItems.tenantId, tenantId),
              inArray(schema.catalogItems.id, itemIds),
            ),
          )
      : [];

    const movementRows = itemIds.length
      ? await tx
          .select({
            itemId: schema.inventoryMovements.itemId,
            delta: schema.inventoryMovements.quantityDelta,
          })
          .from(schema.inventoryMovements)
          .innerJoin(
            schema.procurementReceipts,
            and(
              eq(
                schema.procurementReceipts.tenantId,
                schema.inventoryMovements.tenantId,
              ),
              eq(
                schema.procurementReceipts.id,
                schema.inventoryMovements.sourceId,
              ),
            ),
          )
          .where(
            and(
              eq(schema.inventoryMovements.tenantId, tenantId),
              eq(schema.procurementReceipts.shiftId, shift.id),
              inArray(schema.inventoryMovements.itemId, itemIds),
            ),
          )
      : [];

    const itemDeltaMap = new Map<string, bigint>();
    for (const m of movementRows) {
      itemDeltaMap.set(
        m.itemId,
        (itemDeltaMap.get(m.itemId) ?? 0n) + toScaled(m.delta),
      );
    }

    const varianceInputs: VarianceInput[] = [
      {
        kind: 'CASH',
        itemId: null,
        label: 'Cash on hand',
        currency,
        opening: openingCash,
        delta: fromScaled(cashDelta),
        closing: closingCash,
      },
      ...itemIds.map((itemId) => {
        const opCount =
          counts.find(
            (c) =>
              c.phase === 'OPENING' && c.kind === 'ITEM' && c.itemId === itemId,
          )?.counted ?? '0.0000';
        const clCount =
          [...counts]
            .reverse()
            .find(
              (c) =>
                c.phase === 'CLOSING' &&
                c.kind === 'ITEM' &&
                c.itemId === itemId,
            )?.counted ?? '0.0000';
        return {
          kind: 'ITEM' as const,
          itemId,
          label: items.find((i) => i.id === itemId)?.name ?? itemId,
          currency: null,
          opening: opCount,
          delta: fromScaled(itemDeltaMap.get(itemId) ?? 0n),
          closing: clCount,
        };
      }),
    ];

    const computed = computeVarianceLines(varianceInputs);
    return {
      shiftId: shift.id,
      status: shift.status as ShiftReconciliationDto['status'],
      lines: computed.lines,
      hasVariance: computed.hasVariance,
    };
  }

  private async find(
    tx: TenantTx,
    actor: ActorContext,
    id: string,
    lock = false,
  ): Promise<ShiftRow> {
    const query = tx
      .select()
      .from(schema.shifts)
      .where(
        and(
          eq(schema.shifts.tenantId, actor.tenantId),
          eq(schema.shifts.id, id),
          this.locations.scope(
            actor,
            schema.shifts.branchId,
            schema.shifts.departmentId,
          ),
          this.departmentScope(actor),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    if (!row) {
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Shift not found.',
      });
    }
    return row;
  }

  private departmentScope(actor: ActorContext) {
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) return undefined;
    return actor.departmentIds.length
      ? inArray(schema.shifts.departmentId, [...actor.departmentIds])
      : sql`false`;
  }

  private async loadFull(
    tx: TenantTx,
    tenantId: string,
    shift: ShiftRow,
  ): Promise<ShiftDto> {
    const counts = await tx
      .select()
      .from(schema.shiftCounts)
      .where(
        and(
          eq(schema.shiftCounts.tenantId, tenantId),
          eq(schema.shiftCounts.shiftId, shift.id),
        ),
      )
      .orderBy(asc(schema.shiftCounts.createdAt));

    const sigs = await tx
      .select()
      .from(schema.handoverSignatures)
      .where(
        and(
          eq(schema.handoverSignatures.tenantId, tenantId),
          eq(schema.handoverSignatures.shiftId, shift.id),
        ),
      )
      .orderBy(asc(schema.handoverSignatures.signedAt));

    return this.hydrate(tx, tenantId, shift, counts, sigs);
  }

  private async hydrate(
    tx: TenantTx,
    tenantId: string,
    shift: ShiftRow,
    counts: CountRow[],
    sigs: SigRow[],
  ): Promise<ShiftDto> {
    const [opener] = await tx
      .select({ displayName: schema.tenantMemberships.displayName })
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.tenantId, tenantId),
          eq(schema.tenantMemberships.id, shift.openedByMembershipId),
        ),
      );

    return {
      id: shift.id,
      branchId: shift.branchId,
      departmentId: shift.departmentId,
      status: shift.status as ShiftDto['status'],
      openedByMembershipId: shift.openedByMembershipId,
      openedByName: opener?.displayName ?? 'Staff',
      openedAt: shift.openedAt.toISOString(),
      sealedAt: shift.sealedAt ? shift.sealedAt.toISOString() : null,
      version: shift.version,
      counts: counts.map((c) => ({
        id: c.id,
        phase: c.phase as 'OPENING' | 'CLOSING',
        kind: c.kind as 'CASH' | 'ITEM',
        itemId: c.itemId,
        counted: c.counted,
        currency: c.currency,
      })),
      signatures: sigs.map((s) => ({
        id: s.id,
        membershipId: s.membershipId,
        role: s.role as 'OUTGOING' | 'INCOMING',
        decision: s.decision as 'SUBMITTED' | 'CO_SIGNED' | 'DISPUTED',
        comment: s.comment,
        signedAt: s.signedAt.toISOString(),
      })),
    };
  }
}
