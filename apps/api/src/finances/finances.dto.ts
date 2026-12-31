import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  INCOME_CATEGORIES,
  MONEY_METHODS,
  type IncomeCategory,
  type MoneyMethod,
} from '@repo/shared';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { RequiredText, Trim } from '../common/validation.js';

export class CreateIncomeDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty({ enum: INCOME_CATEGORIES })
  @IsIn(INCOME_CATEGORIES)
  category!: IncomeCategory;
  @ApiProperty({ enum: MONEY_METHODS })
  @IsIn(MONEY_METHODS)
  method!: MoneyMethod;
  @ApiProperty({ example: '8000.00' }) @IsString() amount!: string;
  @ApiProperty() @RequiredText(500) reason!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(160)
  payer?: string;
}

export class FinancePeriodQueryDto {
  @ApiProperty({ description: 'Start of the period, included' })
  @IsISO8601({ strict: true })
  from!: string;
  @ApiProperty({ description: 'End of the period, not included' })
  @IsISO8601({ strict: true })
  to!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') branchId?: string;
}

export class FinanceMovementsQueryDto extends OffsetPaginationQueryDto {
  @ApiProperty() @IsISO8601({ strict: true }) from!: string;
  @ApiProperty() @IsISO8601({ strict: true }) to!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') branchId?: string;
  @ApiPropertyOptional({ enum: ['IN', 'OUT'] })
  @IsOptional()
  @IsIn(['IN', 'OUT'])
  direction?: 'IN' | 'OUT';
  @ApiPropertyOptional({ enum: MONEY_METHODS })
  @IsOptional()
  @IsIn(MONEY_METHODS)
  method?: MoneyMethod;
}
