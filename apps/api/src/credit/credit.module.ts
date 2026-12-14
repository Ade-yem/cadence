import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CreditController } from './credit.controller.js';
import { CustomerLedgerService } from './customer-ledger.service.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [CreditController],
  providers: [CustomerLedgerService],
  exports: [CustomerLedgerService],
})
export class CreditModule {}
