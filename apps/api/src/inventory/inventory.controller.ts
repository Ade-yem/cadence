import {
  Body,
  Controller,
  Get,
  Headers,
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
import {
  BalanceQueryDto,
  CreateAdjustmentDto,
  CreateCountDto,
  MovementQueryDto,
  StockHistoryQueryDto,
} from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';

@ApiTags('Inventory')
@ApiCookieAuth('better-auth.session_token')
@Controller('inventory')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  // Either raw or finished read access opens this; the service decides which rows are visible.
  @ApiOperation({ summary: 'Stock on hand (quantities only)' })
  @Get('balances')
  balances(
    @CurrentActor() actor: ActorContext,
    @Query() query: BalanceQueryDto,
  ) {
    return this.inventory.balances(actor, query);
  }

  @ApiOperation({ summary: 'Stock movement history' })
  @Get('movements')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_MOVEMENTS_READ)
  movements(
    @CurrentActor() actor: ActorContext,
    @Query() query: MovementQueryDto,
  ) {
    return this.inventory.movements(actor, query);
  }

  @ApiOperation({
    summary: 'One item’s movements in a department, with what was left',
  })
  @Get('history')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_READ)
  history(
    @CurrentActor() actor: ActorContext,
    @Query() query: StockHistoryQueryDto,
  ) {
    return this.inventory.history(actor, query);
  }

  @ApiOperation({ summary: 'Finished stock available in Dispatch' })
  @Get('availability')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_AVAILABILITY_READ)
  availability(@CurrentActor() actor: ActorContext) {
    return this.inventory.availability(actor);
  }

  @ApiOperation({ summary: 'Record a physical count' })
  @Post('counts')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_COUNT)
  count(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateCountDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.inventory.count(actor, body, key);
  }

  @ApiOperation({ summary: 'List physical counts' })
  @Get('counts')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_COUNT)
  counts(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.inventory.counts(actor, query);
  }

  @ApiOperation({ summary: 'Post an approved stock adjustment' })
  @Post('adjustments')
  @RequirePermission(PERMISSION_KEYS.INVENTORY_ADJUST)
  adjust(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateAdjustmentDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.inventory.adjust(actor, body, key);
  }
}
