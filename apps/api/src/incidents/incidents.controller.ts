import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { IncidentService } from './incident.service.js';

@ApiTags('Incidents')
@ApiCookieAuth('better-auth.session_token')
@Controller('incidents')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class IncidentsController {
  constructor(private readonly incidents: IncidentService) {}

  @ApiOperation({ summary: 'List incidents (read only)' })
  @Get()
  @RequirePermission(PERMISSION_KEYS.INCIDENTS_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.incidents.list(actor, query);
  }
}
