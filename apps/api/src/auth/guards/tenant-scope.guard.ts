import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { extractRows, type Database } from '../../database/database.types.js';
import { TenantDbService } from '../../database/tenant-db.service.js';
import * as schema from '../../database/schema/index.js';
import { PermissionResolutionService } from '../../access-control/permission-resolution.service.js';
import type { ActorContext } from '../actor-context.js';
import { RoleKey } from '@repo/shared';

/**
 * Guard that verifies the caller's active tenant membership and enforces
 * branch and department access scopes. Rejects inactive departments and
 * cross-tenant header tampering.
 */
@Injectable()
export class TenantScopeGuard implements CanActivate {
  private readonly logger = new Logger(TenantScopeGuard.name);

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly permissionResolution: PermissionResolutionService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  /**
   * Evaluates whether the request has an active tenant membership and valid selectors.
   *
   * @param context - The execution context of the incoming request.
   * @returns True if the request is authorized within tenant and selector scopes.
   * @throws {UnauthorizedException} If user is unauthenticated.
   * @throws {ForbiddenException} If membership is missing, suspended, or selectors are invalid/inactive.
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<
      Request & {
        user?: { id: string };
        actorContext?: ActorContext;
        id?: string;
      }
    >();

    const userId = request.user?.id;
    if (!userId) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Authentication is required',
      });
    }

    const tenantHeader = request.headers['x-tenant-id'];
    const branchHeader = request.headers['x-branch-id'];
    const departmentHeader = request.headers['x-department-id'];

    type MembershipRow = {
      id: string;
      tenantId: string;
      roleKey: string;
      status: string;
    };

    let activeMemberships: MembershipRow[];
    if (this.tenantDb) {
      const res = await this.db.execute(
        sql`SELECT id, tenant_id, role_key, status FROM public.auth_get_user_memberships(${userId})`,
      );
      activeMemberships = extractRows<{
        id: string;
        tenant_id: string;
        role_key: string;
        status: string;
      }>(res)
        .filter((r) => r.status === 'ACTIVE')
        .map((r) => ({
          id: r.id,
          tenantId: r.tenant_id,
          roleKey: r.role_key,
          status: r.status,
        }));
    } else {
      const rows = await this.db
        .select()
        .from(schema.tenantMemberships)
        .where(
          tenantHeader && typeof tenantHeader === 'string'
            ? and(
                eq(schema.tenantMemberships.authUserId, userId),
                eq(schema.tenantMemberships.tenantId, tenantHeader),
                eq(schema.tenantMemberships.status, 'ACTIVE'),
              )
            : and(
                eq(schema.tenantMemberships.authUserId, userId),
                eq(schema.tenantMemberships.status, 'ACTIVE'),
              ),
        )
        .orderBy(
          asc(schema.tenantMemberships.createdAt),
          asc(schema.tenantMemberships.id),
        );
      activeMemberships = rows;
    }

    const membership =
      tenantHeader && typeof tenantHeader === 'string'
        ? activeMemberships.find((m) => m.tenantId === tenantHeader)
        : activeMemberships[0];

    if (!membership) {
      this.logger.warn(
        `Pre-membership tenant scope denial for user=${userId} x-tenant-id=${typeof tenantHeader === 'string' ? tenantHeader : 'none'}`,
      );
      throw new ForbiddenException({
        code: 'ACTIVE_TENANT_REQUIRED',
        message: 'No active tenant membership found for caller',
      });
    }

    const runInTenant = async (client: Database) => {
      // Check tenant active/suspended status
      const [tenantRecord] = await client
        .select({ id: schema.tenants.id, status: schema.tenants.status })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, membership.tenantId));

      if (tenantRecord?.status === 'SUSPENDED') {
        const path = request.path || request.url || '';
        const method = request.method || 'GET';
        const isSubscriptionRoute = path.includes('/subscriptions');
        const isMutatingMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(
          method.toUpperCase(),
        );

        if (isMutatingMethod && !isSubscriptionRoute) {
          throw new ForbiddenException({
            code: 'ACTIVE_TENANT_REQUIRED',
            message:
              'Tenant is suspended due to past-due subscription. Operational mutations are locked.',
          });
        }
      }

      // Query assigned branch IDs
      const branchRows = await client
        .select({ branchId: schema.membershipBranches.branchId })
        .from(schema.membershipBranches)
        .where(eq(schema.membershipBranches.membershipId, membership.id));
      const branchIds = branchRows.map((r) => r.branchId);

      // Query assigned department IDs
      const deptRows = await client
        .select({ departmentId: schema.membershipDepartments.departmentId })
        .from(schema.membershipDepartments)
        .where(eq(schema.membershipDepartments.membershipId, membership.id));
      const departmentIds = deptRows.map((r) => r.departmentId);

      // If branch selector header is provided, verify scope
      let activeBranchId: string | undefined = undefined;
      if (branchHeader && typeof branchHeader === 'string') {
        if (
          membership.roleKey !== 'OWNER' &&
          !branchIds.includes(branchHeader)
        ) {
          throw new ForbiddenException({
            code: 'SCOPE_FORBIDDEN',
            message:
              'Branch selector is outside authorized membership branches',
          });
        }
        activeBranchId = branchHeader;
      }

      // If department selector header is provided, verify scope and active status
      let activeDepartmentId: string | undefined = undefined;
      if (departmentHeader && typeof departmentHeader === 'string') {
        const [deptRecord] = await client
          .select({
            id: schema.departments.id,
            status: schema.departments.status,
          })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.id, departmentHeader),
              eq(schema.departments.tenantId, membership.tenantId),
            ),
          );

        if (!deptRecord) {
          throw new ForbiddenException({
            code: 'SCOPE_FORBIDDEN',
            message: 'Department not found in tenant scope',
          });
        }

        if (deptRecord.status !== 'ACTIVE') {
          throw new ForbiddenException({
            code: 'SCOPE_FORBIDDEN',
            message:
              'Inactive departments cannot be selected for active operations',
          });
        }

        if (
          membership.roleKey !== 'OWNER' &&
          !departmentIds.includes(departmentHeader)
        ) {
          throw new ForbiddenException({
            code: 'SCOPE_FORBIDDEN',
            message:
              'Department selector is outside authorized membership departments',
          });
        }
        activeDepartmentId = departmentHeader;
      }

      // Calculate effective permissions via single PermissionResolutionService
      const effectivePermissions = this.tenantDb
        ? await this.permissionResolution.resolveRolePermissions(
            membership.tenantId,
            membership.roleKey,
            client,
          )
        : await this.permissionResolution.resolveRolePermissions(
            membership.tenantId,
            membership.roleKey,
          );

      return {
        branchIds,
        departmentIds,
        activeBranchId,
        activeDepartmentId,
        effectivePermissions,
      };
    };

    const resolved = this.tenantDb
      ? await this.tenantDb.withTenantTransaction(membership.tenantId, (tx) =>
          runInTenant(tx as unknown as Database),
        )
      : await runInTenant(this.db);

    const actorContext: ActorContext = {
      requestId:
        request.id || (request.headers['x-request-id'] as string) || 'unknown',
      authUserId: userId,
      membershipId: membership.id,
      tenantId: membership.tenantId,
      role: membership.roleKey as RoleKey,
      branchIds: resolved.branchIds,
      departmentIds: resolved.departmentIds,
      activeBranchId: resolved.activeBranchId,
      activeDepartmentId: resolved.activeDepartmentId,
      permissions: resolved.effectivePermissions,
    };

    request.actorContext = actorContext;
    return true;
  }
}
