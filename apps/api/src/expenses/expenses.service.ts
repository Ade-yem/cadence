import { omit } from '../common/omit.js';
import {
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
  type CashExpenseDto,
  type CashRecipientDto,
  type OffsetPage,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  or,
} from 'drizzle-orm';
import { shiftCash } from '../shifts/shift-cash.js';
import { liveShiftId } from '../shifts/live-shift.js';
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
import { DocumentNumberService } from '../ledger/document-number.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseAmount, toScaled } from '../ledger/money.js';
import { extractOperationsSettings } from '../tenants/tenant-settings.service.js';
import type {
  CreateExpenseDto,
  DecideExpenseDto,
  ListExpensesQueryDto,
} from './expenses.dto.js';

type ExpenseRow = typeof schema.cashExpenses.$inferSelect;

const toDto = (row: ExpenseRow): CashExpenseDto => ({
  ...omit(row, 'tenantId'),
  kind: row.kind as CashExpenseDto['kind'],
  method: row.method as CashExpenseDto['method'],
  receivedAt: row.receivedAt?.toISOString() ?? null,
  category: row.category as CashExpenseDto['category'],
  status: row.status as CashExpenseDto['status'],
  decidedAt: row.decidedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

const wrongState = (message: string) =>
  new ConflictException({
    code: ERROR_CODES.INVALID_STATUS_TRANSITION,
    message,
  });

/**
 * Petty cash. The drawer formula is the sum of `APPROVED` and `REVERSED` amounts: a reversal is a
 * negative `APPROVED` record, so the pair nets to zero.
 */
@Injectable()
export class ExpensesService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    private readonly audit: AuditService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreateExpenseDto,
    idempotencyKey: string | undefined,
  ) {
    const value = parseAmount(dto.amount);
    const handover = dto.kind === 'HANDOVER';
    const method = dto.method ?? 'CASH';
    const invalid = (message: string) =>
      new UnprocessableEntityException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message,
      });
    if (dto.recipientMembershipId && !handover)
      throw invalid('Only cash given to someone can name who received it.');
    if (handover && method !== 'CASH')
      throw invalid('Only cash can be handed to someone.');
    if (handover && !dto.recipientMembershipId && !dto.payee)
      throw invalid('Say who the cash was given to.');
    if (dto.recipientMembershipId === actor.membershipId)
      throw invalid('You cannot hand cash to yourself.');
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'expense:create',
        path: '/expenses',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          null,
        );
        const [tenant] = await tx
          .select({ settings: schema.tenants.settings })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId));
        const threshold = toScaled(
          extractOperationsSettings(tenant?.settings).thresholds
            .expenseApprovalAmount,
        );
        const shiftId = await liveShiftId(
          tx,
          actor.tenantId,
          location.departmentId,
        );
        if (shiftId && method === 'CASH') {
          // Locked so two people cannot both take the last of the cash.
          const [shift] = await tx
            .select()
            .from(schema.shifts)
            .where(
              and(
                eq(schema.shifts.tenantId, actor.tenantId),
                eq(schema.shifts.id, shiftId),
              ),
            )
            .for('update');
          const drawer = await shiftCash(tx, actor.tenantId, shift!);
          if (value > toScaled(drawer.expected))
            throw new UnprocessableEntityException({
              code: ERROR_CODES.DRAWER_INSUFFICIENT,
              message: 'There is not that much cash in the drawer.',
              details: { available: drawer.expected },
            });
        }
        const recipient = dto.recipientMembershipId
          ? (await this.findRecipients(tx, actor, location.branchId)).find(
              (r) => r.membershipId === dto.recipientMembershipId,
            )
          : undefined;
        if (dto.recipientMembershipId && !recipient)
          throw invalid('That person cannot receive cash from this branch.');
        // Handing cash over spends nothing, so there is nothing to approve.
        const status =
          handover || (threshold > 0n && value <= threshold)
            ? 'APPROVED'
            : 'PENDING_APPROVAL';

        const [expense] = await tx
          .insert(schema.cashExpenses)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            method,
            departmentId: location.departmentId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'EXP',
            ),
            kind: dto.kind ?? 'SPENDING',
            recipientMembershipId: recipient?.membershipId ?? null,
            category: dto.category,
            amount: fromScaled(value),
            currency: await tenantCurrency(
              tx as unknown as Database,
              actor.tenantId,
            ),
            reason: dto.reason,
            payee: recipient?.displayName ?? (dto.payee || null),
            reference: dto.reference || null,
            status,
            shiftId,
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        await this.log(actor, 'expense:create', expense!.id, {
          number: expense!.number,
          category: expense!.category,
          status,
        });
        return toDto(expense!);
      },
    );
  }

  decide(
    actor: ActorContext,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    dto: DecideExpenseDto,
    idempotencyKey: string | undefined,
  ) {
    const action = decision === 'APPROVED' ? 'approve' : 'reject';
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: `expense:${action}`,
        path: `/expenses/${id}/${action}`,
        body: dto,
      },
      async (tx) => {
        const expense = await this.lock(tx, actor, id);
        if (expense.status !== 'PENDING_APPROVAL')
          throw wrongState('This expense has already been decided.');
        if (expense.version !== dto.expectedVersion)
          throw new ConflictException({
            code: ERROR_CODES.STALE_RECORD,
            message: 'This expense changed since you opened it.',
          });
        if (expense.createdByMembershipId === actor.membershipId)
          throw new ForbiddenException({
            code: ERROR_CODES.SELF_APPROVAL_FORBIDDEN,
            message: 'Someone else must decide your own expense.',
          });
        const [updated] = await tx
          .update(schema.cashExpenses)
          .set({
            status: decision,
            decidedByMembershipId: actor.membershipId,
            decidedAt: new Date(),
            decisionNote: dto.note || null,
            // The cash leaves the drawer now, whichever shift asked for it.
            shiftId:
              (decision === 'APPROVED'
                ? await liveShiftId(tx, actor.tenantId, expense.departmentId)
                : null) ?? expense.shiftId,
            version: expense.version + 1,
          })
          .where(eq(schema.cashExpenses.id, id))
          .returning();
        await this.log(actor, `expense:${action}`, id, {
          number: expense.number,
        });
        return toDto(updated!);
      },
    );
  }

  reverse(
    actor: ActorContext,
    id: string,
    reason: string,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'expense:reverse',
        path: `/expenses/${id}/reverse`,
        body: { reason },
      },
      async (tx) => {
        const original = await this.lock(tx, actor, id);
        if (original.status !== 'APPROVED' || original.reversesExpenseId)
          throw wrongState('Only an approved expense can be reversed.');
        return this.reverseRow(tx, actor, original, reason, 'expense:reverse');
      },
    );
  }

  /** Adds the opposite record and marks the original reversed. */
  private async reverseRow(
    tx: TenantTx,
    actor: ActorContext,
    original: ExpenseRow,
    reason: string,
    action: string,
  ): Promise<CashExpenseDto> {
    const [reversal] = await tx
      .insert(schema.cashExpenses)
      .values({
        tenantId: actor.tenantId,
        branchId: original.branchId,
        departmentId: original.departmentId,
        number: await this.numbers.next(
          tx,
          actor.tenantId,
          original.branchId,
          'EXP',
        ),
        category: original.category,
        amount: fromScaled(-toScaled(original.amount)),
        currency: original.currency,
        reason,
        status: 'APPROVED',
        decidedByMembershipId: actor.membershipId,
        decidedAt: new Date(),
        kind: original.kind,
        method: original.method,
        payee: original.payee,
        shiftId: await liveShiftId(tx, actor.tenantId, original.departmentId),
        reversesExpenseId: original.id,
        createdByMembershipId: actor.membershipId,
      })
      .returning();
    await tx
      .update(schema.cashExpenses)
      .set({ status: 'REVERSED', version: original.version + 1 })
      .where(eq(schema.cashExpenses.id, original.id));
    await this.log(actor, action, reversal!.id, {
      number: reversal!.number,
      reversedNumber: original.number,
    });
    return toDto(reversal!);
  }

  /** The person named says the cash never reached them, so it goes back to the drawer's figures. */
  denyReceipt(
    actor: ActorContext,
    id: string,
    note: string | undefined,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'expense:deny-receipt',
        path: `/expenses/${id}/deny-receipt`,
        body: { note },
      },
      async (tx) => {
        const expense = await this.lock(tx, actor, id);
        this.assertAwaiting(actor, expense);
        return this.reverseRow(
          tx,
          actor,
          expense,
          ['Not received', note].filter(Boolean).join(': '),
          'expense:deny-receipt',
        );
      },
    );
  }

  private assertAwaiting(actor: ActorContext, expense: ExpenseRow) {
    if (expense.recipientMembershipId !== actor.membershipId)
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'Only the person given the cash can confirm it.',
      });
    if (expense.status !== 'APPROVED' || expense.receivedAt)
      throw wrongState('This has already been confirmed or reversed.');
  }

  async recipients(
    actor: ActorContext,
    departmentId: string,
  ): Promise<CashRecipientDto[]> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const location = await this.locations.assert(
        tx,
        actor,
        departmentId,
        null,
      );
      return (await this.findRecipients(tx, actor, location.branchId)).filter(
        (r) => r.membershipId !== actor.membershipId,
      );
    });
  }

  confirmReceipt(
    actor: ActorContext,
    id: string,
    idempotencyKey: string | undefined,
  ) {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'expense:confirm-receipt',
        path: `/expenses/${id}/confirm-receipt`,
        body: {},
      },
      async (tx) => {
        const expense = await this.lock(tx, actor, id);
        this.assertAwaiting(actor, expense);
        const [updated] = await tx
          .update(schema.cashExpenses)
          .set({ receivedAt: new Date(), version: expense.version + 1 })
          .where(eq(schema.cashExpenses.id, id))
          .returning();
        await this.log(actor, 'expense:confirm-receipt', id, {
          number: expense.number,
        });
        return toDto(updated!);
      },
    );
  }

  /** Active owners, and active managers of the branch. */
  private findRecipients(
    tx: TenantTx,
    actor: ActorContext,
    branchId: string,
  ): Promise<CashRecipientDto[]> {
    const member = schema.tenantMemberships;
    const role = schema.tenantRoles;
    const branch = schema.membershipBranches;
    return tx
      .select({
        membershipId: member.id,
        displayName: member.displayName,
        roleName: role.name,
      })
      .from(member)
      .innerJoin(
        role,
        and(eq(role.tenantId, member.tenantId), eq(role.code, member.roleKey)),
      )
      .where(
        and(
          eq(member.tenantId, actor.tenantId),
          eq(member.status, 'ACTIVE'),
          or(
            eq(role.baseRoleKey, BASE_ROLE_KEYS.OWNER),
            and(
              eq(role.baseRoleKey, BASE_ROLE_KEYS.MANAGER),
              exists(
                tx
                  .select({ id: branch.membershipId })
                  .from(branch)
                  .where(
                    and(
                      eq(branch.tenantId, actor.tenantId),
                      eq(branch.membershipId, member.id),
                      eq(branch.branchId, branchId),
                    ),
                  ),
              ),
            ),
          ),
        ),
      )
      .orderBy(asc(member.displayName));
  }

  list(
    actor: ActorContext,
    query: ListExpensesQueryDto,
  ): Promise<OffsetPage<CashExpenseDto>> {
    const norm = normalizeOffsetPagination(query, ['createdAt']);
    const table = schema.cashExpenses;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const where = and(
        eq(table.tenantId, actor.tenantId),
        this.locations.scope(actor, table.branchId, table.departmentId),
        query.departmentId
          ? eq(table.departmentId, query.departmentId)
          : undefined,
        query.status ? eq(table.status, query.status) : undefined,
        query.shiftId ? eq(table.shiftId, query.shiftId) : undefined,
        query.awaitingMyReceipt
          ? and(
              eq(table.recipientMembershipId, actor.membershipId),
              eq(table.status, 'APPROVED'),
              isNull(table.receivedAt),
            )
          : undefined,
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
      const ids = [
        ...new Set(
          page.data.flatMap((row) => [
            row.createdByMembershipId,
            row.decidedByMembershipId,
          ]),
        ),
      ].filter((value): value is string => Boolean(value));
      const names = new Map(
        ids.length
          ? (
              await tx
                .select({
                  id: schema.tenantMemberships.id,
                  name: schema.tenantMemberships.displayName,
                })
                .from(schema.tenantMemberships)
                .where(
                  and(
                    eq(schema.tenantMemberships.tenantId, actor.tenantId),
                    inArray(schema.tenantMemberships.id, ids),
                  ),
                )
            ).map((row) => [row.id, row.name] as const)
          : [],
      );
      return {
        page: page.page,
        data: page.data.map((row) => ({
          ...toDto(row),
          createdByName: names.get(row.createdByMembershipId) ?? null,
          decidedByName: row.decidedByMembershipId
            ? (names.get(row.decidedByMembershipId) ?? null)
            : null,
        })),
      };
    });
  }

  private async lock(tx: TenantTx, actor: ActorContext, id: string) {
    const [expense] = await tx
      .select()
      .from(schema.cashExpenses)
      .where(
        and(
          eq(schema.cashExpenses.tenantId, actor.tenantId),
          eq(schema.cashExpenses.id, id),
        ),
      )
      .for('update');
    if (!expense)
      throw new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Expense not found.',
      });
    this.locations.assertInScope(actor, expense.departmentId, expense.branchId);
    return expense;
  }

  private log(
    actor: ActorContext,
    action: string,
    subjectId: string,
    summary: Record<string, unknown>,
  ) {
    return this.audit.log({
      tenantId: actor.tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType: 'cash_expense',
      subjectId,
      requestId: actor.requestId,
      summary,
    });
  }
}
