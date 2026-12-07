/** Public, client-safe audit event shape returned by `GET /api/v1/audit-events`. */
export interface AuditEventDto {
  id: string;
  action: string;
  subjectType: string;
  actorName: string | null;
  summary: Record<string, string | number>;
  createdAt: string;
}

/**
 * Summary keys each audit action may expose to clients. Anything not listed is dropped,
 * so internal identifiers, monetary amounts, and provider references never leave the API.
 * Add an entry here whenever a new audit action needs human-readable context.
 */
export const AUDIT_SUMMARY_ALLOWLIST: Readonly<
  Record<string, readonly string[]>
> = {
  'tenant:onboard': ['tenantName'],
  'role:create': ['name', 'code'],
  'role:update': ['roleCode'],
  'role:deactivate': ['roleCode'],
  'role:permissions:update': ['roleKey', 'permissionCount'],
  'role:clone': ['newRoleName'],
  'catalog:create': ['name', 'sku'],
  'customers:create': ['displayName'],
  'suppliers:create': ['name'],
  TENANT_SUBSCRIPTION_ACTIVATED: [],
  TENANT_SUBSCRIPTION_CANCELLED_PENDING: [],
};

/** Minimal audit row fields needed to build the public DTO. */
export interface AuditEventRow {
  id: string;
  action: string;
  subjectType: string;
  summary: unknown;
  createdAt: Date | string;
}

function pickAllowedSummary(
  action: string,
  summary: unknown,
): Record<string, string | number> {
  const allowed = AUDIT_SUMMARY_ALLOWLIST[action];
  if (!allowed || typeof summary !== 'object' || summary === null) return {};
  const source = summary as Record<string, unknown>;
  const result: Record<string, string | number> = {};
  for (const key of allowed) {
    const value = source[key];
    if (
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Maps a persisted audit row into the public DTO with an allowlisted summary.
 *
 * @param row - Audit event row from `audit_events`.
 * @param actorName - Same-tenant membership display name, or `null`.
 * @returns Client-safe audit event DTO.
 */
export function toAuditEventDto(
  row: AuditEventRow,
  actorName: string | null,
): AuditEventDto {
  const trimmedName = actorName?.trim();
  return {
    id: row.id,
    action: row.action,
    subjectType: row.subjectType,
    actorName: trimmedName ? trimmedName : null,
    summary: pickAllowedSummary(row.action, row.summary),
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
  };
}
