import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CreditModule } from '../credit/credit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { IncidentsModule } from '../incidents/incidents.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';

@Module({
  imports: [DatabaseModule, AuditModule, CreditModule, IncidentsModule],
  controllers: [DispatchController, OrdersController],
  providers: [OrdersService, DispatchService],
  exports: [OrdersService],
})
export class OrdersModule {}
