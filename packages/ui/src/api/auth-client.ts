import { fetchAllPages } from './paging.js';
import type { DepartmentType } from '@repo/shared';
import type {
  AuthClient,
  AccountSession,
  StaffSession,
  AuthenticatedSession,
  Department,
  WorkspaceChoice,
} from '../auth/auth.js';
import { ApiError, type ApiClient } from './http.js';
import {
  parseCookieSession,
  parseIdentity,
  parseBranch,
  parseDepartment,
  text,
  record,
  invalid,
  type Identity,
} from './contracts.js';
const selectionKey = 'cadence:workspace-selection:v1';

/**
 * Resolves a frontend application path to a full origin URL when running in a browser,
 * so auth email links (verification, password reset) redirect back to the frontend app
 * rather than the API server root.
 *
 * @param path - Relative frontend route path starting with `/`.
 * @returns Full URL including `window.location.origin` when available, otherwise `path`.
 */
export function resolveFrontendUrl(path: string): string {
  if (
    typeof window !== 'undefined' &&
    typeof window.location?.origin === 'string' &&
    window.location.origin !== 'null'
  ) {
    return `${window.location.origin}${path}`;
  }
  return path;
}
interface Selection {
  userId: string;
  tenantId: string;
  branchId: string;
  departmentId: string;
}
export function departmentKind(type: string): Department | null {
  const kinds: Record<string, Department> = {
    PRODUCTION: 'production',
    RECEPTION: 'reception',
    DISPATCH: 'disbursement',
    STORE: 'procurement',
  };
  return kinds[type] ?? null;
}
/**
 * Managers work from the Store of their branch: that is where deliveries and materials are held.
 * A "Manager" department only says who they are, so it opens the Store workspace.
 */
export function workspaceDepartment<T extends { branchId: string; type: string; status?: string }>(
  department: T,
  departments: readonly T[]
): T | undefined {
  if (department.type !== 'MANAGER') return department;
  return departments.find(
    (d) =>
      d.type === 'STORE' &&
      d.branchId === department.branchId &&
      (d.status === undefined || d.status === 'ACTIVE')
  );
}
/** Scope selectors are conveniences only: the server checks them on every protected request. */
export function createAuthClient(
  api: ApiClient,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = null
): AuthClient {
  let selection: Selection | null = null;
  let readSavedSelection = true;
  async function identity(scope?: { tenantId: string; branchId?: string; departmentId?: string }) {
    const cookie = parseCookieSession(await api.request('/api/auth/get-session'));
    if (!cookie || cookie.expiresAt <= Date.now()) return null;
    const me = parseIdentity(
      await (scope ? api.request('/api/v1/me', { scope }) : api.request('/api/v1/me'))
    );
    if (me.user.id !== cookie.user.id) throw invalid();
    return { me, expiresAt: cookie.expiresAt };
  }
  function mapSubscriptionStatus(status: string | undefined): AccountSession['subscriptionStatus'] {
    if (status === 'ACTIVE' || status === 'TRIALING') return 'ACTIVE';
    if (status === 'PAST_DUE') return 'PAST_DUE';
    if (status === 'SUSPENDED' || status === 'CANCELED') return 'EXPIRED';
    return 'UNKNOWN';
  }
  function account(me: Identity, expiresAt: number): AccountSession {
    const entitlements = me.activeContext?.entitlements;
    return {
      userId: me.user.id,
      email: me.user.email,
      displayName: me.user.name,
      role: me.activeContext?.role ?? 'UNASSIGNED',
      tenantId: me.activeContext?.tenantId ?? '',
      tenantName: me.activeContext?.tenantName ?? null,
      tenantLogoUrl: me.activeContext?.tenantLogoUrl ?? null,
      branchId: '',
      branchName: '',
      department: null,
      expiresAt,
      accountStatus:
        !me.activeContext && me.memberships.length
          ? me.memberships.some((membership) => membership.status === 'SUSPENDED')
            ? 'SUSPENDED'
            : 'INACTIVE'
          : 'ACTIVE',
      subscriptionStatus: mapSubscriptionStatus(entitlements?.subscriptionStatus),
      permissions: me.activeContext?.permissions ?? [],
      enabledModules: entitlements?.enabledModules ?? [],
      planModules: entitlements?.enabledModules ?? [],
    };
  }
  async function choices(me: Identity) {
    if (!me.activeContext) return { branches: [], departments: [] };
    if (me.activeContext.branches && me.activeContext.departments) {
      return {
        branches: me.activeContext.branches.filter((b) => b.status === 'ACTIVE'),
        departments: me.activeContext.departments.filter((d) => d.status === 'ACTIVE'),
      };
    }
    const tenantId = me.activeContext.tenantId,
      scope = { tenantId };
    if (
      !me.activeContext.permissions.includes('branches:read') ||
      !me.activeContext.permissions.includes('departments:read')
    )
      return { branches: [], departments: [] };
    const [branches, departments] = await Promise.all([
      fetchAllPages(api, '/api/v1/branches', scope, parseBranch),
      fetchAllPages(api, '/api/v1/departments', scope, parseDepartment),
    ]);
    if (
      branches.some((b) => b.tenantId !== tenantId) ||
      departments.some((d) => d.tenantId !== tenantId)
    )
      throw invalid();
    return {
      branches: branches.filter((b) => b.status === 'ACTIVE'),
      departments: departments.filter((d) => d.status === 'ACTIVE'),
    };
  }
  function buildStaffSession(
    me: Identity,
    expiresAt: number,
    branch: { id: string; name: string },
    department: { id: string; name: string; type: string },
    kind: Department
  ): StaffSession {
    return {
      ...account(me, expiresAt),
      branchId: branch.id,
      branchName: branch.name,
      department: kind,
      departmentId: department.id,
      departmentName: department.name,
      departmentType: department.type as DepartmentType,
    };
  }
  async function resolveSelection(
    me: Identity,
    expiresAt: number,
    chosen: Selection
  ): Promise<StaffSession> {
    if (
      !me.activeContext ||
      chosen.userId !== me.user.id ||
      chosen.tenantId !== me.activeContext.tenantId
    )
      throw new ApiError(
        403,
        'SCOPE_FORBIDDEN',
        'This workspace belongs to another account or business.'
      );
    const { branches, departments } = await choices(me);
    const branch = branches.find((b) => b.id === chosen.branchId),
      department = departments.find(
        (d) => d.id === chosen.departmentId && d.branchId === chosen.branchId
      );
    const kind = department ? departmentKind(department.type) : null;
    if (!branch || !department || !kind)
      throw new ApiError(403, 'SCOPE_FORBIDDEN', 'This workspace is unavailable for your account.');
    // TenantScopeGuard validates the chosen branch and department before any view is opened.
    await api.request('/api/v1/departments', {
      scope: { tenantId: chosen.tenantId, branchId: branch.id, departmentId: department.id },
    });
    return buildStaffSession(me, expiresAt, branch, department, kind);
  }
  async function getSession(): Promise<AuthenticatedSession | null> {
    let chosen = selection;
    if (!chosen && storage && readSavedSelection) {
      try {
        const saved = JSON.parse(storage.getItem(selectionKey) ?? 'null');
        if (
          saved &&
          ['userId', 'tenantId', 'branchId', 'departmentId'].every(
            (k) => typeof saved[k] === 'string'
          )
        )
          chosen = saved;
      } catch {
        /* Invalid selectors cannot establish a session. */
      }
    }
    const current = await identity(
      chosen
        ? {
            tenantId: chosen.tenantId,
            branchId: chosen.branchId,
            departmentId: chosen.departmentId,
          }
        : undefined
    );
    if (!current) return null;
    if (current.me.activeContext?.selectorErrors?.length) {
      selection = null;
      try {
        storage?.removeItem(selectionKey);
      } catch {
        /* Scope will be selected again. */
      }
      return account(current.me, current.expiresAt);
    }
    if (
      chosen &&
      chosen.userId === current.me.user.id &&
      chosen.tenantId === current.me.activeContext?.tenantId
    ) {
      try {
        return await resolveSelection(current.me, current.expiresAt, chosen);
      } catch (error) {
        if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
        selection = null;
        try {
          storage?.removeItem(selectionKey);
        } catch {
          /* Scope will be selected again. */
        }
      }
    }
    const activeContext = current.me.activeContext;
    if (
      activeContext &&
      activeContext.role !== 'OWNER' &&
      activeContext.branches?.length &&
      activeContext.departments?.length
    ) {
      const activeBranches = new Map(
        activeContext.branches.filter((b) => b.status === 'ACTIVE').map((b) => [b.id, b])
      );
      for (const own of activeContext.departments) {
        if (own.status !== 'ACTIVE') continue;
        const department = workspaceDepartment(own, activeContext.departments);
        if (!department) continue;
        const kind = departmentKind(department.type);
        const branch = activeBranches.get(department.branchId);
        if (!kind || !branch) continue;
        const autoChosen: Selection = {
          userId: current.me.user.id,
          tenantId: activeContext.tenantId,
          branchId: branch.id,
          departmentId: department.id,
        };
        selection = autoChosen;
        try {
          storage?.setItem(selectionKey, JSON.stringify(autoChosen));
        } catch {
          /* Selection remains in memory for this visit. */
        }
        return buildStaffSession(current.me, current.expiresAt, branch, department, kind);
      }
    }
    return account(current.me, current.expiresAt);
  }
  return {
    getSession,
    passwordResetAvailable: true,
    clearWorkspace() {
      selection = null;
      readSavedSelection = false;
      try {
        storage?.removeItem(selectionKey);
      } catch {
        /* Current selection is no longer active in memory. */
      }
    },
    async signIn(identifier, password) {
      const id = identifier.trim();
      // Usernames can never contain '@' (server-enforced), so this split is unambiguous.
      if (id.includes('@')) {
        await api.request('/api/auth/sign-in/email', {
          method: 'POST',
          body: { email: id, password, rememberMe: false },
        });
      } else {
        await api.request('/api/auth/sign-in/username', {
          method: 'POST',
          body: { username: id, password, rememberMe: false },
        });
      }
      const session = await getSession();
      if (!session)
        throw new ApiError(
          401,
          'SESSION_UNAVAILABLE',
          'Sign-in could not be restored. Check that cookies are allowed and try again.'
        );
      return session;
    },
    async signOut() {
      const result = record(await api.request('/api/auth/sign-out', { method: 'POST', body: {} }));
      if (result.success !== true) throw invalid();
      selection = null;
      readSavedSelection = false;
      try {
        storage?.removeItem(selectionKey);
      } catch {
        /* Server session has already been invalidated. */
      }
    },
    async checkBusinessNameAvailable(name) {
      const result = record(
        await api.request(`/api/v1/tenants/check-name?name=${encodeURIComponent(name.trim())}`)
      );
      return result.available === true;
    },
    async register(values) {
      const result = record(
        await api.request('/api/auth/sign-up/email', {
          method: 'POST',
          body: {
            name: values.fullName.trim(),
            email: values.email.trim(),
            password: values.password,
            businessName: values.businessName.trim(),
            callbackURL: resolveFrontendUrl('/'),
          },
        })
      );
      if (text(record(result.user).email).toLowerCase() !== values.email.trim().toLowerCase())
        throw invalid();
    },
    async requestPasswordReset(email) {
      await api.request('/api/auth/request-password-reset', {
        method: 'POST',
        body: { email: email.trim(), redirectTo: resolveFrontendUrl('/reset-password') },
      });
    },
    async resetPassword(token, newPassword) {
      await api.request('/api/auth/reset-password', {
        method: 'POST',
        body: { token: token.trim(), newPassword },
      });
    },
    async workspaces(): Promise<WorkspaceChoice[]> {
      const current = await identity();
      if (!current) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
      const { branches, departments } = await choices(current.me);
      return branches.map((b) => ({
        branchId: b.id,
        branchName: b.name,
        departments: departments
          .filter((d) => d.branchId === b.id && departmentKind(d.type))
          .map((d) => ({
            id: d.id,
            name: d.name,
            department: departmentKind(d.type)!,
            type: d.type as DepartmentType,
          })),
      }));
    },
    async selectWorkspace(branchId, departmentId) {
      const current = await identity();
      if (!current || !current.me.activeContext)
        throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
      const chosen = {
        userId: current.me.user.id,
        tenantId: current.me.activeContext.tenantId,
        branchId,
        departmentId,
      };
      const session = await resolveSelection(current.me, current.expiresAt, chosen);
      selection = chosen;
      try {
        storage?.setItem(selectionKey, JSON.stringify(chosen));
      } catch {
        /* Selection remains in memory for this visit. */
      }
      return session;
    },
    async onboardBusiness(name) {
      const current = await identity();
      if (!current) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
      if (current.me.activeContext) return account(current.me, current.expiresAt);
      if (current.me.memberships.length)
        throw new ApiError(
          403,
          'ACCOUNT_UNAVAILABLE',
          'Your business membership is inactive. Contact your administrator.'
        );
      const result = await api.request('/api/v1/tenants', {
        method: 'POST',
        body: { name: name.trim() },
      });
      try {
        const tenantId = text(record(record(result).tenant).id);
        const refreshed = await getSession();
        if (!refreshed || refreshed.tenantId !== tenantId) throw invalid();
        return refreshed;
      } catch {
        throw invalid(true);
      }
    },
  };
}
