import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { FinancesController } from './finances.controller.js';
import { FinancesService } from './finances.service.js';
import { IncomeService } from './income.service.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [FinancesController],
  providers: [FinancesService, IncomeService],
})
export class FinancesModule {}
