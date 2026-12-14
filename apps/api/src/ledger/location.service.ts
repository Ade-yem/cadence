import {
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { BASE_ROLE_KEYS, ERROR_CODES, type DepartmentType } from '@repo/shared';
import { and, eq, inArray, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';

export interface Location {
  departmentId: string;
  branchId: string;
  type: string;
}

/**
 * Validates that a department named in a request is a usable stock location for this actor.
 * Request bodies are never trusted to widen the actor's scope.
 */
@Injectable()
export class LocationService {
  async assert(
    tx: TenantTx,
    actor: ActorContext,
    departmentId: string,
    type: DepartmentType | null,
    options: {
      branchId?: string;
      /** For a counterpart location the actor names but does not work in. */
      outsideScope?: boolean;
    } = {},
  ): Promise<Location> {
    const [department] = await tx
      .select({
        id: schema.departments.id,
        branchId: schema.departments.branchId,
        type: schema.departments.type,
        status: schema.departments.status,
      })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, actor.tenantId),
          eq(schema.departments.id, departmentId),
        ),
      );

    const invalid = () =>
      new UnprocessableEntityException({
        code: ERROR_CODES.LOCATION_INVALID,
        message: 'That department cannot be used for this.',
      });
    if (!department || department.status !== 'ACTIVE') throw invalid();
    if (type && department.type !== type) throw invalid();
    if (options.branchId && department.branchId !== options.branchId)
      throw invalid();
    if (!options.outsideScope)
      this.assertInScope(actor, department.id, department.branchId);
    return {
      departmentId: department.id,
      branchId: department.branchId,
      type: department.type,
    };
  }

  /**
   * @description SQL condition limiting a list to what the actor may see; `undefined` for owners.
   */
  scope(
    actor: ActorContext,
    branchColumn: AnyColumn,
    departmentColumn: AnyColumn,
  ): SQL | undefined {
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) return undefined;
    const [column, ids] =
      actor.baseRoleKey === BASE_ROLE_KEYS.MANAGER
        ? [branchColumn, actor.branchIds]
        : [departmentColumn, actor.departmentIds];
    return ids.length > 0 ? inArray(column, [...ids]) : sql`false`;
  }

  /** @description Owners act anywhere, managers in their branches, others in their departments. */
  assertInScope(
    actor: ActorContext,
    departmentId: string,
    branchId: string,
  ): void {
    const allowed =
      actor.baseRoleKey === BASE_ROLE_KEYS.OWNER ||
      (actor.baseRoleKey === BASE_ROLE_KEYS.MANAGER
        ? actor.branchIds.includes(branchId)
        : actor.departmentIds.includes(departmentId));
    if (!allowed)
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'You do not have access to this department.',
      });
  }
}
