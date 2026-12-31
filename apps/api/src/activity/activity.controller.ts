import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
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

  @ApiOperation({ summary: 'Download filtered activity logs as CSV' })
  @Get('csv')
  async downloadCsv(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListActivityQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.activity.csv(actor, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="cadence-activity-logs.csv"',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(csv);
  }
}
