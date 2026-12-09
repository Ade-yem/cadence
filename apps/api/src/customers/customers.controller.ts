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
import { CustomersService } from './customers.service.js';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
} from './dto/customer.dto.js';

/**
 * Controller exposing endpoints for customer management and credit ceilings.
 */
@ApiTags('Customers')
@ApiCookieAuth('better-auth.session_token')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Tenant UUID for multi-tenant context resolution',
  required: false,
})
@Controller('customers')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_READ)
  @ApiOperation({
    summary: 'List tenant customers',
    description:
      'Retrieves paginated tenant customers with contact fields restricted to authorized callers.',
  })
  @ApiOkResponse({ description: 'Paginated list of customer records.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'Caller lacks customers:read permission.',
  })
  async list(
    @CurrentActor() actor: ActorContext,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.customersService.list(actor.tenantId, query, actor);
  }

  @Get(':id')
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'Get customer by ID' })
  @ApiOkResponse({ description: 'Customer record.' })
  async findOne(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
  ) {
    return this.customersService.findById(actor, id);
  }

  @Post()
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_MANAGE)
  @ApiOperation({
    summary: 'Create a customer profile',
    description:
      'Registers a customer with contact details and optional credit ceiling threshold for ledger orders.',
  })
  @ApiCreatedResponse({
    description: 'Customer profile created successfully.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is required.' })
  @ApiForbiddenResponse({
    description: 'Caller lacks customers:manage permission.',
  })
  async create(
    @CurrentActor() actor: ActorContext,
    @Body() body: CreateCustomerDto,
  ) {
    return this.customersService.create(actor.tenantId, actor, body);
  }

  @Patch(':id')
  @RequirePermission(PERMISSION_KEYS.CUSTOMERS_MANAGE)
  @ApiOperation({ summary: 'Update a customer profile' })
  @ApiOkResponse({ description: 'Updated customer record.' })
  async update(
    @CurrentActor() actor: ActorContext,
    @Param('id', createUuidPipe()) id: string,
    @Body() body: UpdateCustomerDto,
  ) {
    return this.customersService.update(actor, id, body);
  }
}
