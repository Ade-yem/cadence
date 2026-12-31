import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../common/validation.js';

export class RepaymentBodyDto {
  @ApiProperty({ description: 'The RECEPTION department receiving the money' })
  @IsUUID('4')
  departmentId!: string;
  @ApiProperty() @IsString() amount!: string;
  @ApiProperty({ enum: ['CASH', 'TRANSFER'] })
  @IsIn(['CASH', 'TRANSFER'])
  tenderType!: 'CASH' | 'TRANSFER';
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  bankReference?: string;
}

export class LedgerQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsString() @MaxLength(200) cursor?: string;
}
