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
  type HandoverRowDto,
  type OffsetPage,
  type ShiftCashDto,
  type ShiftDto,
  type ShiftReconciliationDto,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  ne,
  sql,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { IncidentService } from '../incidents/incident.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseAmount, toScaled } from '../ledger/money.js';
import type { HandoversQueryDto } from './roster.dto.js';
import { shiftCash, shiftMoney } from './shift-cash.js';
import type {
  CoSignDto,
  DraftHandoverDto,
  OpenShiftDto,
  SaveCountDto,
  ShiftCountInputDto,
} from './shifts.dto.js';
import { computeVarianceLines, type VarianceInput } from './shifts.rules.js';

type ShiftRow = typeof schema.shifts.$inferSelect;
type CountRow = typeof schema.shiftCounts.$inferSelect;
type SigRow = typeof schema.handoverSignatures.$inferSelect;

const invalid = (message: string) =>
  new BadRequestException({ code: ERROR_CODES.VALIDATION_FAILED, message });
const notTheSame = () =>
  new UnprocessableEntityException({
    code: ERROR_CODES.VALIDATION_FAILED,
    message:
      'Your count does not match the one handed over. Count again, or report a problem.',
  });

/** Dispatch counts without seeing what should be there, so its count has to be saved first. */
const countsBlind = (departmentType: string | undefined) =>
  departmentType === 'DISPATCH';

@Injectable()
export class ShiftsService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
    private readonly incidents: IncidentService,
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
        await this.checkOpening(tx, actor, shift!, counts);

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

  async previous(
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
            eq(schema.shifts.status, 'SEALED'),
          ),
        )
        .orderBy(desc(schema.shifts.sealedAt))
        .limit(1);
      return shift ? this.loadFull(tx, actor.tenantId, shift) : null;
    });
  }

  cash(actor: ActorContext, id: string): Promise<ShiftCashDto> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const shift = await this.find(tx, actor, id);
      return shiftCash(tx, actor.tenantId, shift);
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
        )
        .orderBy(asc(schema.shiftCounts.createdAt));
      const result = await this.computeReconciliation(
        tx,
        actor.tenantId,
        shift,
        counts,
        {
          // Once counted, what was made or delivered since no longer changes the result.
          asCounted: [
            'DRAFT_HANDOVER',
            'AWAITING_INCOMING_SIGNOFF',
            'SEALED',
          ].includes(shift.status),
        },
      );
      const oversees =
        actor.baseRoleKey === BASE_ROLE_KEYS.OWNER ||
        actor.baseRoleKey === BASE_ROLE_KEYS.MANAGER;
      if (
        oversees ||
        !['OPEN', 'DISPUTED'].includes(shift.status) ||
        !countsBlind(
          await this.departmentType(tx, actor.tenantId, shift.departmentId),
        )
      )
        return result;
      return {
        ...result,
        hasVariance: null,
        lines: result.lines.map((line) => ({
          ...line,
          expected: null,
          variance: null,
        })),
      };
    });
  }

  /** Locks Dispatch's closing count; only then does it learn what should have been there. */
  saveCount(
    actor: ActorContext,
    id: string,
    dto: SaveCountDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:save_count',
        path: `/shifts/${id}/count`,
        body: dto,
      },
      async (tx) => {
        const shift = await this.find(tx, actor, id, true);
        this.assertVersion(shift, dto.expectedVersion);
        const type = await this.departmentType(
          tx,
          actor.tenantId,
          shift.departmentId,
        );
        if (!countsBlind(type))
          throw invalid('This department counts as it hands over.');
        if (!['OPEN', 'DISPUTED'].includes(shift.status))
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'This count is already saved and cannot be changed.',
          });
        const items = dto.counts.map((c) => c.itemId);
        if (
          dto.counts.some((c) => c.kind !== 'ITEM' || !c.itemId) ||
          new Set(items).size !== items.length
        )
          throw invalid('Count each product once.');
        const opening = await tx
          .select({ itemId: schema.shiftCounts.itemId })
          .from(schema.shiftCounts)
          .where(
            and(
              eq(schema.shiftCounts.tenantId, actor.tenantId),
              eq(schema.shiftCounts.shiftId, id),
              eq(schema.shiftCounts.phase, 'OPENING'),
              eq(schema.shiftCounts.kind, 'ITEM'),
            ),
          );
        if (opening.some((o) => !items.includes(o.itemId!)))
          throw invalid('Count every product before you save.');
        await this.insertClosing(
          tx,
          actor.tenantId,
          id,
          this.normalizeCounts(dto.counts, ''),
        );
        const [updated] = await tx
          .update(schema.shifts)
          .set({ status: 'DRAFT_HANDOVER', version: shift.version + 1 })
          .where(eq(schema.shifts.id, id))
          .returning();
        await this.audit.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'shift:save_count',
          subjectType: 'shift',
          subjectId: id,
          requestId: actor.requestId,
          summary: { items: items.length },
        });
        return this.loadFull(tx, actor.tenantId, updated!);
      },
    );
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
        this.assertVersion(shift, dto.expectedVersion);
        if (shift.status === 'SEALED') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'A sealed shift cannot be modified.',
          });
        }

        const saved = countsBlind(
          await this.departmentType(tx, actor.tenantId, shift.departmentId),
        );
        if (saved && shift.status !== 'DRAFT_HANDOVER')
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'Save your count before you hand over.',
          });
        if (saved && dto.counts)
          throw invalid('Your count is already saved and cannot be changed.');
        if (!saved && !dto.counts)
          throw invalid('Count everything before you hand over.');

        const currency = await tenantCurrency(
          tx as unknown as Database,
          actor.tenantId,
        );
        const normalizedClosing = this.normalizeCounts(
          dto.counts ?? [],
          currency,
        );

        const recorded = await tx
          .select()
          .from(schema.shiftCounts)
          .where(
            and(
              eq(schema.shiftCounts.tenantId, actor.tenantId),
              eq(schema.shiftCounts.shiftId, id),
              saved ? undefined : eq(schema.shiftCounts.phase, 'OPENING'),
            ),
          )
          .orderBy(asc(schema.shiftCounts.createdAt));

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
          [...recorded, ...syntheticClosing],
          { asCounted: saved },
        );

        if (recon.hasVariance && !dto.explanation?.trim()) {
          throw new UnprocessableEntityException({
            code: ERROR_CODES.SHIFT_VARIANCE_REASON_REQUIRED,
            message:
              'Explain any non-zero cash or stock variance before submitting handover.',
          });
        }

        if (!saved)
          await this.insertClosing(tx, actor.tenantId, id, normalizedClosing);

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
        this.assertVersion(shift, dto.expectedVersion);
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

        if (dto.decision === 'CO_SIGNED' && dto.cashCounted !== undefined) {
          const [submitted] = await tx
            .select({ counted: schema.shiftCounts.counted })
            .from(schema.shiftCounts)
            .where(
              and(
                eq(schema.shiftCounts.tenantId, actor.tenantId),
                eq(schema.shiftCounts.shiftId, id),
                eq(schema.shiftCounts.phase, 'CLOSING'),
                eq(schema.shiftCounts.kind, 'CASH'),
              ),
            )
            .orderBy(desc(schema.shiftCounts.createdAt))
            .limit(1);
          if (
            parseAmount(dto.cashCounted, { allowZero: true }) !==
            toScaled(submitted?.counted ?? '0')
          )
            throw notTheSame();
        }
        if (dto.decision === 'CO_SIGNED' && dto.counts)
          await this.assertSameItems(tx, actor.tenantId, id, dto.counts);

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
        if (nextStatus === 'SEALED')
          await this.reportDifference(
            tx,
            actor.tenantId,
            updated!,
            outgoingMembershipId,
            sigs[0]?.comment ?? null,
          );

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

  /** Closed shifts, newest first, each with its count worked out from the movements. */
  handovers(
    actor: ActorContext,
    query: HandoversQueryDto,
  ): Promise<OffsetPage<HandoverRowDto>> {
    const norm = normalizeOffsetPagination(query, ['sealedAt']);
    const { shifts, departments, catalogItems } = schema;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(shifts.tenantId, actor.tenantId),
        eq(shifts.status, 'SEALED'),
        this.locations.scope(actor, shifts.branchId, shifts.departmentId),
        query.departmentId
          ? eq(shifts.departmentId, query.departmentId)
          : undefined,
        query.from ? gte(shifts.sealedAt, new Date(query.from)) : undefined,
        query.to ? lt(shifts.sealedAt, new Date(query.to)) : undefined,
      );
      const page = await paginate(
        () =>
          tx
            .select({ shift: shifts, departmentName: departments.name })
            .from(shifts)
            .innerJoin(
              departments,
              and(
                eq(departments.tenantId, shifts.tenantId),
                eq(departments.id, shifts.departmentId),
              ),
            )
            .where(where)
            .orderBy(desc(shifts.sealedAt), desc(shifts.id))
            .limit(norm.pageSize)
            .offset(norm.offset),
        async () =>
          Number(
            (await tx.select({ value: count() }).from(shifts).where(where))[0]
              ?.value ?? 0,
          ),
        norm.page,
        norm.pageSize,
      );
      const data: HandoverRowDto[] = [];
      for (const { shift, departmentName } of page.data) {
        const full = await this.loadFull(tx, actor.tenantId, shift);
        const { lines } = await this.asSealed(tx, actor.tenantId, shift);
        const signed = (role: 'OUTGOING' | 'INCOMING') =>
          full.signatures.filter((s) => s.role === role).at(-1);
        const itemIds = lines.flatMap((l) => l.itemId ?? []);
        const units = itemIds.length
          ? await tx
              .select({ id: catalogItems.id, uom: catalogItems.uom })
              .from(catalogItems)
              .where(
                and(
                  eq(catalogItems.tenantId, actor.tenantId),
                  inArray(catalogItems.id, itemIds),
                ),
              )
          : [];
        data.push({
          shiftId: shift.id,
          departmentId: shift.departmentId,
          departmentName,
          openedAt: full.openedAt,
          sealedAt: full.sealedAt!,
          handedOverByName:
            signed('OUTGOING')?.signedByName ?? full.openedByName,
          acceptedByName: signed('INCOMING')?.signedByName ?? null,
          explanation: signed('OUTGOING')?.comment ?? null,
          lines: lines.map((line) => ({
            ...line,
            uom: units.find((u) => u.id === line.itemId)?.uom ?? null,
          })),
        });
      }
      return { page: page.page, data };
    });
  }

  private async asSealed(tx: TenantTx, tenantId: string, shift: ShiftRow) {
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
    return this.computeReconciliation(tx, tenantId, shift, counts, {
      asCounted: true,
    });
  }

  /** Tells the manager once a shift closes with something missing or extra. */
  private async reportDifference(
    tx: TenantTx,
    tenantId: string,
    shift: ShiftRow,
    countedByMembershipId: string,
    reason: string | null,
  ) {
    const { lines } = await this.asSealed(tx, tenantId, shift);
    const off = lines.filter((l) => toScaled(l.variance!) !== 0n);
    if (!off.length) return;
    await this.incidents.raise(tx, {
      tenantId,
      branchId: shift.branchId,
      departmentId: shift.departmentId,
      type: 'SHIFT_DIFFERENCE',
      severity: off.some((l) => toScaled(l.variance!) < 0n) ? 'MEDIUM' : 'LOW',
      subjectType: 'shift',
      subjectId: shift.id,
      summary: {
        reason,
        countedByMembershipId,
        lines: off.map((l) => ({
          itemId: l.itemId,
          expected: l.expected,
          counted: l.counted,
        })),
      },
    });
  }

  /**
   * Compares the opening count with the recorded stock. The shift still opens: the person counting
   * isn't told, and the manager is.
   */
  private async checkOpening(
    tx: TenantTx,
    actor: ActorContext,
    shift: ShiftRow,
    counts: CountRow[],
  ) {
    const items = counts.filter((c) => c.kind === 'ITEM' && c.itemId);
    if (!items.length) return;
    const { inventoryBalances: balance, departments } = schema;
    const isProduction =
      (await this.departmentType(tx, actor.tenantId, shift.departmentId)) ===
      'PRODUCTION';
    const held = await tx
      .select({
        itemId: balance.itemId,
        quantity: sql<string>`SUM(${balance.quantity})::numeric(19,4)::text`,
      })
      .from(balance)
      .innerJoin(
        departments,
        and(
          eq(departments.tenantId, balance.tenantId),
          eq(departments.id, balance.departmentId),
        ),
      )
      .where(
        and(
          eq(balance.tenantId, actor.tenantId),
          inArray(
            balance.itemId,
            items.map((c) => c.itemId!),
          ),
          // Production counts the materials in its branch's stores.
          isProduction
            ? and(
                eq(departments.branchId, shift.branchId),
                eq(departments.type, 'STORE'),
              )
            : eq(departments.id, shift.departmentId),
        ),
      )
      .groupBy(balance.itemId);
    const lines = items
      .map((c) => ({
        itemId: c.itemId!,
        expected: held.find((h) => h.itemId === c.itemId)?.quantity ?? '0.0000',
        counted: c.counted,
      }))
      .filter((l) => toScaled(l.expected) !== toScaled(l.counted));
    if (!lines.length) return;
    await this.incidents.raise(tx, {
      tenantId: actor.tenantId,
      branchId: shift.branchId,
      departmentId: shift.departmentId,
      type: 'OPENING_DIFFERENCE',
      severity: lines.some((l) => toScaled(l.counted) < toScaled(l.expected))
        ? 'MEDIUM'
        : 'LOW',
      subjectType: 'shift',
      subjectId: shift.id,
      summary: { countedByMembershipId: actor.membershipId, lines },
    });
  }

  /** The incoming lead must count exactly the items handed over, and get the same figures. */
  private async assertSameItems(
    tx: TenantTx,
    tenantId: string,
    shiftId: string,
    counts: readonly ShiftCountInputDto[],
  ) {
    const handedOver = await tx
      .select({
        itemId: schema.shiftCounts.itemId,
        counted: schema.shiftCounts.counted,
      })
      .from(schema.shiftCounts)
      .where(
        and(
          eq(schema.shiftCounts.tenantId, tenantId),
          eq(schema.shiftCounts.shiftId, shiftId),
          eq(schema.shiftCounts.phase, 'CLOSING'),
          eq(schema.shiftCounts.kind, 'ITEM'),
          // A disputed handover is counted again; only the last count stands.
          sql`${schema.shiftCounts.createdAt} = (
            SELECT max(c.created_at) FROM public.shift_counts c
             WHERE c.tenant_id = ${tenantId}::uuid AND c.shift_id = ${shiftId}::uuid
               AND c.phase = 'CLOSING')`,
        ),
      );
    const mine = new Map(
      counts
        .filter((c) => c.kind === 'ITEM' && c.itemId)
        .map((c) => [c.itemId!, parseAmount(c.counted, { allowZero: true })]),
    );
    if (
      mine.size !== handedOver.length ||
      handedOver.some((h) => mine.get(h.itemId!) !== toScaled(h.counted))
    )
      throw notTheSame();
  }

  private assertVersion(shift: ShiftRow, expected: number) {
    if (shift.version !== expected)
      throw new ConflictException({
        code: ERROR_CODES.STALE_VERSION,
        message: 'This shift changed. Reload and try again.',
      });
  }

  private async departmentType(
    tx: TenantTx,
    tenantId: string,
    departmentId: string,
  ): Promise<string | undefined> {
    const [department] = await tx
      .select({ type: schema.departments.type })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, tenantId),
          eq(schema.departments.id, departmentId),
        ),
      );
    return department?.type;
  }

  private async insertClosing(
    tx: TenantTx,
    tenantId: string,
    shiftId: string,
    counts: ReturnType<ShiftsService['normalizeCounts']>,
  ) {
    await tx.insert(schema.shiftCounts).values(
      counts.map((c) => ({
        tenantId,
        shiftId,
        phase: 'CLOSING',
        ...c,
      })),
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
    { asCounted = false } = {},
  ): Promise<ShiftReconciliationDto> {
    const type = await this.departmentType(tx, tenantId, shift.departmentId);
    const isProduction = type === 'PRODUCTION';
    const currency = await tenantCurrency(tx as unknown as Database, tenantId);
    const openingCash =
      counts.find((c) => c.phase === 'OPENING' && c.kind === 'CASH')?.counted ??
      '0.0000';
    const closingCash =
      [...counts]
        .reverse()
        .find((c) => c.phase === 'CLOSING' && c.kind === 'CASH')?.counted ??
      '0.0000';

    const money = await shiftMoney(tx, tenantId, shift);
    const cashDelta =
      money.sales + money.repayments + money.otherIncome - money.paidOut;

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

    // Production works from the materials in the branch's stores; everyone else counts their own.
    const movement = schema.inventoryMovements;
    const movementRows = itemIds.length
      ? await tx
          .select({ itemId: movement.itemId, delta: movement.quantityDelta })
          .from(movement)
          .where(
            and(
              eq(movement.tenantId, tenantId),
              inArray(movement.itemId, itemIds),
              isProduction
                ? inArray(
                    movement.departmentId,
                    tx
                      .select({ id: schema.departments.id })
                      .from(schema.departments)
                      .where(
                        and(
                          eq(schema.departments.tenantId, tenantId),
                          eq(schema.departments.branchId, shift.branchId),
                          eq(schema.departments.type, 'STORE'),
                        ),
                      ),
                  )
                : eq(movement.departmentId, shift.departmentId),
              sql`${movement.createdAt} >= (
                SELECT s.opened_at FROM public.shifts s
                 WHERE s.tenant_id = ${tenantId}::uuid AND s.id = ${shift.id}::uuid)`,
              asCounted
                ? sql`${movement.createdAt} <= (
                    SELECT max(c.created_at) FROM public.shift_counts c
                     WHERE c.tenant_id = ${tenantId}::uuid AND c.shift_id = ${shift.id}::uuid
                       AND c.phase = 'CLOSING')`
                : undefined,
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
      // Production and Dispatch never handle or see cash.
      ...(isProduction || type === 'DISPATCH'
        ? []
        : [
            {
              kind: 'CASH' as const,
              itemId: null,
              label: 'Cash on hand',
              currency,
              opening: openingCash,
              delta: fromScaled(cashDelta),
              closing: closingCash,
            },
          ]),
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
    const members = await tx
      .select({
        id: schema.tenantMemberships.id,
        displayName: schema.tenantMemberships.displayName,
      })
      .from(schema.tenantMemberships)
      .where(
        and(
          eq(schema.tenantMemberships.tenantId, tenantId),
          inArray(schema.tenantMemberships.id, [
            shift.openedByMembershipId,
            ...sigs.map((s) => s.membershipId),
          ]),
        ),
      );
    const nameOf = (id: string) =>
      members.find((m) => m.id === id)?.displayName ?? 'Staff';

    return {
      id: shift.id,
      branchId: shift.branchId,
      departmentId: shift.departmentId,
      status: shift.status as ShiftDto['status'],
      openedByMembershipId: shift.openedByMembershipId,
      openedByName: nameOf(shift.openedByMembershipId),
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
        signedByName: nameOf(s.membershipId),
      })),
    };
  }
}
