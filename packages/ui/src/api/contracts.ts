import {
  MODULE_KEYS,
  type EntitlementsDto,
  type MeBranchSummaryDto,
  type MeDepartmentSummaryDto,
  type MeSelectorErrorDto,
  type ModuleKey,
  type OffsetPage,
  type BaseRoleKey,
} from '@repo/shared';
import { ApiError } from './http.js';
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
export function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw invalid();
  return value;
}
export function optionalText(value: unknown): string | null {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim()))
    return null;
  return text(value);
}
export function strings(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) throw invalid();
  return [...value];
}
export function rows<T>(value: unknown, parse: (row: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > 10000) throw invalid();
  return value.map(parse);
}
export function invalid(outcomeUnknown = false) {
  return new ApiError(
    502,
    'INVALID_RESPONSE',
    outcomeUnknown
      ? 'The result could not be verified. Check the current records before submitting again.'
      : 'The service response could not be verified. Please retry.',
    outcomeUnknown
  );
}
export interface ApiUser {
  id: string;
  email: string;
  name: string;
}
export function parseUser(value: unknown): ApiUser {
  const v = record(value);
  return { id: text(v.id), email: text(v.email), name: text(v.name) };
}
export interface Membership {
  id: string;
  tenantId: string;
  tenantName?: string | null;
  role: string;
  status: string;
}
export interface Identity {
  user: ApiUser;
  memberships: Membership[];
  activeContext: {
    tenantId: string;
    membershipId: string;
    role: string;
    roleDetails?: {
      code: string;
      name: string;
      baseRoleKey: BaseRoleKey;
      isSystem: boolean;
    };
    permissions: string[];
    /** Business display name; null when the API does not provide it. */
    tenantName: string | null;
    /** Server-validated https logo URL; null when none is configured. */
    tenantLogoUrl: string | null;
    tenantStatus?: string;
    branches?: MeBranchSummaryDto[];
    departments?: MeDepartmentSummaryDto[];
    activeBranchId?: string | null;
    activeDepartmentId?: string | null;
    selectorErrors?: MeSelectorErrorDto[];
    entitlements?: EntitlementsDto;
  } | null;
}
const VALID_MODULE_KEYS = new Set<string>(MODULE_KEYS);

function nonNegInt(value: unknown, min = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) throw invalid();
  return value;
}

export function parseEntitlements(value: unknown): EntitlementsDto {
  const e = record(value);
  const rawModules = strings(e.enabledModules);
  if (!rawModules.every((m) => VALID_MODULE_KEYS.has(m))) throw invalid();
  if (typeof e.isMultiBranchSupported !== 'boolean') throw invalid();
  return {
    planCode: optionalText(e.planCode),
    tier: text(e.tier) as EntitlementsDto['tier'],
    subscriptionStatus: text(e.subscriptionStatus) as EntitlementsDto['subscriptionStatus'],
    enabledModules: rawModules as ModuleKey[],
    maxBranches: nonNegInt(e.maxBranches, 0),
    maxDepartments: nonNegInt(e.maxDepartments, 0),
    maxStaff: nonNegInt(e.maxStaff, 0),
    isMultiBranchSupported: e.isMultiBranchSupported,
  };
}

export function parseOffsetPage<T>(value: unknown, parseRow: (row: unknown) => T): OffsetPage<T> {
  const v = record(value);
  const data = rows(v.data, parseRow);
  const p = record(v.page);
  return {
    data,
    page: {
      page: nonNegInt(p.page, 1),
      pageSize: nonNegInt(p.pageSize, 1),
      totalPages: nonNegInt(p.totalPages, 1),
      totalRecords: nonNegInt(p.totalRecords, 0),
    },
  };
}

export interface KeysetPage<T> {
  data: T[];
  page: { limit: number; nextCursor: string | null };
}

export function parseKeysetPage<T>(value: unknown, parseRow: (row: unknown) => T): KeysetPage<T> {
  const v = record(value);
  const data = rows(v.data, parseRow);
  const p = record(v.page);
  if (p.nextCursor !== null && typeof p.nextCursor !== 'string') throw invalid();
  return { data, page: { limit: nonNegInt(p.limit, 1), nextCursor: p.nextCursor } };
}

export function parseIdentity(value: unknown): Identity {
  const v = record(value);
  const memberships = rows(v.memberships, (raw) => {
    const m = record(raw);
    return {
      id: text(m.id),
      tenantId: text(m.tenantId),
      ...(m.tenantName !== undefined ? { tenantName: optionalText(m.tenantName) } : {}),
      role: text(m.role),
      status: text(m.status),
    };
  });
  const c = v.activeContext === null ? null : record(v.activeContext);
  const activeContext = c
    ? {
        tenantId: text(c.tenantId),
        membershipId: text(c.membershipId),
        role: text(c.role),
        ...(c.roleDetails !== undefined
          ? {
              roleDetails: (() => {
                const rd = record(c.roleDetails);
                if (typeof rd.isSystem !== 'boolean') throw invalid();
                return {
                  code: text(rd.code),
                  name: text(rd.name),
                  baseRoleKey: text(rd.baseRoleKey) as BaseRoleKey,
                  isSystem: rd.isSystem,
                };
              })(),
            }
          : {}),
        permissions: strings(c.permissions),
        tenantName: optionalText(c.tenantName),
        tenantLogoUrl: optionalText(c.tenantLogoUrl),
        ...(c.tenantStatus !== undefined ? { tenantStatus: text(c.tenantStatus) } : {}),
        ...(c.branches !== undefined
          ? {
              branches: rows(c.branches, (raw) => {
                const b = record(raw);
                return {
                  id: text(b.id),
                  name: text(b.name),
                  code: text(b.code),
                  status: text(b.status) as MeBranchSummaryDto['status'],
                  timezone: text(b.timezone),
                };
              }),
            }
          : {}),
        ...(c.departments !== undefined
          ? {
              departments: rows(c.departments, (raw) => {
                const d = record(raw);
                return {
                  id: text(d.id),
                  branchId: text(d.branchId),
                  name: text(d.name),
                  code: text(d.code),
                  type: text(d.type) as MeDepartmentSummaryDto['type'],
                  status: text(d.status) as MeDepartmentSummaryDto['status'],
                };
              }),
            }
          : {}),
        ...(c.activeBranchId !== undefined
          ? { activeBranchId: optionalText(c.activeBranchId) }
          : {}),
        ...(c.activeDepartmentId !== undefined
          ? { activeDepartmentId: optionalText(c.activeDepartmentId) }
          : {}),
        ...(c.selectorErrors !== undefined
          ? {
              selectorErrors: rows(c.selectorErrors, (raw) => {
                const se = record(raw);
                const selector = text(se.selector);
                const code = text(se.code);
                if (
                  (selector !== 'branch' && selector !== 'department') ||
                  code !== 'SCOPE_FORBIDDEN'
                )
                  throw invalid();
                return {
                  selector: selector as 'branch' | 'department',
                  code: 'SCOPE_FORBIDDEN' as const,
                  message: text(se.message),
                };
              }),
            }
          : {}),
        ...(c.entitlements !== undefined
          ? { entitlements: parseEntitlements(c.entitlements) }
          : {}),
      }
    : null;
  if (
    activeContext &&
    !memberships.some(
      (m) =>
        m.id === activeContext.membershipId &&
        m.tenantId === activeContext.tenantId &&
        m.role === activeContext.role &&
        m.status === 'ACTIVE'
    )
  )
    throw invalid();
  return { user: parseUser(v.user), memberships, activeContext };
}
export function parseCookieSession(value: unknown): { user: ApiUser; expiresAt: number } | null {
  if (value === null) return null;
  const v = record(value),
    session = record(v.session),
    user = parseUser(v.user);
  const expiresAt = Date.parse(text(session.expiresAt));
  if (!Number.isFinite(expiresAt) || text(session.userId) !== user.id) throw invalid();
  return { user, expiresAt };
}
export interface Branch {
  id: string;
  tenantId: string;
  name: string;
  status: string;
  timezone: string;
}
export function parseBranch(value: unknown): Branch {
  const v = record(value);
  return {
    id: text(v.id),
    tenantId: text(v.tenantId),
    name: text(v.name),
    status: text(v.status),
    timezone: text(v.timezone),
  };
}
export interface ApiDepartment {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  type: string;
  status: string;
}
export function parseDepartment(value: unknown): ApiDepartment {
  const v = record(value);
  return {
    id: text(v.id),
    tenantId: text(v.tenantId),
    branchId: text(v.branchId),
    name: text(v.name),
    type: text(v.type),
    status: text(v.status),
  };
}
export interface CatalogItem {
  id: string;
  tenantId: string;
  itemType: string;
  name: string;
  sku: string | null;
  uom: string;
  status: string;
  currency: string | null;
  sellingPrice: string | null;
  /** Managers and the owner only: the level to warn at. */
  reorderLevel?: string | null;
  /** Sent back as `expectedUpdatedAt`, so two people cannot overwrite each other. */
  updatedAt?: string | null;
}
export function parseItem(value: unknown): CatalogItem {
  const v = record(value);
  const sellingPrice = optionalText(v.sellingPrice);
  if (sellingPrice !== null && !/^\d+(\.\d{1,4})?$/.test(sellingPrice)) throw invalid();
  return {
    id: text(v.id),
    tenantId: text(v.tenantId),
    itemType: text(v.itemType),
    name: text(v.name),
    sku: optionalText(v.sku),
    uom: text(v.uom),
    status: text(v.status),
    currency: optionalText(v.currency),
    sellingPrice,
    reorderLevel: optionalText(v.reorderLevel),
    updatedAt: optionalText(v.updatedAt),
  };
}
export interface ApiSupplier {
  id: string;
  tenantId: string;
  name: string;
  externalReference: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  status: string;
  updatedAt?: string | null;
  /** `YYYY-MM-DD`, from the list only. */
  lastDeliveryOn?: string | null;
}
export function parseSupplier(value: unknown): ApiSupplier {
  const v = record(value);
  return {
    id: text(v.id),
    tenantId: text(v.tenantId),
    name: text(v.name),
    externalReference: optionalText(v.externalReference),
    contactName: optionalText(v.contactName),
    contactPhone: optionalText(v.contactPhone),
    contactEmail: optionalText(v.contactEmail),
    status: text(v.status),
    updatedAt: optionalText(v.updatedAt),
    lastDeliveryOn: optionalText(v.lastDeliveryOn),
  };
}
export interface ApiCustomer {
  id: string;
  tenantId: string;
  displayName: string;
  externalReference: string | null;
  phone: string | null;
  email: string | null;
  creditCeiling: string | null;
  currency: string | null;
  status: string;
  updatedAt?: string | null;
}
export function parseCustomer(value: unknown): ApiCustomer {
  const v = record(value);
  const creditCeiling = optionalText(v.creditCeiling);
  if (creditCeiling !== null && !/^\d+(\.\d{1,4})?$/.test(creditCeiling)) throw invalid();
  return {
    id: text(v.id),
    tenantId: text(v.tenantId),
    displayName: text(v.displayName),
    externalReference: optionalText(v.externalReference),
    phone: optionalText(v.phone),
    email: optionalText(v.email),
    creditCeiling,
    currency: optionalText(v.currency),
    status: text(v.status),
    updatedAt: optionalText(v.updatedAt),
  };
}
