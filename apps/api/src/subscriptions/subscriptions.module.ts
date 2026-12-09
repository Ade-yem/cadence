import { Global, Module } from '@nestjs/common';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { EntitlementService } from './entitlement.service.js';
import { FlutterwaveService } from './flutterwave.service.js';
import { AuditModule } from '../audit/audit.module.js';

@Global()
@Module({
  imports: [AuditModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, EntitlementService, FlutterwaveService],
  exports: [SubscriptionsService, EntitlementService, FlutterwaveService],
})
export class SubscriptionsModule {}
