import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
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
  AssignableQueryDto,
  AssignShiftDto,
  CopyRosterDto,
  HandoversQueryDto,
  RosterQueryDto,
} from './roster.dto.js';
import { RosterService } from './roster.service.js';
import { ShiftsService } from './shifts.service.js';

@ApiTags('Shifts')
@ApiCookieAuth('better-auth.session_token')
@Controller('shifts')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class RosterController {
  constructor(
    private readonly roster: RosterService,
    private readonly shifts: ShiftsService,
  ) {}

  @ApiOperation({ summary: 'Each department in scope and its open shift' })
  @Get('on-duty')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  onDuty(@CurrentActor() actor: ActorContext) {
    return this.roster.onDuty(actor);
  }

  @ApiOperation({ summary: 'Closed shifts and how their counts came out' })
  @Get('handovers')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  handovers(
    @CurrentActor() actor: ActorContext,
    @Query() query: HandoversQueryDto,
  ) {
    return this.shifts.handovers(actor, query);
  }

  @ApiOperation({ summary: 'Who is assigned between two days, both included' })
  @Get('assignments')
  @RequirePermission(PERMISSION_KEYS.SHIFTS_READ)
  list(@CurrentActor() actor: ActorContext, @Query() query: RosterQueryDto) {
    return this.roster.list(actor, query);
  }

  @ApiOperation({ summary: 'People who can lead a department' })
  @Get('assignable')
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  assignable(
    @CurrentActor() actor: ActorContext,
    @Query() query: AssignableQueryDto,
  ) {
    return this.roster.assignable(actor, query.departmentId);
  }

  @ApiOperation({
    summary: 'Assign someone to one or more days, replacing who was there',
  })
  @Post('assignments')
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  assign(
    @CurrentActor() actor: ActorContext,
    @Body() body: AssignShiftDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.roster.assign(actor, body, key);
  }

  @ApiOperation({ summary: 'Fill a day’s empty shifts from another day' })
  @Post('assignments/copy')
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  copy(
    @CurrentActor() actor: ActorContext,
    @Body() body: CopyRosterDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.roster.copy(actor, body, key);
  }

  @ApiOperation({ summary: 'Take someone off a shift' })
  @Delete('assignments/:id')
  @HttpCode(204)
  @RequirePermission(PERMISSION_KEYS.STAFF_MANAGE)
  cancel(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.roster.cancel(actor, id);
  }
}
