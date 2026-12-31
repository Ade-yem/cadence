import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SHIFT_SLOTS, type ShiftSlot } from '@repo/shared';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsUUID,
  registerDecorator,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';
import { IsCalendarDate } from '../common/validation.js';

/** Every entry a real `YYYY-MM-DD` day. */
function AreCalendarDates() {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'areCalendarDates',
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) =>
          Array.isArray(value) &&
          value.every((day) => {
            const parsed = new Date(`${String(day)}T00:00:00Z`);
            return (
              !Number.isNaN(parsed.getTime()) &&
              parsed.toISOString().slice(0, 10) === day
            );
          }),
        defaultMessage: () => `${propertyName} must be YYYY-MM-DD days.`,
      },
    });
}

export class AssignShiftDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
  @ApiProperty() @IsUUID('4') membershipId!: string;
  @ApiProperty({ type: [String], example: ['2026-12-30'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @AreCalendarDates()
  dates!: string[];
  @ApiProperty({ enum: SHIFT_SLOTS }) @IsIn(SHIFT_SLOTS) slot!: ShiftSlot;
}

export class CopyRosterDto {
  @ApiProperty() @IsCalendarDate() from!: string;
  @ApiProperty() @IsCalendarDate() to!: string;
}

export class RosterQueryDto {
  @ApiProperty() @IsCalendarDate() from!: string;
  @ApiProperty() @IsCalendarDate() to!: string;
}

export class AssignableQueryDto {
  @ApiProperty() @IsUUID('4') departmentId!: string;
}

export class HandoversQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') departmentId?: string;
  @ApiPropertyOptional({ description: 'Closed at or after' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
  @ApiPropertyOptional({ description: 'Closed before' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
