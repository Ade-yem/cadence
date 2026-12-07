import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDepartmentDto, UpdateDepartmentDto } from './department.dto.js';

const VALID_DEPARTMENT_TYPES = [
  'RECEPTION',
  'PRODUCTION',
  'DISPATCH',
  'STORE',
] as const;

describe('Department DTO Validation (DOF-01)', () => {
  it('TEST-DOF-API-001: CreateDepartmentDto accepts each value in DEPARTMENT_TYPES', async () => {
    for (const type of VALID_DEPARTMENT_TYPES) {
      const dto = plainToInstance(CreateDepartmentDto, {
        branchId: '123e4567-e89b-12d3-a456-426614174000',
        name: `Department ${type}`,
        code: `CODE_${type}`,
        type,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    }
  });

  it('TEST-DOF-API-002: CreateDepartmentDto rejects missing type or arbitrary string', async () => {
    const missingTypeDto = plainToInstance(CreateDepartmentDto, {
      branchId: '123e4567-e89b-12d3-a456-426614174000',
      name: 'Bread Kitchen',
      code: 'BREAD',
    });
    const missingErrors = await validate(missingTypeDto);
    expect(missingErrors.some((e) => e.property === 'type')).toBe(true);

    const invalidTypeDto = plainToInstance(CreateDepartmentDto, {
      branchId: '123e4567-e89b-12d3-a456-426614174000',
      name: 'Bread Kitchen',
      code: 'BREAD',
      type: 'BAKERY_CUSTOM',
    });
    const invalidErrors = await validate(invalidTypeDto);
    expect(invalidErrors.some((e) => e.property === 'type')).toBe(true);
  });

  it('TEST-DOF-API-003: UpdateDepartmentDto allows omitting type, accepts valid DEPARTMENT_TYPES, and rejects invalid type', async () => {
    const partialDto = plainToInstance(UpdateDepartmentDto, {
      name: 'Renamed Kitchen',
    });
    expect(await validate(partialDto)).toHaveLength(0);

    for (const type of VALID_DEPARTMENT_TYPES) {
      const validDto = plainToInstance(UpdateDepartmentDto, { type });
      expect(await validate(validDto)).toHaveLength(0);
    }

    const invalidDto = plainToInstance(UpdateDepartmentDto, {
      type: 'BAKERY_CUSTOM',
    });
    const invalidErrors = await validate(invalidDto);
    expect(invalidErrors.some((e) => e.property === 'type')).toBe(true);
  });
});
