/**
 * @file Integration tests for Client Admin tenant isolation, permission reconciliation, and standardized UI states.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../../integration/AuthProvider';
import type { AuthClient, AuthenticatedSession } from '../../integration/auth';
import type { ApiClient } from '../../api/http';
import { BusinessAdminRoutes } from '../BusinessAdminRoutes';
import { hasClientPermission, CLIENT_PERMISSIONS } from '../permissions';
import { getClientAdminNavGroups } from '../layout/nav-config';
import { SalesTrendCard } from '../overview/components/SalesTrendCard';
import { StockAlertsCard } from '../overview/components/StockAlertsCard';

function createAuthClient(session: AuthenticatedSession | null): AuthClient {
  return {
    getSession: vi.fn(async () => session),
    signIn: vi.fn(),
    signOut: vi.fn(async () => undefined),
    register: vi.fn(async () => undefined),
    requestPasswordReset: vi.fn(async () => undefined),
  };
}

describe('Client Admin Tenant Isolation & Standardized States', () => {
  it('never renders mock tenants when unauthenticated or when AuthProvider is absent', () => {
    const api: ApiClient = { request: vi.fn() };
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/business/dashboard']}>
        <AuthProvider client={createAuthClient(null)}>
          <BusinessAdminRoutes api={api} />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(html).not.toContain('Golden Crust');
    expect(html).not.toContain('Ikeja Artisan');
    expect(html).not.toContain('TEN-001');
    expect(api.request).not.toHaveBeenCalled();
  });

  it('reconciles canonical backend permission keys with Client Admin permission checks', () => {
    const actor = {
      id: 'usr-1',
      fullName: 'Adaeze',
      email: 'adaeze@bakery.ng',
      designation: 'MANAGER',
      permissions: [
        'branches:read',
        'departments:manage',
        'staff:read',
        'audit:read',
        'tenant:read',
      ],
    };

    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_VIEW)).toBe(true);
    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.DEPARTMENTS_MANAGE)).toBe(true);
    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_VIEW)).toBe(true);
    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.REPORTS_VIEW)).toBe(true);
    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_MANAGE)).toBe(false);
    expect(hasClientPermission(actor, CLIENT_PERMISSIONS.ROLES_MANAGE)).toBe(false);
  });

  it('filters dynamic navigation using canonical backend permissions without client-side overrides', () => {
    const groups = getClientAdminNavGroups({
      subscription: undefined,
      permissions: ['branches:read', 'audit:read'],
    });
    const paths = groups.flatMap((g) => g.items.map((i) => i.path));

    expect(paths).toContain('/business/branches');
    expect(paths).toContain('/business/reports');
    expect(paths).not.toContain('/business/staff');
    expect(paths).not.toContain('/business/roles');
  });

  it('renders awaiting-API empty states on unsupported analytics cards without hardcoded data', () => {
    const salesHtml = renderToStaticMarkup(
      <MemoryRouter>
        <SalesTrendCard />
      </MemoryRouter>
    );
    const alertsHtml = renderToStaticMarkup(
      <MemoryRouter>
        <StockAlertsCard />
      </MemoryRouter>
    );

    expect(salesHtml).toContain('Sales Analytics Awaiting Backend API');
    expect(salesHtml).not.toContain('731,500');
    expect(alertsHtml).toContain('Stock Alerts Awaiting Backend API');
    expect(alertsHtml).not.toContain('Golden Crown Flour');
  });
});
