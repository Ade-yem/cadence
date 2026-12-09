import {
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { ListInvitationsQueryDto } from './dto/staff-invitation.dto.js';
import { StaffInvitationsService } from './staff-invitations.service.js';

@ApiTags('Staff')
@ApiCookieAuth('better-auth.session_token')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Tenant UUID for multi-tenant context resolution',
  required: false,
})
@Controller('staff/invitations')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class StaffInvitationsController {
  constructor(
    private readonly staffInvitationsService: StaffInvitationsService,
  ) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.STAFF_READ)
  @ApiOperation({ summary: 'List staff invitations' })
  @ApiOkResponse({ description: 'Paginated list of staff invitations.' })
  async list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListInvitationsQueryDto,
  ) {
    return this.staffInvitationsService.list(actor.tenantId, query);
  }

  @Post(':id/resend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  @ApiOperation({ summary: 'Resend a pending staff invitation' })
  @ApiOkResponse({ description: 'Invitation rotated and resent.' })
  async resend(
    @CurrentActor() actor: ActorContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.staffInvitationsService.resend(actor, id, idempotencyKey);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  @ApiOperation({ summary: 'Revoke a pending staff invitation' })
  async revoke(
    @CurrentActor() actor: ActorContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.staffInvitationsService.revoke(actor, id);
  }
}
