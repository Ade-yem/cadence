import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { ActorContext } from '../auth/actor-context.js';
import { CurrentActor } from '../auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../auth/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../auth/guards/permission.guard.js';
import { SessionGuard } from '../auth/guards/session.guard.js';
import { TenantScopeGuard } from '../auth/guards/tenant-scope.guard.js';
import { PERMISSION_KEYS } from '../access-control/permissions.js';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { createUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import {
  CreateSupplierDto,
  UpdateSupplierDto,
} from './dto/supplier.dto.js';
import { SuppliersService } from './suppliers.service.js';

/**
 * Controller exposing endpoints for vendor and raw-material supplier records.
 */
@ApiTags('Suppliers')
@ApiCookieAuth('better-auth.session_token')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Tenant UUID for multi-tenant context resolution',
  required: false,
})
@Controller('suppliers')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.SUPPLIERS_READ)
  @ApiOperation({
    summary: 'List tenant suppliers',
    description:
      'Retrieves paginated ingredient, flour, packaging, and equipment suppliers.',
  })
  @ApiOkResponse({ description: 'Paginated list of supplier records.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'Caller lacks suppliers:read permission.',
  })
  async list(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.suppliersService.list(actor.tenantId, query);
  }

  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.SUPPLIERS_READ)
  @ApiOperation({ summary: 'Get supplier by ID' })
  @ApiOkResponse({ description: 'Supplier record.' })
  async findOne(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.suppliersService.findById(actor, id);
  }

  @Post()
  @RequirePermission(PERMISSION_KEYS.SUPPLIERS_MANAGE)
  @ApiOperation({
    summary: 'Create a supplier profile',
    description:
      'Registers a new raw materials or consumables vendor with contact details and external references.',
  })
  @ApiCreatedResponse({ description: 'Supplier created successfully.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'Caller lacks suppliers:manage permission.',
  })
  async create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateSupplierDto,
  ) {
    return this.suppliersService.create(actor.tenantId, actor, body);
  }

  @Patch(':id')
  @RequirePermission(PERMISSION_KEYS.SUPPLIERS_MANAGE)
  @ApiOperation({ summary: 'Update a supplier profile' })
  @ApiOkResponse({ description: 'Updated supplier record.' })
  async update(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: UpdateSupplierDto,
  ) {
    return this.suppliersService.update(actor, id, body);
  }
}
