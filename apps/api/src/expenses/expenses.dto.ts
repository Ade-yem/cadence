import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_KINDS,
  MONEY_METHODS,
  type ExpenseCategory,
  type ExpenseKind,
  type MoneyMethod,
} from '@repo/shared';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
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
  @ApiPropertyOptional({
    enum: EXPENSE_KINDS,
    description: 'HANDOVER is cash given to a person rather than spent',
  })
  @IsOptional()
  @IsIn(EXPENSE_KINDS)
  kind?: ExpenseKind;
  @ApiPropertyOptional({
    description: 'Who received a HANDOVER, when they are an owner or manager',
  })
  @IsOptional()
  @IsUUID('4')
  recipientMembershipId?: string;
  @ApiPropertyOptional({
    enum: MONEY_METHODS,
    description: 'CASH unless stated. Only cash comes out of a drawer',
  })
  @IsOptional()
  @IsIn(MONEY_METHODS)
  method?: MoneyMethod;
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

export class RecipientsQueryDto {
  @IsUUID('4') departmentId!: string;
}

export class ListExpensesQueryDto extends OffsetPaginationQueryDto {
  @IsOptional() @IsUUID('4') departmentId?: string;
  @IsOptional() @IsUUID('4') shiftId?: string;
  @ApiPropertyOptional({
    description: 'Only cash handed to the caller that they have not confirmed',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  awaitingMyReceipt?: boolean;
}

export class DenyReceiptDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(400)
  note?: string;
}
