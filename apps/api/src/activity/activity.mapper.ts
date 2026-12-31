import type { ActivityItemDto, ActivityType } from '@repo/shared';

export interface ActivityCursor {
  occurredAt: string;
  source: string;
  id: string;
}

export const ACTIVITY_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'id',
  'type',
  'occurredAt',
  'title',
  'actorName',
  'departmentName',
  'detail',
  'amount',
  'currency',
  'status',
  'target',
]);

export function encodeActivityCursor(cursor: ActivityCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeActivityCursor(raw: string): ActivityCursor | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    ) as Partial<ActivityCursor>;
    if (
      typeof parsed.occurredAt === 'string' &&
      typeof parsed.source === 'string' &&
      typeof parsed.id === 'string'
    ) {
      return {
        occurredAt: parsed.occurredAt,
        source: parsed.source,
        id: parsed.id,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function toActivityItemDto(row: {
  id: string;
  type: ActivityType;
  occurredAt: Date;
  title: string;
  actorName: string;
  departmentName: string;
  detail?: string | null;
  amount: string | null;
  currency: string | null;
  status: string;
  targetKind: string;
  targetId: string;
}): ActivityItemDto {
  return {
    id: row.id,
    type: row.type,
    occurredAt: row.occurredAt.toISOString(),
    title: row.title,
    actorName: row.actorName,
    departmentName: row.departmentName,
    ...(row.detail ? { detail: row.detail } : {}),
    ...(row.amount !== null ? { amount: row.amount } : {}),
    ...(row.currency !== null ? { currency: row.currency } : {}),
    status: row.status,
    target: { kind: row.targetKind, id: row.targetId },
  };
}
