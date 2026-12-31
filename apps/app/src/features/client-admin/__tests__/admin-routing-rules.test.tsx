// @vitest-environment jsdom
/**
 * @file Tests for shared Business Admin routing, navigation, and redirects (ADM-01.6, TEST-ADM-006).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { render } from '@testing-library/react';
import { AuthProvider } from '@repo/ui/auth/AuthProvider';
import { canAccessBusinessAdmin, CLIENT_PERMISSIONS } from '../permissions';
import { getClientAdminNavGroups } from '../layout/nav-config';
import { BusinessAdminRoutes } from '../BusinessAdminRoutes';
import { mockApi } from './harness';
import type { AuthClient, AuthenticatedSession } from '@repo/ui/auth/auth';

afterEach(cleanup);

const ownerSession: AuthenticatedSession = {
  userId: 'user-owner-1',
  email: 'owner@bakery.ng',
  displayName: 'Owner',
  role: 'OWNER',
  tenantId: 'tenant-1',
  tenantName: 'Test Bakery',
  branchId: 'br-1',
  branchName: 'Main Branch',
  department: null,
  expiresAt: Date.now() + 3600_000,
  accountStatus: 'ACTIVE',
  subscriptionStatus: 'ACTIVE',
  enabledModules: ['inventory', 'orders', 'procurement', 'production', 'payments', 'credits'],
  planModules: ['inventory', 'orders', 'procurement', 'production', 'payments', 'credits'],
  permissions: [
    'tenant:read',
    'tenant:update',
    'branches:read',
    'branches:manage',
    'departments:read',
    'departments:manage',
    'staff:read',
    'staff:manage',
    'roles:read',
    'roles:manage',
    'shifts:read',
    'orders:read',
    'inventory:read',
    'procurement:read',
    'production:read',
    'expenses:read',
    'customers:ledger:read',
    'audit:read',
    'reconciliation:read',
    'settings:read',
    'settings:manage',
    'subscription:read',
  ],
};

function LocationProbe() {
  const { pathname } = useLocation();
  return <div data-testid="current-path">{pathname}</div>;
}

function makeAuthClient(session: AuthenticatedSession = ownerSession): AuthClient {
  return {
    getSession: async () => session,
    signIn: async () => session,
    signOut: async () => undefined,
    register: async () => undefined,
    requestPasswordReset: async () => undefined,
  };
}

describe('TEST-ADM-006 (ADM-01.6) admin routes, redirects and navigation', () => {
  it('redirects /business/departments/config to /business/departments', async () => {
    const { api } = mockApi();
    render(
      <MemoryRouter initialEntries={['/business/departments/config']}>
        <AuthProvider client={makeAuthClient()}>
          <LocationProbe />
          <Routes>
            <Route path="/business/*" element={<BusinessAdminRoutes api={api} />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('current-path').textContent).toBe('/business/departments');
    });
  });

  it('folds Department Config out of navigation and exposes Catalogue, Logs and Your profile', () => {
    const groups = getClientAdminNavGroups({
      subscription: undefined,
      permissions: Object.values(CLIENT_PERMISSIONS),
    });
    const paths = groups.flatMap((g) => g.items.map((i) => i.path));

    expect(paths).not.toContain('/business/departments/config');
    expect(paths).toContain('/business/departments');
    expect(paths).toContain('/business/operations/catalogue');
    expect(paths).toContain('/business/logs');
    expect(paths).toContain('/business/me');
  });

  it('redirects production and dispatch staff away from /business/dashboard to their workspace', async () => {
    const floorSessions: AuthenticatedSession[] = [
      {
        ...ownerSession,
        userId: 'user-prod-1',
        email: 'prod@bakery.ng',
        displayName: 'Adedayo',
        role: 'PRODUCTION_SUPERVISOR',
        department: 'production',
        departmentId: 'dept-prod-1',
        permissions: ['tenant:read', 'branches:read', 'departments:read', 'production:read'],
      },
      {
        ...ownerSession,
        userId: 'user-disp-1',
        email: 'disp@bakery.ng',
        displayName: 'Kamal',
        role: 'DISPATCH_OFFICER',
        department: 'disbursement',
        departmentId: 'dept-disp-1',
        permissions: ['tenant:read', 'branches:read', 'departments:read', 'orders:read'],
      },
    ];

    for (const session of floorSessions) {
      expect(
        canAccessBusinessAdmin({
          id: session.userId,
          fullName: session.displayName,
          email: session.email,
          designation: session.role,
          permissions: session.permissions,
        })
      ).toBe(false);

      const { api } = mockApi();
      const { unmount } = render(
        <MemoryRouter initialEntries={['/business/dashboard']}>
          <AuthProvider client={makeAuthClient(session)}>
            <LocationProbe />
            <Routes>
              <Route path="/business/*" element={<BusinessAdminRoutes api={api} />} />
              <Route path="/workspace/:departmentId" element={<div>Staff workspace</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('current-path').textContent).toBe(
          `/workspace/${session.departmentId}`
        );
      });
      unmount();
    }
  });
});
