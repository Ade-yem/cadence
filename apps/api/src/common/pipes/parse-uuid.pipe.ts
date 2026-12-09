import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';
import { randomUUID } from 'node:crypto';

/**
 * UUID v4 parameter pipe that formats invalid-UUID rejections as `400 VALIDATION_FAILED`.
 */
export function createUuidPipe(): ParseUUIDPipe {
  return new ParseUUIDPipe({
    version: '4',
    exceptionFactory: () =>
      new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Invalid UUID identifier.',
        requestId: randomUUID(),
      }),
  });
}
