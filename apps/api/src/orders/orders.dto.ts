import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  ORDER_STATUSES,
  TENDER_TYPES,
  type OrderStatus,
  type TenderType,
} from '@repo/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { Trim } from '../common/validation.js';

export class OrderLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty() @IsString() quantity!: string;
}

export class TenderDto {
  @ApiProperty({ enum: TENDER_TYPES })
  @IsIn(TENDER_TYPES)
  tenderType!: TenderType;
  @ApiProperty() @IsString() amount!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  bankReference?: string;
}

export class CreateOrderDto {
  @ApiProperty({ description: 'A RECEPTION department' })
  @IsUUID('4')
  departmentId!: string;

  @ApiProperty({ type: [OrderLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiProperty({ type: [TenderDto], required: false })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => TenderDto)
  tenders?: TenderDto[];
}

export class AddPaymentsDto {
  @ApiProperty({ type: [TenderDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => TenderDto)
  tenders!: TenderDto[];
}

export class ListOrdersQueryDto extends OmitType(OffsetPaginationQueryDto, [
  'status',
]) {
  @IsOptional() @IsUUID('4') customerId?: string;

  @ApiPropertyOptional({ description: 'Orders taken at or after this moment' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    enum: [...ORDER_STATUSES],
    isArray: true,
    description:
      'Filter by one or more statuses. Use comma-separated values or repeat the parameter.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') return value.split(',');
    return value;
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(ORDER_STATUSES, { each: true })
  status?: OrderStatus[];
}

export class PushDto {
  @ApiProperty({
    required: false,
    description: 'Required when the branch has several dispatch departments',
  })
  @IsOptional()
  @IsUUID('4')
  dispatchDepartmentId?: string;
}

export class FulfilmentSummaryQueryDto {
  @ApiPropertyOptional({ description: 'Work done at or after this' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsUUID('4') departmentId?: string;
}

export class FulfilDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  deviceId?: string;
}
