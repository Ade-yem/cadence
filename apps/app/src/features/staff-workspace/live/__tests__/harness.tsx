/**
 * @file Renders the live staff workspace with a route-table API.
 */
import { vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthContext, type StaffSession } from '../../../integration/auth';
import type { ApiClient, RequestOptions } from '../../../api/http';
import { LiveWorkspace } from '../../../api/LiveWorkspace';
import { AssignedAccess } from '../../policy';

export interface Call {
  path: string;
  url: URL;
  options: RequestOptions;
}

export const page = (data: unknown[]) => ({
  data,
  page: { page: 1, pageSize: 100, totalRecords: data.length, totalPages: 1 },
});

const DEPARTMENTS = {
  STORE: 'procurement',
  PRODUCTION: 'production',
  DISPATCH: 'disbursement',
  RECEPTION: 'reception',
} as const;

export function open({
  type,
  path,
  permissions,
  routes = {},
}: {
  type: keyof typeof DEPARTMENTS;
  path: string;
  permissions: string[];
  routes?: Record<string, unknown>;
}) {
  const session: StaffSession = {
    userId: 'user-1',
    email: 's@b.test',
    displayName: 'Sam Staff',
    role: 'MANAGER',
    tenantId: 'ten-1',
    tenantName: 'Ada Bakery',
    branchId: 'br-1',
    branchName: 'Main',
    department: DEPARTMENTS[type],
    departmentId: 'dep-1',
    departmentType: type,
    departmentName: type,
    expiresAt: Date.now() + 3_600_000,
    accountStatus: 'ACTIVE',
    subscriptionStatus: 'ACTIVE',
    enabledModules: [],
    planModules: [],
    permissions,
  };
  const calls: Call[] = [];
  const api: ApiClient = {
    request: vi.fn(async (request: string, options: RequestOptions = {}) => {
      const url = new URL(request, 'http://t');
      const call = { path: request, url, options };
      calls.push(call);
      const key = `${options.method ?? 'GET'} ${url.pathname}`;
      if (!(key in routes)) {
        if ((options.method ?? 'GET') === 'GET') return page([]);
        throw new Error(`Unexpected request: ${key}`);
      }
      const route = routes[key];
      return typeof route === 'function' ? (route as (c: Call) => unknown)(call) : route;
    }),
  };
  const view = render(
    <MemoryRouter initialEntries={[`/workspace/dep-1${path}`]}>
      <AuthContext.Provider
        value={
          {
            status: 'ready',
            session,
            client: null,
            refresh: async () => {},
            signIn: vi.fn(),
            signOut: vi.fn(),
            register: vi.fn(),
            requestPasswordReset: vi.fn(),
          } as never
        }
      >
        <AssignedAccess.Provider value={session}>
          <LiveWorkspace api={api} session={session} />
        </AssignedAccess.Provider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
  const posts = () => calls.filter((c) => c.options.method === 'POST');
  return { ...view, api, calls, posts, session };
}

export function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
}
