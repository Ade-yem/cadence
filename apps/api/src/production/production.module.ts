import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ProductionController } from './production.controller.js';
import { ProductionService } from './production.service.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [ProductionController],
  providers: [ProductionService],
})
export class ProductionModule {}
