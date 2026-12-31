import { Module } from '@nestjs/common';
import { FlutterwaveWebhookController } from './flutterwave-webhook.controller.js';
import { FlutterwaveSignatureGuard } from './flutterwave-signature.guard.js';
import { CrosspointWebhookController } from './crosspoint-webhook.controller.js';
import { CrosspointSignatureGuard } from './crosspoint-signature.guard.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';

@Module({
  imports: [SubscriptionsModule],
  controllers: [FlutterwaveWebhookController, CrosspointWebhookController],
  providers: [FlutterwaveSignatureGuard, CrosspointSignatureGuard],
})
export class WebhooksModule {}
