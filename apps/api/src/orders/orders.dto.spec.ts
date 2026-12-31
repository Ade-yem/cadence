import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListOrdersQueryDto } from './orders.dto.js';

describe('ListOrdersQueryDto status filter', () => {
  it.each(['PUSHED,FULFILLED', ['PUSHED', 'FULFILLED']])(
    'accepts %j',
    (status) => {
      const query = plainToInstance(ListOrdersQueryDto, { status });
      expect(
        validateSync(query, { whitelist: true, forbidNonWhitelisted: true }),
      ).toEqual([]);
      expect(query).toHaveProperty('status', ['PUSHED', 'FULFILLED']);
    },
  );

  it.each([[''], ['FULFILLED,'], ['NOPE'], [[]]])('rejects %j', (status) => {
    const query = plainToInstance(ListOrdersQueryDto, { status });
    expect(
      validateSync(query, { whitelist: true, forbidNonWhitelisted: true }),
    ).toHaveLength(1);
  });

  it('accepts omission', () => {
    expect(validateSync(plainToInstance(ListOrdersQueryDto, {}))).toEqual([]);
  });
});
