import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { ListActivityQueryDto } from './activity.dto.js';
import { ActivityService } from './activity.service.js';

@ApiTags('Activity')
@ApiCookieAuth('better-auth.session_token')
@Controller('activity')
@UseGuards(SessionGuard, TenantScopeGuard)
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @ApiOperation({ summary: 'List department operational activity' })
  @Get()
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListActivityQueryDto,
  ) {
    return this.activity.list(actor, query);
  }
}
