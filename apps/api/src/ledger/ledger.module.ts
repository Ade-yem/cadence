import { Global, Module } from '@nestjs/common';
import { IdempotencyModule } from '../common/idempotency/idempotency.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CapabilityService } from './capability.service.js';
import { DocumentNumberService } from './document-number.service.js';
import { InventoryLedgerService } from './inventory-ledger.service.js';
import { LocationService } from './location.service.js';
import { LedgerMutationService } from './ledger-mutation.service.js';

const providers = [
  CapabilityService,
  DocumentNumberService,
  InventoryLedgerService,
  LocationService,
  LedgerMutationService,
];

/** Shared posting primitives for every operating workflow. */
@Global()
@Module({
  imports: [DatabaseModule, IdempotencyModule],
  providers,
  exports: providers,
})
export class LedgerModule {}
