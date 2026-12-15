import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';
import { randomUUID } from 'node:crypto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface KeysetCursor {
  createdAt: string;
  id: string;
}

/**
 * Encodes a `(createdAt, id)` keyset cursor as an opaque base64url string.
 *
 * @param createdAt - Row creation timestamp.
 * @param id - Row UUID.
 * @returns Opaque base64url cursor string.
 */
export function encodeKeysetCursor(
  createdAt: Date | string,
  id: string,
): string {
  const iso =
    createdAt instanceof Date ? createdAt.toISOString() : String(createdAt);
  return Buffer.from(JSON.stringify({ createdAt: iso, id }), 'utf8').toString(
    'base64url',
  );
}

/**
 * Decodes and validates an opaque base64url keyset cursor.
 *
 * @param raw - Raw cursor query parameter.
 * @returns Validated `{ createdAt, id }` tuple.
 * @throws {BadRequestException} With `VALIDATION_FAILED` if malformed.
 */
export function decodeKeysetCursor(raw: string): KeysetCursor {
  const fail = () =>
    new BadRequestException({
      code: ERROR_CODES.VALIDATION_FAILED,
      message: 'Invalid pagination cursor.',
      requestId: randomUUID(),
    });

  if (!raw || raw.length > 512) {
    throw fail();
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw fail();
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as KeysetCursor).createdAt !== 'string' ||
    typeof (parsed as KeysetCursor).id !== 'string'
  ) {
    throw fail();
  }

  const { createdAt, id } = parsed as KeysetCursor;
  const parsedDate = Date.parse(createdAt);
  if (Number.isNaN(parsedDate) || !UUID_REGEX.test(id)) {
    throw fail();
  }

  return { createdAt: new Date(parsedDate).toISOString(), id };
}
