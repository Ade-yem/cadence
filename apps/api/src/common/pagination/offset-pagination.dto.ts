import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { randomUUID } from 'node:crypto';

/**
 * Base query DTO for offset-paginated list endpoints.
 */
export class OffsetPaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 25;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  sort?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';
}

export interface NormalizedOffsetPagination {
  page: number;
  pageSize: number;
  offset: number;
  search?: string;
  status?: string;
  sort: string;
  order: 'asc' | 'desc';
}

/**
 * Validates and normalizes offset pagination parameters against an endpoint's
 * allowed sort keys.
 *
 * @param query - Parsed query DTO.
 * @param allowedSorts - Non-empty list of allowed sort field names (first is default).
 * @returns Normalized pagination parameters.
 * @throws {BadRequestException} With `VALIDATION_FAILED` if `sort` is not allowlisted.
 */
export function normalizeOffsetPagination<const T extends readonly string[]>(
  query: OffsetPaginationQueryDto,
  allowedSorts: T,
): NormalizedOffsetPagination & { sort: T[number] } {
  const sort = query.sort ?? allowedSorts[0]!;
  if (!allowedSorts.includes(sort)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_FAILED,
      message: `Invalid sort field "${sort}". Allowed: ${allowedSorts.join(', ')}.`,
      requestId: randomUUID(),
    });
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 25;
  const trimmedSearch = query.search?.trim();

  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search: trimmedSearch ? trimmedSearch : undefined,
    status: query.status?.trim() || undefined,
    sort: sort as T[number],
    order: query.order ?? 'desc',
  };
}
