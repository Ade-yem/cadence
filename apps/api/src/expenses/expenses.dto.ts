import { ApiProperty } from '@nestjs/swagger';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@repo/shared';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { RequiredText, Trim } from '../common/validation.js';

export class CreateExpenseDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty({ enum: EXPENSE_CATEGORIES })
  @IsIn(EXPENSE_CATEGORIES)
  category!: ExpenseCategory;
  @ApiProperty({ example: '4500.00' }) @IsString() amount!: string;
  @ApiProperty() @RequiredText(500) reason!: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(160)
  payee?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class DecideExpenseDto {
  @ApiProperty() @IsInt() @Min(1) expectedVersion!: number;
  @ApiProperty({ required: false })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ListExpensesQueryDto extends OffsetPaginationQueryDto {
  @IsOptional() @IsUUID('4') departmentId?: string;
}
