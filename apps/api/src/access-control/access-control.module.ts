import { Global, Module } from '@nestjs/common';
import { AccessControlController } from './access-control.controller.js';
import { AccessControlService } from './access-control.service.js';
import { PermissionResolutionService } from './permission-resolution.service.js';
import { AuditModule } from '../audit/audit.module.js';

@Global()
@Module({
  imports: [AuditModule],
  controllers: [AccessControlController],
  providers: [AccessControlService, PermissionResolutionService],
  exports: [AccessControlService, PermissionResolutionService],
})
export class AccessControlApiModule {}
