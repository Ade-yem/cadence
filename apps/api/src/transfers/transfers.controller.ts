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
import { AcceptTransferDto, AcceptedQueryDto } from './transfers.dto.js';
import { TransfersService } from './transfers.service.js';

@ApiTags('Transfers')
@ApiCookieAuth('better-auth.session_token')
@Controller('transfers')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @ApiOperation({ summary: 'Transfers awaiting a blind count' })
  @Get('pending')
  @RequirePermission(PERMISSION_KEYS.TRANSFER_READ)
  pending(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.transfers.pending(actor, query);
  }

  @ApiOperation({ summary: 'Transfers already counted in, latest first' })
  @Get('accepted')
  @RequirePermission(PERMISSION_KEYS.TRANSFER_READ)
  accepted(
    @CurrentActor() actor: ActorContext,
    @Query() query: AcceptedQueryDto,
  ) {
    return this.transfers.accepted(actor, query);
  }

  @ApiOperation({ summary: 'Accept a transfer with counted quantities' })
  @Post(':id/accept')
  @RequirePermission(PERMISSION_KEYS.TRANSFER_ACCEPT)
  accept(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: AcceptTransferDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.transfers.accept(actor, id, body, key);
  }
}
