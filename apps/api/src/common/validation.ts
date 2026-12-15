/**
 * @file Small class-validator helpers shared by the operating-workflow DTOs.
 */
import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  MaxLength,
  registerDecorator,
} from 'class-validator';

export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** A trimmed, non-blank string. */
export const RequiredText = (max: number) =>
  applyDecorators(Trim(), IsString(), IsNotEmpty(), MaxLength(max));

/** `YYYY-MM-DD` naming a real calendar day. */
export function IsCalendarDate() {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCalendarDate',
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) => {
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
            return false;
          const parsed = new Date(`${value}T00:00:00Z`);
          return (
            !Number.isNaN(parsed.getTime()) &&
            parsed.toISOString().startsWith(value)
          );
        },
        defaultMessage: () =>
          `${propertyName} must be a date in YYYY-MM-DD form.`,
      },
    });
}
