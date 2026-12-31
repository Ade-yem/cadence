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
  CoSignDto,
  CurrentShiftQueryDto,
  DraftHandoverDto,
  OpenShiftDto,
  SaveCountDto,
} from './shifts.dto.js';
import { ShiftsService } from './shifts.service.js';

@ApiTags('Shifts')
@ApiCookieAuth('better-auth.session_token')
@Controller('shifts')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @ApiOperation({ summary: 'Open a department shift' })
  @Post('open')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_OPEN)
  open(
    @CurrentActor() actor: ActorContext,
    @Body() body: OpenShiftDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.shifts.open(actor, body, key);
  }

  @ApiOperation({ summary: 'Get the current live shift for a department' })
  @Get('current')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  current(
    @CurrentActor() actor: ActorContext,
    @Query() query: CurrentShiftQueryDto,
  ) {
    return this.shifts.current(actor, query.departmentId);
  }

  @ApiOperation({
    summary: 'The last closed shift of a department, or null',
  })
  @Get('previous')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  previous(
    @CurrentActor() actor: ActorContext,
    @Query() query: CurrentShiftQueryDto,
  ) {
    return this.shifts.previous(actor, query.departmentId);
  }

  @ApiOperation({
    summary: 'A shift’s drawer: money in, money out and what should be there',
  })
  @Get(':id/cash')
  @RequirePermission(PERMISSION_KEYS.EXPENSES_CREATE)
  cash(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.shifts.cash(actor, id);
  }

  @ApiOperation({ summary: 'Get a shift by id' })
  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  get(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.shifts.get(actor, id);
  }

  @ApiOperation({
    summary: 'Get expected vs counted reconciliation for a shift',
  })
  @Get(':id/reconciliation')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  reconciliation(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.shifts.reconciliation(actor, id);
  }

  @ApiOperation({
    summary: 'Save Dispatch’s blind closing count, which can’t change after',
  })
  @Post(':id/count')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_OPEN)
  saveCount(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: SaveCountDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.shifts.saveCount(actor, id, body, key);
  }

  @ApiOperation({ summary: 'Submit closing counts for handover' })
  @Post(':id/draft-handover')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_OPEN)
  draftHandover(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: DraftHandoverDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.shifts.draftHandover(actor, id, body, key);
  }

  @ApiOperation({ summary: 'Co-sign or dispute a shift handover' })
  @Post(':id/co-sign')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_SEAL)
  coSign(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: CoSignDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.shifts.coSign(actor, id, body, key);
  }
}
