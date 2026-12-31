import { createContext, useContext } from 'react';
import type { DepartmentType } from '@repo/shared';
import type { RegisterFormValues } from './types.js';

/** @deprecated Transitional slug derived from departmentType; do not use for identity/routing. */
export type Department = 'production' | 'reception' | 'disbursement' | 'procurement';

export interface StaffSession {
  userId: string;
  email: string;
  displayName: string;
  role: string;
  tenantId: string;
  tenantName: string | null;
  /** Server-validated https logo URL for the active business; absent or null when none. */
  tenantLogoUrl?: string | null;
  branchId: string;
  branchName: string;
  department: Department;
  expiresAt: number;
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  subscriptionStatus: 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'UNKNOWN';
  departmentId?: string;
  departmentName?: string;
  departmentType?: DepartmentType;
  enabledModules: string[];
  planModules: string[];
  permissions: string[];
}

export type AccountSession = Omit<StaffSession, 'department'> & { department: null };
export type AuthenticatedSession = StaffSession | AccountSession;

export interface WorkspaceChoice {
  branchId: string;
  branchName: string;
  departments: { id: string; name: string; department: Department; type?: DepartmentType }[];
}

/** Implement with the team's authenticated transport; never persist a session token here. */
export interface AuthClient {
  getSession(): Promise<AuthenticatedSession | null>;
  passwordResetAvailable?: boolean;
  clearWorkspace?(): void;
  signIn(identifier: string, password: string): Promise<AuthenticatedSession>;
  workspaces?(): Promise<WorkspaceChoice[]>;
  selectWorkspace?(branchId: string, departmentId: string): Promise<StaffSession>;
  onboardBusiness?(name: string): Promise<AuthenticatedSession>;
  checkBusinessNameAvailable?(name: string): Promise<boolean>;
  signOut(): Promise<void>;
  register(values: RegisterFormValues): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword?(token: string, newPassword: string): Promise<void>;
}

/**
 * Resolves the post-login destination path based on the authenticated session's role and department.
 */
export function resolvePostLoginPath(session: AuthenticatedSession): string {
  if (session.role === 'OWNER') return '/business';
  if (session.departmentId) return `/workspace/${session.departmentId}`;
  return '/workspace';
}

/**
 * Allows only the invitation and billing return routes after sign-in.
 */
export function safeReturnTo(search: string): string | null {
  const value = new URLSearchParams(search).get('returnTo');
  if (value && /^\/invitations\/accept\?token=[^/\\#]+$/.test(value)) return value;
  const callback = '/business/subscriptions/callback';
  if (!value?.startsWith(`${callback}?`)) return null;
  const query = new URLSearchParams(value.slice(callback.length));
  const txRef = query.get('tx_ref') ?? '';
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(txRef)) return null;
  const safeQuery = new URLSearchParams({ tx_ref: txRef });
  const status = query.get('status');
  if (status === 'failed' || status === 'cancelled') safeQuery.set('status', status);
  return `${callback}?${safeQuery}`;
}

export function requireAuthClient(client: AuthClient | null): AuthClient {
  if (!client) throw new Error('Sign-in is currently unavailable. Please try again later.');
  return client;
}

export function validateSession(value: unknown): AuthenticatedSession | null {
  if (value === null) return null;
  if (!value || typeof value !== 'object') throw new Error('The session could not be verified.');
  const session = value as AuthenticatedSession;
  if (
    (session.department !== null &&
      !['production', 'reception', 'disbursement', 'procurement'].includes(session.department)) ||
    ['userId', 'email', 'displayName', 'role', 'tenantId', 'branchId', 'branchName'].some(
      (key) =>
        typeof session[key as keyof StaffSession] !== 'string' ||
        ((['userId', 'email', 'displayName'].includes(key) || session.department !== null) &&
          !String(session[key as keyof StaffSession]).trim())
    ) ||
    (session.tenantName !== null && typeof session.tenantName !== 'string') ||
    (session.tenantLogoUrl !== undefined &&
      session.tenantLogoUrl !== null &&
      typeof session.tenantLogoUrl !== 'string') ||
    !Number.isFinite(session.expiresAt) ||
    !['ACTIVE', 'SUSPENDED', 'INACTIVE'].includes(session.accountStatus) ||
    !['ACTIVE', 'PAST_DUE', 'EXPIRED', 'UNKNOWN'].includes(session.subscriptionStatus) ||
    ['enabledModules', 'planModules', 'permissions'].some((key) => {
      const entries = session[key as 'permissions'];
      return !Array.isArray(entries) || !entries.every((entry) => typeof entry === 'string');
    })
  )
    throw new Error('The session could not be verified. Please sign in again.');
  return session;
}

export interface AuthState {
  status: 'loading' | 'ready' | 'unavailable' | 'error';
  session: AuthenticatedSession | null;
  error?: string;
  client: AuthClient | null;
  refresh: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<AuthenticatedSession>;
  selectWorkspace?: (branchId: string, departmentId: string) => Promise<void>;
  onboardBusiness?: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const unavailable = () => Promise.reject(new Error('Sign-in is currently unavailable.'));
export const AuthContext = createContext<AuthState>({
  status: 'unavailable',
  session: null,
  client: null,
  refresh: async () => {},
  signIn: unavailable,
  signOut: unavailable,
});

export const useAuth = () => useContext(AuthContext);
