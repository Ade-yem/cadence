import { Controller, Get, Inject, Optional, Req, UseGuards } from '@nestjs/common';
import {
  ApiOperation,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiTags,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { getDrizzleToken } from '@nestjs/drizzle';
import { asc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { extractRows, type Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { PermissionResolutionService } from '../access-control/permission-resolution.service.js';
import { resolveTenantLogoUrl } from '../tenants/tenant-branding.js';

/**
 * Controller exposing identity and active operational context discovery.
 */
@ApiTags('Identity')
@ApiCookieAuth('better-auth.session_token')
@Controller('me')
@UseGuards(SessionGuard)
export class MeController {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly permissionResolution: PermissionResolutionService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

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
      'Resolves the authenticated user, active tenant memberships, roles, effective permissions, and the active tenant display name and logo URL without leaking sensitive secrets.',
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
    const userId = req.user.id;

    // Fetch memberships for this user via SECURITY DEFINER function
    let memberships: Array<{
      id: string;
      tenantId: string;
      roleKey: string;
      status: string;
    }>;

    if (this.tenantDb) {
      const res = await this.db.execute(
        sql`SELECT id, tenant_id, role_key, status FROM public.auth_get_user_memberships(${userId})`,
      );
      memberships = extractRows<{
        id: string;
        tenant_id: string;
        role_key: string;
        status: string;
      }>(res).map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        roleKey: r.role_key,
        status: r.status,
      }));
    } else {
      memberships = await this.db
        .select()
        .from(schema.tenantMemberships)
        .where(eq(schema.tenantMemberships.authUserId, userId))
        .orderBy(
          asc(schema.tenantMemberships.createdAt),
          asc(schema.tenantMemberships.id),
        );
    }

    const activeMemberships = memberships.filter((m) => m.status === 'ACTIVE');
    const requestedTenantId = req.headers?.['x-tenant-id'];
    const primaryMembership =
      typeof requestedTenantId === 'string' && requestedTenantId
        ? activeMemberships.find((m) => m.tenantId === requestedTenantId)
        : activeMemberships[0];

    let permissions: string[] = [];
    let tenantName = '';
    let tenantLogoUrl: string | null = null;
    if (primaryMembership) {
      const resolveInTenant = async (client: Database) => {
        const [tenant] = await client
          .select({
            name: schema.tenants.name,
            settings: schema.tenants.settings,
          })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, primaryMembership.tenantId))
          .limit(1);
        const name = tenant?.name ?? '';
        const logoUrl = resolveTenantLogoUrl(tenant?.settings);

        const perms = Array.from(
          await this.permissionResolution.resolveRolePermissions(
            primaryMembership.tenantId,
            primaryMembership.roleKey,
            this.tenantDb ? client : undefined,
          ),
        );
        return { name, logoUrl, perms };
      };

      const resolved = this.tenantDb
        ? await this.tenantDb.withTenantTransaction(
            primaryMembership.tenantId,
            (tx) => resolveInTenant(tx as unknown as Database),
          )
        : await resolveInTenant(this.db);

      tenantName = resolved.name;
      tenantLogoUrl = resolved.logoUrl;
      permissions = resolved.perms;
    }

    return {
      user: {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
      },
      memberships: memberships.map((m) => ({
        id: m.id,
        tenantId: m.tenantId,
        role: m.roleKey,
        status: m.status,
      })),
      activeContext: primaryMembership
        ? {
            tenantId: primaryMembership.tenantId,
            membershipId: primaryMembership.id,
            role: primaryMembership.roleKey,
            permissions,
            tenantName,
            tenantLogoUrl,
          }
        : null,
    };
  }
}
