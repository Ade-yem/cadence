import { ApiProperty } from '@nestjs/swagger';
import {
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderStatus,
} from '@repo/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { IsCalendarDate, RequiredText, Trim } from '../common/validation.js';

export class CreatePurchaseOrderLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty({ example: '50' }) @IsString() quantity!: string;
  @ApiProperty({ example: '850.5000' }) @IsString() expectedUnitCost!: string;
}

export class CreatePurchaseOrderDto {
  @ApiProperty() @IsUUID('4') supplierId!: string;
  @ApiProperty({ description: 'A STORE department' })
  @IsUUID('4')
  departmentId!: string;
  @ApiProperty({ required: false, example: '2026-12-20' })
  @IsOptional()
  @IsCalendarDate()
  expectedOn?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [CreatePurchaseOrderLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderLineDto)
  lines!: CreatePurchaseOrderLineDto[];
}

export class CancelPurchaseOrderDto {
  @ApiProperty() @RequiredText(500) reason!: string;
  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;
}

export class ListPurchaseOrdersQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsIn(PURCHASE_ORDER_STATUSES)
  declare status?: PurchaseOrderStatus;
  @IsOptional() @IsUUID('4') supplierId?: string;
  @IsOptional() @IsUUID('4') departmentId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(80) declare search?: string;
}

export class PurchasingSummaryQueryDto {
  @ApiProperty({ description: 'Orders and deliveries recorded since then' })
  @IsISO8601({ strict: true })
  from!: string;
}
