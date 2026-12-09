import { Module } from '@nestjs/common';
import { TenantsController } from './tenants.controller.js';
import { TenantsCurrentController } from './tenants-current.controller.js';
import { TenantsService } from './tenants.service.js';
import { TenantProfileService } from './tenant-profile.service.js';
import { TenantSettingsService } from './tenant-settings.service.js';
import { TenantTemplateSeederService } from './tenant-template-seeder.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [TenantsController, TenantsCurrentController],
  providers: [
    TenantsService,
    TenantProfileService,
    TenantSettingsService,
    TenantTemplateSeederService,
  ],
  exports: [
    TenantsService,
    TenantProfileService,
    TenantSettingsService,
    TenantTemplateSeederService,
  ],
})
export class TenantsModule {}
