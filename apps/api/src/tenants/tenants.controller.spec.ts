import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { TenantsController } from './tenants.controller.js';
import type { TenantsService } from './tenants.service.js';

describe('TenantsController', () => {
  let controller: TenantsController;
  let mockTenantsService: {
    isBusinessNameAvailable: ReturnType<typeof vi.fn>;
    onboardTenant: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockTenantsService = {
      isBusinessNameAvailable: vi.fn(),
      onboardTenant: vi.fn(),
    };
    controller = new TenantsController(
      mockTenantsService as unknown as TenantsService,
    );
  });

  it('returns { available: true } when business name is available', async () => {
    mockTenantsService.isBusinessNameAvailable.mockResolvedValueOnce(true);

    const result = await controller.checkBusinessName('Golden Crust Bakery');

    expect(mockTenantsService.isBusinessNameAvailable).toHaveBeenCalledWith(
      'Golden Crust Bakery',
    );
    expect(result).toEqual({ available: true });
  });

  it('returns { available: false } when business name already exists', async () => {
    mockTenantsService.isBusinessNameAvailable.mockResolvedValueOnce(false);

    const result = await controller.checkBusinessName('Adeh Labs');

    expect(result).toEqual({ available: false });
  });

  it('throws BadRequestException when name query is blank', async () => {
    await expect(controller.checkBusinessName('   ')).rejects.toThrow(
      BadRequestException,
    );
  });
});
