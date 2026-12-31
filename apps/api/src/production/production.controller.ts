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
  BatchSummaryQueryDto,
  CreateBatchDto,
  ListBatchesQueryDto,
  SendBatchDto,
} from './production.dto.js';
import { ProductionService } from './production.service.js';

@ApiTags('Production')
@ApiCookieAuth('better-auth.session_token')
@Controller('production')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class ProductionController {
  constructor(private readonly production: ProductionService) {}

  @ApiOperation({ summary: 'Items and departments a batch may use' })
  @Get('options')
  @RequirePermission(PERMISSION_KEYS.PRODUCTION_CREATE)
  options(@CurrentActor() actor: ActorContext) {
    return this.production.options(actor);
  }

  @ApiOperation({
    summary: 'Record a production batch; it stays in Production until sent',
  })
  @Post('batches')
  @RequirePermission(PERMISSION_KEYS.PRODUCTION_CREATE)
  create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateBatchDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.production.create(actor, body, key);
  }

  @ApiOperation({ summary: 'List batches' })
  @Get('batches')
  @RequirePermission(PERMISSION_KEYS.PRODUCTION_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListBatchesQueryDto,
  ) {
    return this.production.list(actor, query);
  }

  @ApiOperation({ summary: 'What was made and wasted since a moment' })
  @Get('summary')
  @RequirePermission(PERMISSION_KEYS.PRODUCTION_READ)
  summary(
    @CurrentActor() actor: ActorContext,
    @Query() query: BatchSummaryQueryDto,
  ) {
    return this.production.summary(actor, query);
  }

  @ApiOperation({ summary: 'Get one batch' })
  @Get('batches/:id')
  @RequirePermission(PERMISSION_KEYS.PRODUCTION_READ)
  get(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.production.get(actor, id);
  }

  @ApiOperation({ summary: 'Send a recorded batch to Dispatch to be counted' })
  @Post('batches/:id/send')
  @RequirePermission(PERMISSION_KEYS.TRANSFER_CREATE)
  send(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: SendBatchDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.production.send(actor, id, body, key);
  }

  @ApiOperation({ summary: 'Reverse a batch Dispatch has not accepted' })
  @Post('batches/:id/reverse')
  @RequirePermission(PERMISSION_KEYS.LEDGER_REVERSE)
  reverse(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: ReasonDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.production.reverse(actor, id, body.reason, key);
  }
}
