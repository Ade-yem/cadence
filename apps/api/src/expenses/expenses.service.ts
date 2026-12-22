import { omit } from '../common/omit.js';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type CashExpenseDto,
  type OffsetPage,
} from '@repo/shared';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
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
        const status =
          threshold > 0n && value <= threshold
            ? 'APPROVED'
            : 'PENDING_APPROVAL';

        const [expense] = await tx
          .insert(schema.cashExpenses)
          .values({
            tenantId: actor.tenantId,
            branchId: location.branchId,
            departmentId: location.departmentId,
            number: await this.numbers.next(
              tx,
              actor.tenantId,
              location.branchId,
              'EXP',
            ),
            category: dto.category,
            amount: fromScaled(value),
            currency: await tenantCurrency(
              tx as unknown as Database,
              actor.tenantId,
            ),
            reason: dto.reason,
            payee: dto.payee || null,
            reference: dto.reference || null,
            status,
            shiftId: await liveShiftId(
              tx,
              actor.tenantId,
              location.departmentId,
            ),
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
            code: ERROR_CODES.SCOPE_FORBIDDEN,
            message: 'Someone else must decide your own expense.',
          });
        const [updated] = await tx
          .update(schema.cashExpenses)
          .set({
            status: decision,
            decidedByMembershipId: actor.membershipId,
            decidedAt: new Date(),
            decisionNote: dto.note || null,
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
            reversesExpenseId: original.id,
            createdByMembershipId: actor.membershipId,
          })
          .returning();
        await tx
          .update(schema.cashExpenses)
          .set({ status: 'REVERSED', version: original.version + 1 })
          .where(eq(schema.cashExpenses.id, id));
        await this.log(actor, 'expense:reverse', reversal!.id, {
          number: reversal!.number,
          reversedNumber: original.number,
        });
        return toDto(reversal!);
      },
    );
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
