import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiCookieAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import {
  UpdateTenantProfileDto,
  UpdateTenantSettingsDto,
} from './dto/tenant-profile.dto.js';
import { TenantProfileService } from './tenant-profile.service.js';
import { TenantSettingsService } from './tenant-settings.service.js';
import { MAX_LOGO_BYTES, TenantLogoService } from './tenant-logo.service.js';

/**
 * Controller exposing `GET/PATCH /tenants/current`, logo routes, and `GET/PATCH /tenants/current/settings`.
 */
@ApiTags('Tenants')
@ApiCookieAuth('better-auth.session_token')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Tenant UUID for multi-tenant context resolution',
  required: false,
})
@Controller('tenants/current')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class TenantsCurrentController {
  constructor(
    private readonly tenantProfileService: TenantProfileService,
    private readonly tenantSettingsService: TenantSettingsService,
    private readonly tenantLogoService: TenantLogoService,
  ) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.TENANT_READ)
  @ApiOperation({ summary: 'Get current tenant profile' })
  @ApiOkResponse({ description: 'Current tenant profile.' })
  async getProfile(@CurrentActor() actor: ActorContext) {
    return this.tenantProfileService.getCurrent(actor.tenantId);
  }

  @Patch()
  @RequirePermission(PERMISSION_KEYS.TENANT_UPDATE)
  @ApiOperation({ summary: 'Update current tenant profile' })
  @ApiOkResponse({ description: 'Updated tenant profile.' })
  async updateProfile(
    @CurrentActor() actor: ActorContext,
    @Body() body: UpdateTenantProfileDto,
  ) {
    return this.tenantProfileService.updateCurrent(actor, body);
  }

  @Get('logo')
  @ApiOperation({ summary: 'Get current tenant logo image' })
  async getLogo(
    @CurrentActor() actor: ActorContext,
    @Res() res: Response,
  ): Promise<void> {
    const logo = await this.tenantLogoService.get(actor.tenantId);
    res.setHeader('Content-Type', logo.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', `"${logo.sha256}"`);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.status(200).send(logo.bytes);
  }

  @Put('logo')
  @RequirePermission(PERMISSION_KEYS.TENANT_UPDATE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_LOGO_BYTES },
    }),
  )
  @ApiOperation({ summary: 'Upload or replace current tenant logo' })
  async putLogo(
    @CurrentActor() actor: ActorContext,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return this.tenantLogoService.upsert(actor, file?.buffer);
  }

  @Delete('logo')
  @RequirePermission(PERMISSION_KEYS.TENANT_UPDATE)
  @ApiOperation({ summary: 'Delete current tenant logo' })
  async deleteLogo(@CurrentActor() actor: ActorContext) {
    return this.tenantLogoService.remove(actor);
  }

  @Get('settings')
  @RequirePermission(PERMISSION_KEYS.SETTINGS_READ)
  @ApiOperation({ summary: 'Get current tenant operational settings' })
  @ApiOkResponse({ description: 'Current tenant operational settings.' })
  async getSettings(@CurrentActor() actor: ActorContext) {
    return this.tenantSettingsService.getCurrent(actor.tenantId);
  }

  @Patch('settings')
  @RequirePermission(PERMISSION_KEYS.SETTINGS_MANAGE)
  @ApiOperation({ summary: 'Update current tenant operational settings' })
  @ApiOkResponse({ description: 'Updated tenant operational settings.' })
  async updateSettings(
    @CurrentActor() actor: ActorContext,
    @Body() body: UpdateTenantSettingsDto,
  ) {
    return this.tenantSettingsService.updateCurrent(actor, body);
  }
}
