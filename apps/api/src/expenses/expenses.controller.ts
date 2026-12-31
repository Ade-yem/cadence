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
  CreateExpenseDto,
  DecideExpenseDto,
  DenyReceiptDto,
  ListExpensesQueryDto,
  RecipientsQueryDto,
} from './expenses.dto.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('Expenses')
@ApiCookieAuth('better-auth.session_token')
@Controller('expenses')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @ApiOperation({ summary: 'Record an expense' })
  @Post()
  @RequirePermission(PERMISSION_KEYS.EXPENSES_CREATE)
  create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateExpenseDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.create(actor, body, key);
  }

  @ApiOperation({ summary: 'List expenses' })
  @Get()
  @RequirePermission(PERMISSION_KEYS.EXPENSES_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListExpensesQueryDto,
  ) {
    return this.expenses.list(actor, query);
  }

  @ApiOperation({ summary: 'Owners and managers cash can be handed to' })
  @Get('recipients')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_CREATE)
  recipients(
    @CurrentActor() actor: ActorContext,
    @Query() query: RecipientsQueryDto,
  ) {
    return this.expenses.recipients(actor, query.departmentId);
  }

  @ApiOperation({ summary: 'Say that cash handed to you never arrived' })
  @Post(':id/deny-receipt')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_READ)
  denyReceipt(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: DenyReceiptDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.denyReceipt(actor, id, body.note, key);
  }

  @ApiOperation({ summary: 'Confirm that you received cash handed to you' })
  @Post(':id/confirm-receipt')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_READ)
  confirmReceipt(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.confirmReceipt(actor, id, key);
  }

  @ApiOperation({ summary: 'Approve a pending expense' })
  @Post(':id/approve')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_APPROVE)
  approve(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: DecideExpenseDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.decide(actor, id, 'APPROVED', body, key);
  }

  @ApiOperation({ summary: 'Reject a pending expense' })
  @Post(':id/reject')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_APPROVE)
  reject(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: DecideExpenseDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.decide(actor, id, 'REJECTED', body, key);
  }

  @ApiOperation({ summary: 'Reverse an approved expense' })
  @Post(':id/reverse')
  @RequirePermission(PERMISSION_KEYS.LEDGER_REVERSE)
  reverse(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: ReasonDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.expenses.reverse(actor, id, body.reason, key);
  }
}
