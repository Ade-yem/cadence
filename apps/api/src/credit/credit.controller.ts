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
import { LedgerQueryDto, RepaymentBodyDto } from './credit.dto.js';
import { CustomerLedgerService } from './customer-ledger.service.js';

@ApiTags('Customer credit')
@ApiCookieAuth('better-auth.session_token')
@Controller('credit')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class CreditAccountsController {
  constructor(private readonly ledger: CustomerLedgerService) {}

  @ApiOperation({ summary: 'Who owes the business, how much and since when' })
  @Get('accounts')
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_LEDGER_READ)
  accounts(@CurrentActor() actor: ActorContext) {
    return this.ledger.accounts(actor);
  }
}

@ApiTags('Customer credit')
@ApiCookieAuth('better-auth.session_token')
@Controller('customers/:id')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class CreditController {
  constructor(private readonly ledger: CustomerLedgerService) {}

  @ApiOperation({ summary: 'A customer’s debt history, balance and aging' })
  @Get('ledger')
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_LEDGER_READ)
  view(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Query() query: LedgerQueryDto,
  ) {
    return this.ledger.view(actor, id, query.limit ?? 50, query.cursor);
  }

  @ApiOperation({ summary: 'Record a debt repayment' })
  @Post('repayments')
  @RequirePermission(PERMISSION_KEYS.REPAYMENTS_CREATE)
  repay(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: RepaymentBodyDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.ledger.repay(actor, id, body, key);
  }
}
