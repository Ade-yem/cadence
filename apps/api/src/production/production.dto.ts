import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  BATCH_STAGES,
  WASTE_REASONS,
  type BatchStage,
  type WasteReason,
} from '@repo/shared';
import { Type } from 'class-transformer';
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

export class MaterialLineDto {
  @ApiProperty() @IsUUID('4') itemId!: string;
  @ApiProperty() @IsString() quantity!: string;
}

export class UsedMaterialDto extends MaterialLineDto {
  @ApiPropertyOptional({
    description: 'What was counted in the store afterwards. Moves no stock',
  })
  @IsOptional()
  @IsString()
  countedLeft?: string;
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

  @ApiProperty({ type: [UsedMaterialDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => UsedMaterialDto)
  materials!: UsedMaterialDto[];

  @ApiPropertyOptional({
    description: 'Required when a count is not what should have been left',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  differenceReason?: string;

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

export class SendBatchDto {
  @ApiPropertyOptional({
    description: 'Required when the branch has several dispatch departments',
  })
  @IsOptional()
  @IsUUID('4')
  destinationDepartmentId?: string;
}

export class ListBatchesQueryDto extends OmitType(OffsetPaginationQueryDto, [
  'status',
]) {
  @ApiPropertyOptional({ enum: [...BATCH_STAGES] })
  @IsOptional()
  @IsIn(BATCH_STAGES)
  stage?: BatchStage;

  @ApiPropertyOptional({ description: 'Batches recorded at or after this' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
}

export class BatchSummaryQueryDto {
  @ApiPropertyOptional({ description: 'Batches recorded at or after this' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsUUID('4') departmentId?: string;
}
