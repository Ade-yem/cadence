/**
 * @file Integration tests for Cadence Operational & Business App routing.
 * Verifies lazy-loaded route skeletons, 404 catch-all, and absence of /admin/* routes.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AppRoutes } from '../AppRoutes';
import { AuthProvider } from '../features/integration/AuthProvider';

describe('4. Application Routing Integration', () => {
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

  it('renders custom 404 page when navigating to an unknown top-level route or /admin/*', () => {
    const htmlUnknown = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/unknown-random-page']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(htmlUnknown).toContain('404');
    expect(htmlUnknown).toContain('Page not found');
    expect(htmlUnknown).toContain('Back to Home');

    const htmlAdmin = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(htmlAdmin).toContain('404');
    expect(htmlAdmin).toContain('Page not found');
  });
});
