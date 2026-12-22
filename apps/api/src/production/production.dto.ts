import { ApiProperty } from '@nestjs/swagger';
import { WASTE_REASONS, type WasteReason } from '@repo/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../common/validation.js';

export class MaterialLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty() @IsString() quantity!: string;
}

export class OutputLineDto extends MaterialLineDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  expectedQuantity?: string;
}

export class WasteLineDto extends MaterialLineDto {
  @ApiProperty({ enum: WASTE_REASONS })
  @IsIn(WASTE_REASONS)
  reason!: WasteReason;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateBatchDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty() @IsUUID('4') sourceDepartmentId!: string;
  @ApiProperty() @IsUUID('4') destinationDepartmentId!: string;

  @ApiProperty({ type: [MaterialLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => MaterialLineDto)
  materials!: MaterialLineDto[];

  @ApiProperty({ type: [OutputLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OutputLineDto)
  outputs!: OutputLineDto[];

  @ApiProperty({ type: [WasteLineDto], required: false })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => WasteLineDto)
  waste?: WasteLineDto[];

  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
