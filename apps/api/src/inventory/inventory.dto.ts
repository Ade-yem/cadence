import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { IsCalendarDate, RequiredText, Trim } from '../common/validation.js';

export class BalanceQueryDto extends OffsetPaginationQueryDto {
  @IsOptional() @IsUUID('4') departmentId?: string;
  @IsOptional() @IsIn(['RAW_MATERIAL', 'FINISHED_GOOD']) itemType?:
    'RAW_MATERIAL' | 'FINISHED_GOOD';
  @ApiPropertyOptional({
    description: 'Only items at or below their warning level',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  low?: boolean;
}

export class MovementQueryDto {
  @IsOptional() @IsUUID('4') departmentId?: string;
  @IsOptional() @IsUUID('4') itemId?: string;
  @IsOptional() @IsCalendarDate() from?: string;
  @IsOptional() @IsCalendarDate() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}

export class StockHistoryQueryDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty() @IsUUID('4') itemId!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}

export class CountLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty() @IsString() countedQuantity!: string;
}

export class CreateCountDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty({ type: [CountLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CountLineDto)
  lines!: CountLineDto[];
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateAdjustmentDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty({ description: 'Signed quantity' })
  @IsString()
  quantity!: string;
  @ApiProperty() @RequiredText(500) reason!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsUUID('4') countId?: string;
}
