import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ProcurementController } from './procurement.controller.js';
import { ProcurementService } from './procurement.service.js';
import { PurchaseOrdersController } from './purchase-orders.controller.js';
import { PurchaseOrdersService } from './purchase-orders.service.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [ProcurementController, PurchaseOrdersController],
  providers: [ProcurementService, PurchaseOrdersService],
})
export class ProcurementModule {}
