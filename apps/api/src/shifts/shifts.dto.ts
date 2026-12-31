import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../common/validation.js';

export class ShiftCountInputDto {
  @ApiProperty({ enum: ['CASH', 'ITEM'] })
  @IsIn(['CASH', 'ITEM'])
  kind!: 'CASH' | 'ITEM';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @ApiProperty({ example: '5000.0000' })
  @IsString()
  counted!: string;

  @ApiProperty({ required: false, example: 'NGN' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;
}

export class OpenShiftDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;

  @ApiProperty({ type: [ShiftCountInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ShiftCountInputDto)
  counts!: ShiftCountInputDto[];
}

export class SaveCountDto {
  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;

  @ApiProperty({ type: [ShiftCountInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ShiftCountInputDto)
  counts!: ShiftCountInputDto[];
}

export class DraftHandoverDto {
  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;

  @ApiProperty({
    type: [ShiftCountInputDto],
    required: false,
    description: 'Every count, unless Dispatch has already saved its own',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ShiftCountInputDto)
  counts?: ShiftCountInputDto[];

  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  explanation?: string;
}

export class CoSignDto {
  @ApiProperty({ enum: ['CO_SIGNED', 'DISPUTED'] })
  @IsIn(['CO_SIGNED', 'DISPUTED'])
  decision!: 'CO_SIGNED' | 'DISPUTED';

  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  comment?: string;

  @ApiProperty({
    required: false,
    description: 'The incoming lead’s own count of the drawer',
  })
  @IsOptional()
  @IsString()
  cashCounted?: string;

  @ApiProperty({
    required: false,
    type: [ShiftCountInputDto],
    description: 'The incoming lead’s own count of every item handed over',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ShiftCountInputDto)
  counts?: ShiftCountInputDto[];

  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;
}

export class CurrentShiftQueryDto {
  @IsOptional() @IsUUID('4') departmentId?: string;
}
