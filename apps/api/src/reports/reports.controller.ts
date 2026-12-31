import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ERROR_CODES } from '@repo/shared';
import type { Response } from 'express';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import {
  ReportsService,
  type ReportQuery,
  type ReportView,
} from './reports.service.js';

const VIEWS = new Set<string>(['summary', 'sales', 'production', 'stock', 'cash']);

@ApiTags('Reports')
@ApiCookieAuth('better-auth.session_token')
@Controller('reports')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  @RequirePermission(PERMISSION_KEYS.RECONCILIATION_READ)
  @ApiOperation({ summary: 'Daily operational overview for owner or manager' })
  overview(
    @CurrentActor() actor: ActorContext,
    @Query('date') date?: string,
  ) {
    return this.reports.overview(actor, date);
  }

  @Get(':view.csv')
  @RequirePermission(PERMISSION_KEYS.RECONCILIATION_READ)
  @ApiOperation({ summary: 'Download report figures as CSV' })
  async downloadCsv(
    @CurrentActor() actor: ActorContext,
    @Param('view') view: string,
    @Query() query: ReportQuery,
    @Res() res: Response,
  ) {
    if (!VIEWS.has(view)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Unknown report view.',
      });
    }
    const csv = await this.reports.csv(actor, view as ReportView, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="cadence-report-${view}.csv"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(csv);
  }

  @Get(':view')
  @RequirePermission(PERMISSION_KEYS.RECONCILIATION_READ)
  @ApiOperation({ summary: 'Get report view compared against prior period' })
  getReport(
    @CurrentActor() actor: ActorContext,
    @Param('view') view: string,
    @Query() query: ReportQuery,
  ) {
    if (!VIEWS.has(view)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Unknown report view.',
      });
    }
    return this.reports.report(actor, view as ReportView, query);
  }
}
