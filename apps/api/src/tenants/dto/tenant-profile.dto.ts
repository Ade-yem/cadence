import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import type { AlertChannel } from '@repo/shared';

@ValidatorConstraint({ name: 'httpsLogoUrl', async: false })
class HttpsLogoUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value !== 'string' || value.length > 2048) return false;
    try {
      const parsed = new URL(value);
      return (
        parsed.protocol === 'https:' && !parsed.username && !parsed.password
      );
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'logoUrl must be an https URL without credentials and at most 2048 characters.';
  }
}

@ValidatorConstraint({ name: 'percentRange', async: false })
class PercentRangeConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return false;
    return Number(value) <= 100;
  }

  defaultMessage(): string {
    return 'stockVariancePercent must be a valid percentage between 0 and 100.';
  }
}

export class UpdateTenantProfileDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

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

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  businessType?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  registrationNumber?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2048)
  @Validate(HttpsLogoUrlConstraint)
  logoUrl?: string | null;
}

export class UpdateThresholdsDto {
  @IsOptional()
  @IsString()
  @Validate(PercentRangeConstraint)
  stockVariancePercent?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  stockVarianceAbsoluteQty?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  cashVarianceAmount?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  transferDisputeQty?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  expenseApprovalAmount?: string;

  @IsOptional()
  @IsBoolean()
  lowStockAlertsEnabled?: boolean;
}

export class UpdateCreditSettingsDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  defaultCustomerCreditCeiling?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,15}(\.\d{1,4})?$/)
  maxCustomerCreditCeiling?: string;

  @IsOptional()
  @IsBoolean()
  blockSalesOverCeiling?: boolean;
}

export class UpdateNotificationsDto {
  @IsOptional()
  @IsArray()
  @IsIn(['IN_APP', 'WEB_PUSH', 'SMS', 'WHATSAPP'], { each: true })
  alertChannels?: AlertChannel[];
}

export class UpdateShiftTimeRangeDto {
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  from!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  to!: string;
}

export class UpdateShiftTimesDto {
  @ValidateNested()
  @Type(() => UpdateShiftTimeRangeDto)
  morning!: UpdateShiftTimeRangeDto;

  @ValidateNested()
  @Type(() => UpdateShiftTimeRangeDto)
  evening!: UpdateShiftTimeRangeDto;
}

export class UpdateTenantSettingsDto {
  @IsInt()
  @Min(0)
  expectedVersion!: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateThresholdsDto)
  thresholds?: UpdateThresholdsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateCreditSettingsDto)
  credit?: UpdateCreditSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateNotificationsDto)
  notifications?: UpdateNotificationsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateShiftTimesDto)
  shiftTimes?: UpdateShiftTimesDto;
}
