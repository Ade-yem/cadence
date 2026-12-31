import { Global, Module } from '@nestjs/common';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionRenewalJobController } from './subscription-renewal-job.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { EntitlementService } from './entitlement.service.js';
import { FlutterwaveService } from './flutterwave.service.js';
import { CrosspointService } from './crosspoint.service.js';
import { AuditModule } from '../audit/audit.module.js';

@Global()
@Module({
  imports: [AuditModule],
  controllers: [SubscriptionsController, SubscriptionRenewalJobController],
  providers: [
    SubscriptionsService,
    EntitlementService,
    FlutterwaveService,
    CrosspointService,
  ],
  exports: [
    SubscriptionsService,
    EntitlementService,
    FlutterwaveService,
    CrosspointService,
  ],
})
export class SubscriptionsModule {}
