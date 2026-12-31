/**
 * @file Who leads each department, by day and slot. Cancelled assignments are kept, so the plan's
 * history survives a change of mind.
 */
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type AssignablePersonDto,
  type DepartmentType,
  type DutyDto,
  type ShiftAssignmentDto,
  type ShiftSlot,
  type ShiftStatus,
} from '@repo/shared';
import { and, asc, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { extractRows } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import {
  TenantDbService,
  type TenantTx,
} from '../database/tenant-db.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import type {
  AssignShiftDto,
  CopyRosterDto,
  RosterQueryDto,
} from './roster.dto.js';

const { shiftAssignments, departments, tenantMemberships } = schema;

/** Departments with a lead and a handover. The manager runs the store's. */
const LED: DepartmentType[] = ['RECEPTION', 'PRODUCTION', 'DISPATCH', 'STORE'];

interface Slot {
  date: string;
  slot: ShiftSlot;
}

@Injectable()
export class RosterService {
  constructor(
    @Inject(TenantDbService) private readonly tenantDb: TenantDbService,
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
  ) {}

  onDuty(actor: ActorContext): Promise<DutyDto[]> {
    const { shifts, branches } = schema;
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const rows = await tx
        .select({
          departmentId: departments.id,
          departmentName: departments.name,
          departmentType: departments.type,
          branchId: branches.id,
          branchName: branches.name,
          shiftId: shifts.id,
          status: shifts.status,
          openedAt: shifts.openedAt,
          openedByName: tenantMemberships.displayName,
        })
        .from(departments)
        .innerJoin(
          branches,
          and(
            eq(branches.tenantId, departments.tenantId),
            eq(branches.id, departments.branchId),
          ),
        )
        .leftJoin(
          shifts,
          and(
            eq(shifts.tenantId, departments.tenantId),
            eq(shifts.departmentId, departments.id),
            ne(shifts.status, 'SEALED'),
          ),
        )
        .leftJoin(
          tenantMemberships,
          and(
            eq(tenantMemberships.tenantId, shifts.tenantId),
            eq(tenantMemberships.id, shifts.openedByMembershipId),
          ),
        )
        .where(
          and(
            eq(departments.tenantId, actor.tenantId),
            eq(departments.status, 'ACTIVE'),
            eq(branches.status, 'ACTIVE'),
            inArray(departments.type, LED),
            this.locations.scope(actor, departments.branchId, departments.id),
          ),
        )
        .orderBy(
          asc(branches.createdAt),
          asc(departments.createdAt),
          asc(departments.id),
        );
      return rows.map((row) => ({
        departmentId: row.departmentId,
        departmentName: row.departmentName,
        departmentType: row.departmentType as DepartmentType,
        branchId: row.branchId,
        branchName: row.branchName,
        shift: row.shiftId
          ? {
              id: row.shiftId,
              status: row.status as ShiftStatus,
              openedByName: row.openedByName ?? 'Staff',
              openedAt: row.openedAt!.toISOString(),
            }
          : null,
      }));
    });
  }

  list(
    actor: ActorContext,
    query: RosterQueryDto,
  ): Promise<ShiftAssignmentDto[]> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, (tx) =>
      this.between(tx, actor, query.from, query.to),
    );
  }

  assignable(
    actor: ActorContext,
    departmentId: string,
  ): Promise<AssignablePersonDto[]> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.department(tx, actor, departmentId);
      return this.people(tx, actor.tenantId, departmentId);
    });
  }

  assign(
    actor: ActorContext,
    dto: AssignShiftDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftAssignmentDto[]> {
    const dates = [...new Set(dto.dates)].sort();
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:assign',
        path: '/shifts/assignments',
        body: dto,
      },
      async (tx) => {
        const location = await this.department(tx, actor, dto.departmentId);
        await this.assertNotPast(tx, actor.tenantId, location.branchId, dates);
        const people = await this.people(tx, actor.tenantId, dto.departmentId);
        if (!people.some((p) => p.membershipId === dto.membershipId))
          throw new UnprocessableEntityException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: 'This person does not belong to that department.',
          });
        for (const date of dates)
          await this.put(tx, actor, location, dto.membershipId, {
            date,
            slot: dto.slot,
          });
        await this.log(actor, 'shift:assign', dto.departmentId, {
          dates: dates.length,
          slot: dto.slot,
        });
        const all = await this.between(tx, actor, dates[0]!, dates.at(-1)!);
        return all.filter(
          (a) =>
            a.departmentId === dto.departmentId &&
            a.slot === dto.slot &&
            dates.includes(a.date),
        );
      },
    );
  }

  /** Fills the empty slots of one day from another. Slots already filled stay as they are. */
  copy(
    actor: ActorContext,
    dto: CopyRosterDto,
    idempotencyKey: string | undefined,
  ): Promise<ShiftAssignmentDto[]> {
    if (dto.from === dto.to)
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Choose two different days.',
      });
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'shift:copy_assignments',
        path: '/shifts/assignments/copy',
        body: dto,
      },
      async (tx) => {
        const source = await this.between(tx, actor, dto.from, dto.from);
        const target = await this.between(tx, actor, dto.to, dto.to);
        let copied = 0;
        for (const row of source) {
          const filled = target.some(
            (t) => t.departmentId === row.departmentId && t.slot === row.slot,
          );
          const people = await this.people(
            tx,
            actor.tenantId,
            row.departmentId,
          );
          if (
            filled ||
            !people.some((p) => p.membershipId === row.membershipId) ||
            (await this.busy(tx, actor.tenantId, row.membershipId, {
              date: dto.to,
              slot: row.slot,
            }))
          )
            continue;
          await this.assertNotPast(tx, actor.tenantId, row.branchId, [dto.to]);
          await this.put(tx, actor, row, row.membershipId, {
            date: dto.to,
            slot: row.slot,
          });
          copied += 1;
        }
        if (copied)
          await this.log(actor, 'shift:copy_assignments', actor.tenantId, {
            from: dto.from,
            to: dto.to,
            copied,
          });
        return this.between(tx, actor, dto.to, dto.to);
      },
    );
  }

  cancel(actor: ActorContext, id: string): Promise<void> {
    return this.tenantDb.withTenantTransaction(actor.tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(shiftAssignments)
        .where(
          and(
            eq(shiftAssignments.tenantId, actor.tenantId),
            eq(shiftAssignments.id, id),
            this.locations.scope(
              actor,
              shiftAssignments.branchId,
              shiftAssignments.departmentId,
            ),
          ),
        )
        .for('update');
      if (!row)
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Assignment not found.',
        });
      if (row.cancelledAt) return;
      await this.end(tx, actor, id);
      await this.log(actor, 'shift:unassign', row.departmentId, {
        date: row.workDate,
        slot: row.slot,
      });
    });
  }

  private async put(
    tx: TenantTx,
    actor: ActorContext,
    location: { departmentId: string; branchId: string },
    membershipId: string,
    { date, slot }: Slot,
  ) {
    const [current] = await tx
      .select()
      .from(shiftAssignments)
      .where(
        and(
          eq(shiftAssignments.tenantId, actor.tenantId),
          eq(shiftAssignments.departmentId, location.departmentId),
          eq(shiftAssignments.workDate, date),
          eq(shiftAssignments.slot, slot),
          isNull(shiftAssignments.cancelledAt),
        ),
      )
      .for('update');
    if (current?.membershipId === membershipId) return;
    if (current) await this.end(tx, actor, current.id);
    // The unique indexes settle two people assigning at once: the second insert finds nothing to do.
    const inserted = await tx
      .insert(shiftAssignments)
      .values({
        tenantId: actor.tenantId,
        branchId: location.branchId,
        departmentId: location.departmentId,
        membershipId,
        workDate: date,
        slot,
        createdByMembershipId: actor.membershipId,
      })
      .onConflictDoNothing()
      .returning({ id: shiftAssignments.id });
    if (inserted.length) return;
    const elsewhere = await this.busy(tx, actor.tenantId, membershipId, {
      date,
      slot,
    });
    throw new ConflictException({
      code: ERROR_CODES.SHIFT_ASSIGNMENT_CLASH,
      message: elsewhere
        ? `Already on the ${elsewhere} shift at that time on ${date}.`
        : 'Someone else has just filled this shift. Reload and try again.',
    });
  }

  private async end(tx: TenantTx, actor: ActorContext, id: string) {
    await tx
      .update(shiftAssignments)
      .set({
        cancelledAt: new Date(),
        cancelledByMembershipId: actor.membershipId,
      })
      .where(
        and(
          eq(shiftAssignments.tenantId, actor.tenantId),
          eq(shiftAssignments.id, id),
        ),
      );
  }

  /** The department a person already leads at that time, if any. */
  private async busy(
    tx: TenantTx,
    tenantId: string,
    membershipId: string,
    { date, slot }: Slot,
  ): Promise<string | undefined> {
    const [row] = await tx
      .select({ name: departments.name })
      .from(shiftAssignments)
      .innerJoin(
        departments,
        and(
          eq(departments.tenantId, shiftAssignments.tenantId),
          eq(departments.id, shiftAssignments.departmentId),
        ),
      )
      .where(
        and(
          eq(shiftAssignments.tenantId, tenantId),
          eq(shiftAssignments.membershipId, membershipId),
          eq(shiftAssignments.workDate, date),
          eq(shiftAssignments.slot, slot),
          isNull(shiftAssignments.cancelledAt),
        ),
      );
    return row?.name;
  }

  private async department(tx: TenantTx, actor: ActorContext, id: string) {
    const location = await this.locations.assert(tx, actor, id, null);
    if (!LED.includes(location.type as DepartmentType))
      throw new UnprocessableEntityException({
        code: ERROR_CODES.LOCATION_INVALID,
        message: 'That department does not run shifts.',
      });
    return location;
  }

  /** Active members of the department. The store is also run by the branch's managers. */
  private async people(
    tx: TenantTx,
    tenantId: string,
    departmentId: string,
  ): Promise<AssignablePersonDto[]> {
    return extractRows<{ id: string; name: string }>(
      await tx.execute(sql`
        SELECT m.id, m.display_name AS name
          FROM public.tenant_memberships m
          JOIN public.tenant_roles r ON r.tenant_id = m.tenant_id AND r.code = m.role_key
          JOIN public.departments d ON d.tenant_id = m.tenant_id AND d.id = ${departmentId}::uuid
         WHERE m.tenant_id = ${tenantId}::uuid AND m.status = 'ACTIVE'
           AND r.base_role_key <> ${BASE_ROLE_KEYS.OWNER}
           AND (EXISTS (SELECT 1 FROM public.membership_departments md
                         WHERE md.tenant_id = m.tenant_id AND md.membership_id = m.id
                           AND md.department_id = d.id)
                OR (d.type = 'STORE' AND r.base_role_key = ${BASE_ROLE_KEYS.MANAGER}
                    AND EXISTS (SELECT 1 FROM public.membership_branches mb
                                 WHERE mb.tenant_id = m.tenant_id AND mb.membership_id = m.id
                                   AND mb.branch_id = d.branch_id)))
         ORDER BY m.display_name, m.id`),
    ).map((row) => ({ membershipId: row.id, displayName: row.name }));
  }

  /** A day's grace, since a browser and the branch can disagree about today. */
  private async assertNotPast(
    tx: TenantTx,
    tenantId: string,
    branchId: string,
    dates: string[],
  ) {
    const [row] = extractRows<{ earliest: string }>(
      await tx.execute(sql`
        SELECT ((now() AT TIME ZONE b.timezone)::date - 1)::text AS earliest
          FROM public.branches b
         WHERE b.tenant_id = ${tenantId}::uuid AND b.id = ${branchId}::uuid`),
    );
    if (dates.some((date) => date < row!.earliest))
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Shifts can only be assigned from today on.',
      });
  }

  private async between(
    tx: TenantTx,
    actor: ActorContext,
    from: string,
    to: string,
  ): Promise<ShiftAssignmentDto[]> {
    const rows = await tx
      .select({
        id: shiftAssignments.id,
        branchId: shiftAssignments.branchId,
        departmentId: shiftAssignments.departmentId,
        departmentName: departments.name,
        membershipId: shiftAssignments.membershipId,
        displayName: tenantMemberships.displayName,
        date: shiftAssignments.workDate,
        slot: shiftAssignments.slot,
      })
      .from(shiftAssignments)
      .innerJoin(
        departments,
        and(
          eq(departments.tenantId, shiftAssignments.tenantId),
          eq(departments.id, shiftAssignments.departmentId),
        ),
      )
      .innerJoin(
        tenantMemberships,
        and(
          eq(tenantMemberships.tenantId, shiftAssignments.tenantId),
          eq(tenantMemberships.id, shiftAssignments.membershipId),
        ),
      )
      .where(
        and(
          eq(shiftAssignments.tenantId, actor.tenantId),
          isNull(shiftAssignments.cancelledAt),
          gte(shiftAssignments.workDate, from),
          lte(shiftAssignments.workDate, to),
          this.locations.scope(
            actor,
            shiftAssignments.branchId,
            shiftAssignments.departmentId,
          ),
        ),
      )
      .orderBy(
        asc(shiftAssignments.workDate),
        sql`${shiftAssignments.slot} DESC`,
        asc(departments.name),
      )
      .limit(1000);
    return rows.map((row) => ({ ...row, slot: row.slot as ShiftSlot }));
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
      subjectType: 'shift_assignment',
      subjectId,
      requestId: actor.requestId,
      summary,
    });
  }
}
