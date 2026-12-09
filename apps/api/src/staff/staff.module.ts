import { Module } from '@nestjs/common';
import { StaffController } from './staff.controller.js';
import { StaffInvitationsController } from './staff-invitations.controller.js';
import { InvitationsController } from '../invitations/invitations.controller.js';
import { StaffService } from './staff.service.js';
import { StaffInvitationsService } from './staff-invitations.service.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  controllers: [
    StaffInvitationsController,
    StaffController,
    InvitationsController,
  ],
  providers: [StaffService, StaffInvitationsService],
  exports: [StaffService, StaffInvitationsService],
})
export class StaffModule {}
