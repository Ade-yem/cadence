import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { createUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { ReasonDto } from '../procurement/procurement.dto.js';
import {
  CreateIncomeDto,
  FinanceMovementsQueryDto,
  FinancePeriodQueryDto,
} from './finances.dto.js';
import { FinancesService } from './finances.service.js';
import { IncomeService } from './income.service.js';

@ApiTags('Finances')
@ApiCookieAuth('better-auth.session_token')
@Controller('finances')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class FinancesController {
  constructor(
    private readonly finances: FinancesService,
    private readonly income: IncomeService,
  ) {}

  @ApiOperation({ summary: 'Money in and out over a period' })
  @Get('summary')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_READ)
  summary(
    @CurrentActor() actor: ActorContext,
    @Query() query: FinancePeriodQueryDto,
  ) {
    return this.finances.summary(actor, query);
  }

  @ApiOperation({ summary: 'Every movement of money over a period' })
  @Get('movements')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_READ)
  movements(
    @CurrentActor() actor: ActorContext,
    @Query() query: FinanceMovementsQueryDto,
  ) {
    return this.finances.movements(actor, query);
  }

  @ApiOperation({ summary: 'Record income that is not an order or repayment' })
  @Post('income')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_APPROVE)
  record(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateIncomeDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.income.create(actor, body, key);
  }

  @ApiOperation({ summary: 'Take back income recorded by mistake' })
  @Post('income/:id/reverse')
  @RequirePermission(PERMISSION_KEYS.LEDGER_REVERSE)
  reverse(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: ReasonDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.income.reverse(actor, id, body.reason, key);
  }
}
