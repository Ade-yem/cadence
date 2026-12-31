import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { Trim } from '../common/validation.js';

export class AcceptedQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ description: 'Transfers accepted at or after this' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
}

export class CountedLineDto {
  @ApiProperty() @IsUUID('4') lineId!: string;
  @ApiProperty() @IsString() acceptedQuantity!: string;
}

export class AcceptTransferDto {
  @ApiProperty({ type: [CountedLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CountedLineDto)
  lines!: CountedLineDto[];

  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
