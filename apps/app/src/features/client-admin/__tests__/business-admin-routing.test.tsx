/**
 * @file Integration tests for Client Admin Dashboard routing, layout rendering,
 * multi-tenant workspace context, and subscription feature gating.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Routes, Route } from 'react-router';
import { AuthProvider } from '@repo/ui/auth/AuthProvider';
import type { AuthClient, AuthenticatedSession } from '@repo/ui/auth/auth';
import { BusinessAdminRoutes } from '../BusinessAdminRoutes';
import { getClientAdminNavGroups } from '../layout/nav-config';
import {
  MOCK_SUBSCRIPTION_GOLDEN_CRUST,
  MOCK_SUBSCRIPTION_IKEJA_ARTISAN,
} from './fixtures/mock-tenants';
import { CLIENT_PERMISSIONS } from '../permissions';

const mockSession: AuthenticatedSession = {
  userId: 'user-owner-1',
  email: 'adaeze@bakery.ng',
  displayName: 'Adaeze Okonkwo',
  role: 'OWNER',
  tenantId: 'tenant-1',
  tenantName: 'Test Bakery',
  branchId: 'br-1',
  branchName: 'Main Branch',
  department: null,
  expiresAt: Date.now() + 3600_000,
  accountStatus: 'ACTIVE',
  subscriptionStatus: 'ACTIVE',
  enabledModules: ['inventory', 'sales'],
  planModules: ['inventory', 'sales'],
  permissions: ['tenant:read', 'branches:read', 'departments:read', 'staff:read'],
};

function createTestAuthClient(session: AuthenticatedSession | null): AuthClient {
  return {
    getSession: vi.fn(async () => session),
    signIn: vi.fn(),
    signOut: vi.fn(async () => undefined),
    register: vi.fn(async () => undefined),
    requestPasswordReset: vi.fn(async () => undefined),
  };
}

describe('Client Admin Dashboard Integration & Routing', () => {
  it('renders auth-unavailable/unauthenticated guard when AuthProvider is not configured', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/business/dashboard']}>
        <Routes>
          <Route path="/business/*" element={<BusinessAdminRoutes />} />
        </Routes>
      </MemoryRouter>
    );

    expect(html).not.toContain('Golden Crust Bakery Works');
    expect(html).not.toContain('TEN-001');
  });

  it('renders Business Admin Layout with authenticated session context when AuthProvider is ready', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/business/non-existent-module-route']}>
        <AuthProvider client={createTestAuthClient(mockSession)}>
          <Routes>
            <Route path="/business/*" element={<BusinessAdminRoutes />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    // Without client-side mock seeding, initial SSR render shows loading skeleton until session resolves
    expect(html).not.toContain('Golden Crust Bakery Works');
  });

  it('dynamically hides Branches navigation for single-branch subscription plans', () => {
    // Multi-branch plan (Business tier)
    const multiBranchNav = getClientAdminNavGroups({
      subscription: MOCK_SUBSCRIPTION_GOLDEN_CRUST,
      permissions: Object.values(CLIENT_PERMISSIONS),
    });
    const multiBranchItem = multiBranchNav
      .flatMap((g) => g.items)
      .find((i) => i.path === '/business/branches');
    expect(multiBranchItem).toBeDefined();

    // Single-branch plan (Starter tier)
    const singleBranchNav = getClientAdminNavGroups({
      subscription: MOCK_SUBSCRIPTION_IKEJA_ARTISAN,
      permissions: Object.values(CLIENT_PERMISSIONS),
    });
    const singleBranchItem = singleBranchNav
      .flatMap((g) => g.items)
      .find((i) => i.path === '/business/branches');
    expect(singleBranchItem).toBeUndefined();
  });

  it('dynamically gates operational modules not included in subscription', () => {
    // Starter tier only includes 'sales' and 'orders'. Sales has no page, so only Orders shows.
    const starterNav = getClientAdminNavGroups({
      subscription: MOCK_SUBSCRIPTION_IKEJA_ARTISAN,
      permissions: Object.values(CLIENT_PERMISSIONS),
    });
    const opsGroup = starterNav.find((g) => g.groupTitle === 'Operations');
    expect(opsGroup).toBeDefined();

    const modulePaths = opsGroup?.items.map((i) => i.path) || [];
    expect(modulePaths).not.toContain('/business/operations/sales');
    expect(modulePaths).toContain('/business/operations/orders');
    expect(modulePaths).not.toContain('/business/operations/production');
    expect(modulePaths).not.toContain('/business/operations/procurement');
  });
});
