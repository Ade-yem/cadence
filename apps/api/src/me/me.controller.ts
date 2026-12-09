import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { MeActiveContextDto } from '@repo/shared';
import type { Request } from 'express';
import { AccessContextResolver } from '../access-control/access-context.resolver.js';
import { SessionGuard } from '../auth/guards/session.guard.js';

/**
 * Controller exposing identity and active operational context discovery.
 */
@ApiTags('Identity')
@ApiCookieAuth('better-auth.session_token')
@Controller('me')
@UseGuards(SessionGuard)
export class MeController {
  constructor(private readonly accessContextResolver: AccessContextResolver) {}

  /**
   * Resolves the authenticated caller's profile, tenant memberships, and active context.
   *
   * @param req - Request object containing authenticated user credentials.
   * @returns Object containing user profile, array of memberships, and primary activeContext.
   */
  @Get()
  @ApiOperation({
    summary: 'Discover authenticated identity and scopes',
    description:
      'Resolves the authenticated user, active tenant memberships, roles, effective permissions, branches, departments, entitlements, and selector errors.',
  })
  @ApiOkResponse({
    description: 'Identity and scopes summary successfully resolved.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  async getMe(
    @Req() req: Request & { user: { id: string; email: string; name: string } },
  ) {
    const requestedTenantId = req.headers?.['x-tenant-id'];
    const requestedBranchId = req.headers?.['x-branch-id'];
    const requestedDepartmentId = req.headers?.['x-department-id'];

    const result = await this.accessContextResolver.resolve(req.user.id, {
      tenantId:
        typeof requestedTenantId === 'string' && requestedTenantId
          ? requestedTenantId
          : undefined,
      branchId:
        typeof requestedBranchId === 'string' && requestedBranchId
          ? requestedBranchId
          : undefined,
      departmentId:
        typeof requestedDepartmentId === 'string' && requestedDepartmentId
          ? requestedDepartmentId
          : undefined,
    });

    const activeContext: MeActiveContextDto | null = result.activeContext
      ? {
          tenantId: result.activeContext.tenantId,
          tenantName: result.activeContext.tenantName,
          tenantLogoUrl: result.activeContext.tenantLogoUrl,
          tenantStatus: result.activeContext.tenantStatus,
          membershipId: result.activeContext.membershipId,
          role: result.activeContext.roleCode,
          roleDetails: {
            code: result.activeContext.roleCode,
            name: result.activeContext.roleName,
            baseRoleKey: result.activeContext.baseRoleKey,
            isSystem: result.activeContext.isSystem,
          },
          permissions: [...result.activeContext.permissions].sort(),
          branches: result.activeContext.branches,
          departments: result.activeContext.departments,
          activeBranchId: result.activeContext.activeBranchId,
          activeDepartmentId: result.activeContext.activeDepartmentId,
          selectorErrors: result.activeContext.selectorErrors,
          entitlements: result.activeContext.entitlements,
        }
      : null;

    return {
      user: {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
      },
      memberships: result.memberships.map((m) => ({
        id: m.id,
        tenantId: m.tenantId,
        tenantName: m.tenantName,
        role: m.roleKey,
        status: m.status,
      })),
      activeContext,
    };
  }
}
