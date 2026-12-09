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
  ApiConflictResponse,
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
import { createUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CatalogService } from './catalog.service.js';
import {
  CreateCatalogItemDto,
  ListCatalogItemsQueryDto,
  UpdateCatalogItemDto,
} from './dto/catalog.dto.js';

/**
 * Controller exposing endpoints for master catalog inventory items.
 */
@ApiTags('Catalog')
@ApiCookieAuth('better-auth.session_token')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Tenant UUID for multi-tenant context resolution',
  required: false,
})
@Controller('items')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.ITEMS_READ)
  @ApiOperation({
    summary: 'List catalog items',
    description:
      'Retrieves paginated tenant inventory items with role and price visibility restrictions applied.',
  })
  @ApiOkResponse({ description: 'Paginated list of catalog items.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({ description: 'Caller lacks items:read permission.' })
  async list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListCatalogItemsQueryDto,
  ) {
    return this.catalogService.list(actor.tenantId, query, actor);
  }

  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.ITEMS_READ)
  @ApiOperation({ summary: 'Get catalog item by ID' })
  @ApiOkResponse({ description: 'Catalog item record.' })
  async findOne(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.catalogService.findById(actor, id);
  }

  @Post()
  @RequirePermission(PERMISSION_KEYS.ITEMS_MANAGE)
  @ApiOperation({
    summary: 'Create a catalog item',
    description:
      'Registers a new raw material, finished product, or packaging item with unique SKU and unit of measure.',
  })
  @ApiCreatedResponse({ description: 'Catalog item created successfully.' })
  @ApiConflictResponse({
    description: 'An item with this SKU already exists in the tenant.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'Caller lacks items:manage permission.',
  })
  async create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateCatalogItemDto,
  ) {
    return this.catalogService.create(actor.tenantId, actor, body);
  }

  @Patch(':id')
  @RequirePermission(PERMISSION_KEYS.ITEMS_MANAGE)
  @ApiOperation({ summary: 'Update a catalog item' })
  @ApiOkResponse({ description: 'Updated catalog item record.' })
  async update(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: UpdateCatalogItemDto,
  ) {
    return this.catalogService.update(actor, id, body);
  }
}
