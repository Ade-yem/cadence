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
import {
  CancelPurchaseOrderDto,
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  PurchasingSummaryQueryDto,
} from './purchase-orders.dto.js';
import { PurchaseOrdersService } from './purchase-orders.service.js';

@ApiTags('Procurement')
@ApiCookieAuth('better-auth.session_token')
@Controller('procurement/purchase-orders')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrders: PurchaseOrdersService) {}

  @ApiOperation({ summary: 'Raise a purchase order for a store' })
  @Post()
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_CREATE)
  create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreatePurchaseOrderDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.purchaseOrders.create(actor, body, key);
  }

  @ApiOperation({ summary: 'List purchase orders' })
  @Get()
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListPurchaseOrdersQueryDto,
  ) {
    return this.purchaseOrders.list(actor, query);
  }

  @ApiOperation({
    summary: 'Ordered and delivered since a date, and what is still to come',
  })
  @Get('summary')
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_READ)
  summary(
    @CurrentActor() actor: ActorContext,
    @Query() query: PurchasingSummaryQueryDto,
  ) {
    return this.purchaseOrders.summary(actor, query);
  }

  @ApiOperation({ summary: 'Get one purchase order' })
  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_READ)
  get(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.purchaseOrders.get(actor, id);
  }

  @ApiOperation({ summary: 'Cancel an open purchase order with no receipts' })
  @Post(':id/cancel')
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_PO_CANCEL)
  cancel(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: CancelPurchaseOrderDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.purchaseOrders.cancel(actor, id, body, key);
  }
}
