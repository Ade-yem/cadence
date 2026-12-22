/** Public, client-safe audit event shape returned by `GET /api/v1/audit-events`. */
export interface AuditEventDto {
  id: string;
  action: string;
  subjectType: string;
  actorName: string | null;
  summary: Record<string, unknown>;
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
  'tenant:profile:update': ['changedFields'],
  'tenant:settings:update': ['changes'],
  'branch:update': ['changedFields'],
  'branch:status:update': ['from', 'to'],
  'staff:invitation:create': ['roleKey', 'branchCount', 'departmentCount'],
  'staff:invitation:resend': ['roleKey', 'branchCount', 'departmentCount'],
  'staff:invitation:revoke': ['roleKey', 'branchCount', 'departmentCount'],
  'staff:invitation:accept': ['roleKey', 'branchCount', 'departmentCount'],
  'role:create': ['name', 'code'],
  'role:update': ['roleCode'],
  'role:deactivate': ['roleCode'],
  'role:permissions:update': ['roleKey', 'permissionCount'],
  'role:clone': ['newRoleName'],
  'catalog:create': ['name', 'sku'],
  'item:update': ['changedFields', 'price'],
  'item:status:update': ['from', 'to'],
  'customers:create': ['displayName'],
  'customer:update': ['changedFields'],
  'customer:status:update': ['from', 'to'],
  'customer:credit_ceiling:update': ['from', 'to'],
  'suppliers:create': ['name'],
  'supplier:update': ['changedFields'],
  'supplier:status:update': ['from', 'to'],
  // Operating workflows. Summaries for transfer and fulfilment carry no money.
  'procurement_receipt:create': ['number', 'lineCount'],
  'procurement_receipt:reverse': ['number', 'reversedNumber'],
  'expense:create': ['number', 'category', 'status'],
  'expense:approve': ['number'],
  'expense:reject': ['number'],
  'expense:reverse': ['number', 'reversedNumber'],
  'production_batch:create': ['number', 'transferNumber'],
  'production_batch:reverse': ['number'],
  'transfer:accept': ['number', 'status'],
  'order:create': ['number', 'lineCount'],
  'order:payment': ['number', 'status'],
  'order:push': ['number'],
  'order:fulfill': ['number'],
  'order:cancel': ['number'],
  'customer:repayment': ['displayName'],
  'inventory:count': ['number', 'lineCount'],
  'inventory:adjust': ['number'],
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

function isAllowedSummaryValue(value: unknown): boolean {
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every((item) => isAllowedSummaryValue(item));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).every((v) => isAllowedSummaryValue(v));
  }
  return false;
}

function pickAllowedSummary(
  action: string,
  summary: unknown,
): Record<string, unknown> {
  const allowed = AUDIT_SUMMARY_ALLOWLIST[action];
  if (!allowed || typeof summary !== 'object' || summary === null) return {};
  const source = summary as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = source[key];
    if (isAllowedSummaryValue(value)) {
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
