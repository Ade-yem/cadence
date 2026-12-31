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
  CreateReceiptDto,
  ListReceiptsQueryDto,
  ReasonDto,
} from './procurement.dto.js';
import { ProcurementService } from './procurement.service.js';

@ApiTags('Procurement')
@ApiCookieAuth('better-auth.session_token')
@Controller('procurement/receipts')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class ProcurementController {
  constructor(private readonly procurement: ProcurementService) {}

  @ApiOperation({ summary: 'Record a delivery into a store' })
  @Post()
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_CREATE)
  create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateReceiptDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.procurement.create(actor, body, key);
  }

  @ApiOperation({ summary: 'Reverse a posted delivery with a linked record' })
  @Post(':id/reverse')
  @RequirePermission(PERMISSION_KEYS.LEDGER_REVERSE)
  reverse(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: ReasonDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.procurement.reverse(actor, id, body.reason, key);
  }

  @ApiOperation({ summary: 'List deliveries' })
  @Get()
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_READ)
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListReceiptsQueryDto,
  ) {
    return this.procurement.list(actor, query);
  }

  @ApiOperation({ summary: 'Get one delivery' })
  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.PROCUREMENT_READ)
  get(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.procurement.get(actor, id);
  }
}
