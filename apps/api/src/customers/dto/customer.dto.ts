import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCustomerDto {
  @ApiProperty({
    description: 'Customer trading or individual display name',
    example: 'Sunrise Cafe & Bistro',
  })
  @IsString()
  @IsNotEmpty()
  displayName!: string;

  @ApiProperty({
    description: 'External accounting or POS reference identifier',
    example: 'CUST-REF-001',
    required: false,
  })
  @IsString()
  @IsOptional()
  externalReference?: string;

  @ApiProperty({
    description: 'Primary contact phone number',
    example: '+2348012345678',
    required: false,
  })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({
    description: 'Billing and order confirmation email address',
    example: 'procurement@sunrisecafe.com',
    required: false,
  })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({
    description:
      'Maximum credit ceiling balance allowed before orders require upfront payment',
    example: '5000.0000',
    required: false,
    default: '0.0000',
  })
  @IsString()
  @IsOptional()
  creditCeiling?: string;

  @ApiProperty({
    description: 'ISO currency code for credit and receivable ledger balances',
    example: 'USD',
    required: false,
    default: 'USD',
  })
  @IsString()
  @IsOptional()
  currency?: string;
}

import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsISO8601,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateCustomerDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  displayName?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,20}$/)
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  creditCeiling?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;
}
