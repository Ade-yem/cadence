import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AccessContextResolver } from '../../access-control/access-context.resolver.js';
import type { ActorContext } from '../actor-context.js';

/**
 * Guard that verifies the caller's active tenant membership and enforces
 * branch and department access scopes via `AccessContextResolver`.
 */
@Injectable()
export class TenantScopeGuard implements CanActivate {
  private readonly logger = new Logger(TenantScopeGuard.name);

  constructor(
    private readonly accessContextResolver: AccessContextResolver,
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

    const requestedTenantId =
      typeof tenantHeader === 'string' && tenantHeader
        ? tenantHeader
        : undefined;
    const requestedBranchId =
      typeof branchHeader === 'string' && branchHeader
        ? branchHeader
        : undefined;
    const requestedDepartmentId =
      typeof departmentHeader === 'string' && departmentHeader
        ? departmentHeader
        : undefined;

    const { activeContext } = await this.accessContextResolver.resolve(userId, {
      tenantId: requestedTenantId,
      branchId: requestedBranchId,
      departmentId: requestedDepartmentId,
    });

    if (!activeContext) {
      this.logger.warn(
        `Pre-membership tenant scope denial for user=${userId} x-tenant-id=${requestedTenantId ?? 'none'}`,
      );
      throw new ForbiddenException({
        code: 'ACTIVE_TENANT_REQUIRED',
        message: 'No active tenant membership found for caller',
      });
    }

    if (activeContext.tenantStatus === 'SUSPENDED') {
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

    if (activeContext.selectorErrors.length > 0) {
      throw new ForbiddenException({
        code: 'SCOPE_FORBIDDEN',
        message: activeContext.selectorErrors[0]!.message,
      });
    }

    const actorContext: ActorContext = {
      requestId:
        request.id || (request.headers['x-request-id'] as string) || 'unknown',
      authUserId: userId,
      membershipId: activeContext.membershipId,
      tenantId: activeContext.tenantId,
      role: activeContext.roleCode,
      roleCode: activeContext.roleCode,
      baseRoleKey: activeContext.baseRoleKey,
      roleName: activeContext.roleName,
      branchIds: activeContext.branchIds,
      departmentIds: activeContext.departmentIds,
      activeBranchId: activeContext.activeBranchId ?? undefined,
      activeDepartmentId: activeContext.activeDepartmentId ?? undefined,
      permissions: activeContext.permissions,
    };

    request.actorContext = actorContext;
    return true;
  }
}
