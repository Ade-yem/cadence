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
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { createUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { DispatchService } from './dispatch.service.js';
import { FulfilDto, FulfilmentSummaryQueryDto, PushDto } from './orders.dto.js';

@ApiTags('Dispatch')
@ApiCookieAuth('better-auth.session_token')
@Controller()
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class DispatchController {
  constructor(private readonly dispatch: DispatchService) {}

  @ApiOperation({ summary: 'Dispatch departments an order can be sent to' })
  @Get('orders/dispatch-departments')
  @RequirePermission(PERMISSION_KEYS.ORDERS_PUSH)
  departments(@CurrentActor() actor: ActorContext) {
    return this.dispatch.departments(actor);
  }

  @ApiOperation({ summary: 'Push a settled order to Dispatch' })
  @Post('orders/:id/push')
  @RequirePermission(PERMISSION_KEYS.ORDERS_PUSH)
  push(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: PushDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.dispatch.push(actor, id, body.dispatchDepartmentId, key);
  }

  @ApiOperation({ summary: 'Orders waiting to be fulfilled (no money)' })
  @Get('fulfillment/queue')
  @RequirePermission(PERMISSION_KEYS.FULFILLMENT_READ)
  queue(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.dispatch.queue(actor, query);
  }

  @ApiOperation({
    summary: 'How much Dispatch accepted and fulfilled, and what still waits',
  })
  @Get('fulfillment/summary')
  @RequirePermission(PERMISSION_KEYS.FULFILLMENT_READ)
  summary(
    @CurrentActor() actor: ActorContext,
    @Query() query: FulfilmentSummaryQueryDto,
  ) {
    return this.dispatch.summary(actor, query);
  }

  @ApiOperation({ summary: 'Fulfil a pushed order and deduct stock' })
  @Post('orders/:id/fulfill')
  @RequirePermission(PERMISSION_KEYS.FULFILLMENT_COMPLETE)
  fulfil(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: FulfilDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.dispatch.fulfil(actor, id, body.deviceId, key);
  }
}
