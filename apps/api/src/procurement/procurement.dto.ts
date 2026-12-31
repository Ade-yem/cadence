import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { IsCalendarDate, RequiredText, Trim } from '../common/validation.js';

export class ReceiptLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty({ example: '50' }) @IsString() quantity!: string;
  @ApiProperty({ example: '850.5000' }) @IsString() unitCost!: string;
}

export class CreateReceiptDto {
  @ApiProperty() @IsUUID('4') supplierId!: string;
  @ApiProperty({ description: 'A STORE department' })
  @IsUUID('4')
  departmentId!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID('4')
  purchaseOrderId?: string;
  @ApiProperty() @RequiredText(100) supplierReference!: string;
  @ApiProperty({ example: '2026-12-10' }) @IsCalendarDate() receivedOn!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [ReceiptLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines!: ReceiptLineDto[];
}

export class ReasonDto {
  @ApiProperty() @RequiredText(500) reason!: string;
}

export class ListReceiptsQueryDto extends OffsetPaginationQueryDto {
  @IsOptional() @IsUUID('4') supplierId?: string;
  @IsOptional() @IsUUID('4') departmentId?: string;
  @IsOptional() @IsCalendarDate() from?: string;
  @IsOptional() @IsCalendarDate() to?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(80) declare search?: string;
  @ApiPropertyOptional({
    description: 'Leave out the records that reverse a delivery',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  deliveriesOnly?: boolean;
}
