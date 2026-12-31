import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type DepartmentCapability,
} from '@repo/shared';
import { and, eq } from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';

/**
 * Enforces department-level capabilities inside operating transactions.
 * Runs after `LocationService.assert`. The owner is exempt (except for the
 * Reception-only order guard).
 */
@Injectable()
export class CapabilityService {
  /**
   * Asserts that the specified department has `capability` enabled.
   *
   * @param tx - Active tenant-scoped transaction.
   * @param actor - Authenticated actor context.
   * @param departmentId - Target department UUID.
   * @param capability - Required capability key.
   * @throws {ForbiddenException} With `ERROR_CODES.CAPABILITY_OFF` when disabled.
   */
  async assert(
    tx: TenantTx,
    actor: ActorContext,
    departmentId: string,
    capability: DepartmentCapability,
  ): Promise<void> {
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) return;

    const [department] = await tx
      .select({ capabilities: schema.departments.capabilities })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, actor.tenantId),
          eq(schema.departments.id, departmentId),
        ),
      )
      .limit(1);

    const caps = department?.capabilities ?? [];
    if (!caps.includes(capability)) {
      throw new ForbiddenException({
        code: ERROR_CODES.CAPABILITY_OFF,
        message: 'This department cannot perform that action.',
      });
    }
  }

  /**
   * Asserts that at least one of the actor's active departments has `capability`.
   * Used for actions that name no department (such as catalogue or customer creation).
   */
  async assertAny(
    tx: TenantTx,
    actor: ActorContext,
    capability: DepartmentCapability,
  ): Promise<void> {
    if (actor.baseRoleKey === BASE_ROLE_KEYS.OWNER) return;
    if (actor.departmentIds.length === 0) {
      throw new ForbiddenException({
        code: ERROR_CODES.CAPABILITY_OFF,
        message: 'None of your departments can perform that action.',
      });
    }

    const rows = await tx
      .select({
        id: schema.departments.id,
        capabilities: schema.departments.capabilities,
      })
      .from(schema.departments)
      .where(
        and(
          eq(schema.departments.tenantId, actor.tenantId),
          eq(schema.departments.status, 'ACTIVE'),
        ),
      );

    const allowedIds = new Set(actor.departmentIds);
    const ok = rows.some(
      (d) => allowedIds.has(d.id) && (d.capabilities ?? []).includes(capability),
    );
    if (!ok) {
      throw new ForbiddenException({
        code: ERROR_CODES.CAPABILITY_OFF,
        message: 'None of your departments can perform that action.',
      });
    }
  }
}
