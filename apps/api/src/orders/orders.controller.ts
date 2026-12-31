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
  AddPaymentsDto,
  CreateOrderDto,
  ListOrdersQueryDto,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';
import { ReceptionOnlyGuard } from './reception-only.guard.js';

@ApiTags('Orders')
@ApiCookieAuth('better-auth.session_token')
@Controller('orders')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @ApiOperation({ summary: 'Create an order, priced by the server' })
  @Post()
  @RequirePermission(PERMISSION_KEYS.ORDERS_CREATE)
  @UseGuards(ReceptionOnlyGuard)
  create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateOrderDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.orders.create(actor, body, key);
  }

  @ApiOperation({ summary: 'List orders' })
  @Get()
  @RequirePermission(PERMISSION_KEYS.ORDERS_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListOrdersQueryDto,
  ) {
    return this.orders.list(actor, query);
  }

  @ApiOperation({ summary: 'Get one order' })
  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.ORDERS_READ)
  get(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.orders.get(actor, id);
  }

  @ApiOperation({ summary: 'Add tenders to an order that is not fully paid' })
  @Post(':id/payments')
  @RequirePermission(PERMISSION_KEYS.PAYMENTS_CREATE)
  addPayments(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: AddPaymentsDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.orders.addPayments(actor, id, body.tenders, key);
  }

  @ApiOperation({ summary: 'Cancel an unpushed order with reversing entries' })
  @Post(':id/cancel')
  @RequirePermission(PERMISSION_KEYS.ORDERS_CANCEL)
  cancel(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: ReasonDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.orders.cancel(actor, id, body.reason, key);
  }
}
