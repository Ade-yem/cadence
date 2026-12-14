/**
 * @file Render harness for Client Admin pages: fake session, route-table API, real providers.
 */
import { vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import fixtures from '../../../test-fixtures/api-responses.json';
import { AuthProvider } from '../../integration/AuthProvider';
import type { AuthClient, AuthenticatedSession } from '../../integration/auth';
import type { ApiClient, RequestOptions } from '../../api/http';
import { TenantProvider } from '../context/TenantContext';

export const TENANT_ID = fixtures.me.activeContext.tenantId;
export const OWNER_PERMISSIONS = fixtures.me.activeContext.permissions;

export function session(patch: Partial<AuthenticatedSession> = {}): AuthenticatedSession {
  return {
    userId: 'user-1',
    email: 'owner@bakery.test',
    displayName: 'Ada Owner',
    role: 'OWNER',
    tenantId: TENANT_ID,
    tenantName: 'Ada Bakery',
    branchId: '',
    branchName: '',
    department: null,
    expiresAt: Date.now() + 3_600_000,
    accountStatus: 'ACTIVE',
    subscriptionStatus: 'ACTIVE',
    permissions: OWNER_PERMISSIONS,
    enabledModules: [
      'inventory',
      'sales',
      'orders',
      'procurement',
      'production',
      'payments',
      'credits',
    ],
    planModules: [],
    ...patch,
  } as AuthenticatedSession;
}

export function pageOf(data: unknown[], page = 1, pageSize = 100, totalRecords = data.length) {
  return {
    data,
    page: {
      page,
      pageSize,
      totalRecords,
      totalPages: Math.max(1, Math.ceil(totalRecords / pageSize)),
    },
  };
}

export interface Call {
  path: string;
  options: RequestOptions;
  url: URL;
}
export type Route = (call: Call) => unknown;

/** Default responses for every endpoint the provider loads; override by `METHOD /path` key. */
export function mockApi(routes: Record<string, Route | unknown> = {}) {
  const calls: Call[] = [];
  const defaults: Record<string, unknown> = {
    'GET /api/v1/branches': fixtures.branches,
    'GET /api/v1/departments': fixtures.departments,
    'GET /api/v1/staff': fixtures.staff,
    'GET /api/v1/roles': fixtures.roles,
    'GET /api/v1/audit-events': { data: [], page: { limit: 50, nextCursor: null } },
    'GET /api/v1/subscriptions/current': fixtures.subscription,
    'GET /api/v1/staff/invitations': pageOf([]),
    'GET /api/v1/tenants/current': fixtures.tenantProfile,
    'GET /api/v1/tenants/current/settings': fixtures.tenantSettings,
  };
  const api: ApiClient = {
    request: vi.fn(async (path: string, options: RequestOptions = {}) => {
      const url = new URL(path, 'http://test');
      const call = { path, options, url };
      calls.push(call);
      const key = `${options.method ?? 'GET'} ${url.pathname}`;
      const route = key in routes ? routes[key] : defaults[key];
      if (route === undefined) throw new Error(`Unexpected request: ${key}`);
      return typeof route === 'function' ? (route as Route)(call) : route;
    }),
  };
  return { api, calls };
}

export function renderAdmin(
  ui: ReactNode,
  {
    api,
    patch,
    route = '/business',
  }: { api: ApiClient; patch?: Partial<AuthenticatedSession>; route?: string }
) {
  const client: AuthClient = {
    getSession: vi.fn(async () => session(patch)),
    signIn: vi.fn(),
    signOut: vi.fn(async () => undefined),
    register: vi.fn(),
    requestPasswordReset: vi.fn(),
  };
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider client={client}>
        <TenantProvider api={api}>{ui}</TenantProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}
