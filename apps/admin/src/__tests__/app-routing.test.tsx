/**
 * @file Integration tests for Cadence Admin App routing, AdminSessionGate protection,
 * lazy loading skeletons, and 404 catch-all handling.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AppRoutes } from '../AppRoutes';
import { AdminRoutes } from '../features/platform-admin/AdminRoutes';
import { PLATFORM_PERMISSIONS } from '../features/platform-admin/permissions';
import { AuthProvider } from '../features/integration/AuthProvider';
import type { AuthenticatedActor } from '../components/layout/types';

const TEST_ADMIN_ACTOR: AuthenticatedActor = {
  id: 'admin-test-1',
  fullName: 'Amara Okafor',
  email: 'admin@cadence.app',
  designation: 'Platform Super Admin',
  roleBadge: 'Super Admin',
  initials: 'AO',
  permissions: Object.values(PLATFORM_PERMISSIONS),
};

describe('Admin App Routing & Session Gate', () => {
  it('displays route skeleton fallback when resolving lazy-loaded routes (/login, /register)', () => {
    const htmlLogin = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(htmlLogin).toContain('role="status"');
    expect(htmlLogin).toContain('Loading page content...');
    expect(htmlLogin).toContain('data-skeleton-variant="general"');

    const htmlRegister = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/register']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(htmlRegister).toContain('role="status"');
    expect(htmlRegister).toContain('Loading page content...');
  });

  it('denies unauthenticated access to AdminRoutes when no actor or authenticated session is present', () => {
    const html = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <AdminRoutes />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(html).toContain('Go to Sign In');
    expect(html).toMatch(/Authentication (Required|Service Unavailable)/);
    expect(html).not.toContain('Platform Overview');
  });

  it('renders 404 page within Platform Admin layout when an authorized actor visits an unknown admin sub-route', () => {
    const html = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/non-existent-admin-page']}>
          <AdminRoutes actor={TEST_ADMIN_ACTOR} />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(html).toContain('404');
    expect(html).toContain('Page not found');
    expect(html).toContain('Back to Admin Dashboard');
    expect(html).toContain('Platform Admin');
    expect(html).toContain('Platform Healthy');
  });

  it('renders custom 404 page when navigating to an unknown top-level route', () => {
    const html = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/unknown-random-page']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(html).toContain('404');
    expect(html).toContain('Page not found');
    expect(html).toContain('Back to Home');
  });
});
