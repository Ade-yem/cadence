import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCatalogItemDto {
  @ApiProperty({
    description:
      'Inventory item classification (RAW_MATERIAL, FINISHED_GOOD, PACKAGING)',
    example: 'RAW_MATERIAL',
  })
  @IsString()
  @IsNotEmpty()
  itemType!: string;

  @ApiProperty({
    description: 'Unique Stock Keeping Unit (SKU) identifier',
    example: 'FLOUR-WHEAT-50KG',
  })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiProperty({
    description: 'Item descriptive title',
    example: 'Premium Golden Wheat Flour 50kg',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    description: 'Category grouping (e.g. Dry Ingredients, Dairy, Loaves)',
    example: 'Dry Ingredients',
    required: false,
  })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiProperty({
    description: 'Unit of Measure code (EACH, GRAM, KILOGRAM, BAG, LITRE)',
    example: 'BAG',
  })
  @IsString()
  @IsNotEmpty()
  uom!: string;

  @ApiProperty({
    description: 'Default unit selling price (if applicable)',
    example: '45.0000',
    required: false,
  })
  @IsString()
  @IsOptional()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  sellingPrice?: string;

  @ApiProperty({
    description: 'Warn when stock falls to this',
    example: '100',
    required: false,
  })
  @IsString()
  @IsOptional()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  reorderLevel?: string;

  @ApiProperty({
    description: 'ISO currency code for price',
    example: 'NGN',
    required: false,
  })
  @IsString()
  @IsOptional()
  currency?: string;
}

import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../common/pagination/index.js';

export class ListCatalogItemsQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  itemType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}

export class UpdateCatalogItemDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  sku?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  category?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  sellingPrice?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  reorderLevel?: string | null;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;
}
