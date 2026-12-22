import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { IncidentService } from './incident.service.js';
import { IncidentsController } from './incidents.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [IncidentsController],
  providers: [IncidentService],
  exports: [IncidentService],
})
export class IncidentsModule {}
