import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { IncidentsModule } from '../incidents/incidents.module.js';
import { TransfersController } from './transfers.controller.js';
import { TransfersService } from './transfers.service.js';

@Module({
  imports: [DatabaseModule, AuditModule, IncidentsModule],
  controllers: [TransfersController],
  providers: [TransfersService],
})
export class TransfersModule {}
