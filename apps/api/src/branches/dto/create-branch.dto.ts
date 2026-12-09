import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Validate,
  ValidateIf,
} from 'class-validator';
import { IanaTimezoneConstraint } from './update-branch.dto.js';

export class CreateBranchDto {
  @ApiProperty({
    description: 'Human-readable title of the branch',
    example: 'Airport Kiosk',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiProperty({
    description:
      'Unique code identifying the branch within the tenant',
    example: 'AIR1',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9_-]{2,50}$/)
  code!: string;

  @ApiProperty({
    description:
      'Operational IANA timezone identifier for shift and audit timestamps',
    example: 'Africa/Lagos',
    required: false,
    default: 'UTC',
  })
  @IsString()
  @IsOptional()
  @Validate(IanaTimezoneConstraint)
  timezone?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,20}$/)
  contactPhone?: string | null;
}
