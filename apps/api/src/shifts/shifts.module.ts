import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { IncidentsModule } from '../incidents/incidents.module.js';
import { RosterController } from './roster.controller.js';
import { RosterService } from './roster.service.js';
import { ShiftsController } from './shifts.controller.js';
import { ShiftsService } from './shifts.service.js';

@Module({
  imports: [DatabaseModule, AuditModule, IncidentsModule],
  // The roster's fixed paths come first, before `shifts/:id`.
  controllers: [RosterController, ShiftsController],
  providers: [ShiftsService, RosterService],
})
export class ShiftsModule {}
