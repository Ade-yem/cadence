import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ERROR_CODES } from '@repo/shared';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { SessionGuard } from '../auth/guards/session.guard.js';
import {
  AcceptInvitationDto,
  SetInvitationPasswordDto,
} from '../staff/dto/staff-invitation.dto.js';
import { StaffInvitationsService } from '../staff/staff-invitations.service.js';

@ApiTags('Staff')
@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly staffInvitationsService: StaffInvitationsService,
  ) {}

  @Get('preview')
  @ApiOperation({ summary: 'Preview a pending staff invitation' })
  async preview(@Query('token') token?: string) {
    if (!token || typeof token !== 'string') {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Invitation token is required.',
        requestId: randomUUID(),
      });
    }
    return this.staffInvitationsService.preview(token);
  }

  @Post('set-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set a first password from the invitation link and join',
  })
  setPassword(@Body() body: SetInvitationPasswordDto) {
    return this.staffInvitationsService.setPassword(body.token, body.password);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard)
  @ApiCookieAuth('better-auth.session_token')
  @ApiOperation({ summary: 'Accept a staff invitation for the signed-in user' })
  async accept(
    @Req() req: Request & { user: { id: string } },
    @Body() body: AcceptInvitationDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.staffInvitationsService.accept(
      req.user.id,
      body.token,
      idempotencyKey,
    );
  }
}
