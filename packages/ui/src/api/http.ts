/** Cookie-based API transport. No tokens are read, persisted or copied into headers. */
export const API_ORIGIN = 'https://cadence-api-4gni.onrender.com';
export interface ApiScope {
  tenantId: string;
  branchId?: string;
  departmentId?: string;
}
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly outcomeUnknown: boolean;
  constructor(status: number, code: string, message: string, outcomeUnknown = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.outcomeUnknown = outcomeUnknown;
  }
}
const messages: Record<string, string> = {
  AUTH_REQUIRED: 'Your session has expired. Please sign in again.',
  INVALID_EMAIL_OR_PASSWORD: 'The email or password is incorrect.',
  INVALID_USERNAME_OR_PASSWORD: 'The username or password is incorrect.',
  USER_ALREADY_EXISTS: 'An account with this email already exists. Please sign in.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'An account with this email already exists. Please sign in.',
  INVALID_PASSWORD: 'The password is incorrect.',
  EMAIL_NOT_VERIFIED:
    'Please verify your email address before signing in. Check your inbox for the confirmation link.',
  EMAIL_NOT_VERIFIED_RESENT:
    'Your email address is not verified. A new verification email has been sent to your email.',
  BUSINESS_NAME_TAKEN: 'A business with this name already exists. Please choose another.',
  INVALID_TOKEN: 'This verification or reset link is invalid or has expired.',
  SCOPE_FORBIDDEN: 'You do not have access to this workspace.',
  ACTIVE_TENANT_REQUIRED: 'An active business membership is required.',
  ROLE_ASSIGNMENT_FORBIDDEN: 'Your assigned access does not allow this action.',
  RESOURCE_NOT_FOUND: 'This record is unavailable in your workspace.',
  CONFLICT: 'This record already exists or has changed. Refresh before continuing.',
  VALIDATION_FAILED: 'Some details were not accepted. Review the form and try again.',
  PLAN_LIMIT_REACHED: 'Your plan limit has been reached.',
  STALE_SETTINGS:
    'These settings were changed by someone else. Review the latest values and apply your change again.',
  STALE_RECORD: 'This record was changed by someone else. Refresh and try again.',
  INVITATION_UNAVAILABLE:
    'This invitation is no longer available. Ask your administrator for a new one.',
  ALREADY_MEMBER: 'This person is already a member of this business.',
  RATE_LIMITED: 'Too many attempts. Wait a little and try again.',
  STOCK_INSUFFICIENT: 'There is not enough stock to complete this.',
  LOCATION_INVALID: 'That department cannot be used for this. Choose another department.',
  TENDER_EXCEEDS_TOTAL: 'The payments add up to more than the order total.',
  CREDIT_CEILING_EXCEEDED: 'This would take the customer over their credit limit.',
  REPAYMENT_EXCEEDS_BALANCE: 'This is more than the customer owes.',
  DISCREPANCY_REASON_REQUIRED:
    'Your count differs from what was sent. It has been recorded; add a reason to finish.',
  PO_LINE_MISMATCH: 'All delivered materials must match a line on the purchase order.',
  PO_OVER_RECEIPT: 'Delivered quantity exceeds the remaining quantity on the purchase order.',
  PO_CLOSED: 'This purchase order is already closed.',
  PO_HAS_RECEIPTS: 'A purchase order with posted deliveries cannot be cancelled.',
  INVALID_STATUS_TRANSITION:
    'Someone has already dealt with this, perhaps on another device. Refresh to see where it stands.',
  STALE_VERSION: 'This record changed. Reloaded the latest version.',
  DRAWER_INSUFFICIENT: 'There is not enough cash on this shift to cover it.',
  SHIFT_ASSIGNMENT_CLASH: 'This person is already on another shift at that time.',
  SHIFT_ALREADY_OPEN: 'A shift is already open for this department.',
  SHIFT_VARIANCE_REASON_REQUIRED: 'Explain any non-zero cash or stock variance before submitting.',
  SELF_APPROVAL_FORBIDDEN: 'You recorded this, so someone else has to approve or reject it.',
  INVALID_ORIGIN:
    'This application address is not authorized for sign-in. Contact your administrator.',
};
export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  scope?: ApiScope;
  signal?: AbortSignal;
  /** Sent as `Idempotency-Key`; reuse it when retrying the same mutation. */
  idempotencyKey?: string;
}
export interface ApiClient {
  request(path: string, options?: RequestOptions): Promise<unknown>;
}
export function createApiClient({
  fetcher = globalThis.fetch,
  baseUrl = '',
  timeoutMs = 30000,
}: { fetcher?: typeof fetch; baseUrl?: string; timeoutMs?: number } = {}): ApiClient {
  if (baseUrl) {
    const url = new URL(baseUrl);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
      throw new Error('The API must use HTTPS.');
    if (url.username || url.password || url.search || url.hash)
      throw new Error('Invalid API address.');
  }
  return {
    async request(path, { method = 'GET', body, scope, signal, idempotencyKey } = {}) {
      if (!/^\/api\/(?:auth|v1)(?:\/|$)/.test(path) || path.includes('..') || path.includes('#'))
        throw new Error('Invalid API request path.');
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (idempotencyKey !== undefined) {
        if (!/^[A-Za-z0-9_.:-]{1,255}$/.test(idempotencyKey))
          throw new Error('Invalid idempotency key.');
        headers['Idempotency-Key'] = idempotencyKey;
      }
      if (scope) {
        headers['x-tenant-id'] = scope.tenantId;
        if (scope.branchId) headers['x-branch-id'] = scope.branchId;
        if (scope.departmentId) headers['x-department-id'] = scope.departmentId;
      }
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) controller.abort();
      const timer = setTimeout(abort, timeoutMs);
      try {
        const response = await fetcher(`${baseUrl.replace(/\/$/, '')}${path}`, {
          method,
          headers,
          credentials: 'include',
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        const raw = await response.text();
        let value: unknown = null;
        try {
          value = raw ? JSON.parse(raw) : null;
        } catch {
          throw new ApiError(
            response.status,
            'INVALID_RESPONSE',
            'The service returned an unreadable response. Please retry.',
            method !== 'GET'
          );
        }
        if (!response.ok) {
          const record =
            value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
          const code = typeof record.code === 'string' ? record.code : 'REQUEST_FAILED';
          const fallback =
            response.status === 401
              ? 'Please sign in to continue.'
              : response.status === 403
                ? 'Your account does not have access to this action.'
                : response.status === 409
                  ? messages.CONFLICT
                  : response.status >= 500
                    ? 'The service is temporarily unavailable. Please try again later.'
                    : 'The request was not accepted. Review your details and try again.';
          throw new ApiError(
            response.status,
            code,
            messages[code] ?? fallback,
            method !== 'GET' && response.status >= 500
          );
        }
        return value;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (signal?.aborted) throw new DOMException('The request was cancelled.', 'AbortError');
        throw new ApiError(
          0,
          'CONNECTION_FAILED',
          method === 'GET'
            ? 'Unable to reach the service. Check your connection and retry.'
            : 'The result could not be confirmed. Check the current records before submitting again.',
          method !== 'GET'
        );
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}
