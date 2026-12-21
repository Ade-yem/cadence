import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { WorkspaceRoute } from '../staff-workspace/WorkspaceRoute';
import { requireAuthClient, validateSession } from '@repo/ui/auth/auth';

describe('production authentication boundary', () => {
  it('does not accept browser-created sessions when authentication is unavailable', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => JSON.stringify({ department: 'production', expiresAt: Date.now() + 100000 }),
    });
    try {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <WorkspaceRoute />
        </MemoryRouter>
      );
      expect(html).toContain('Sign-in unavailable');
      expect(html).not.toContain('Staff navigation');
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('rejects unconfigured operations instead of simulating success', () => {
    expect(() => requireAuthClient(null)).toThrow('Sign-in is currently unavailable');
  });
  it('rejects incomplete session identities and missing permissions', () => {
    expect(() =>
      validateSession({ department: 'production', expiresAt: Date.now() + 1000 })
    ).toThrow();
    expect(validateSession(null)).toBeNull();
  });
  it('TEST-ODX-CLI-SES-003: accepts a string or null logo URL and rejects other types', () => {
    const session = {
      userId: 'u1',
      email: 'owner@example.com',
      displayName: 'Owner',
      role: 'OWNER',
      tenantId: 't1',
      tenantName: 'Bakery',
      branchId: '',
      branchName: '',
      department: null,
      expiresAt: Date.now() + 60_000,
      accountStatus: 'ACTIVE',
      subscriptionStatus: 'UNKNOWN',
      enabledModules: [],
      planModules: [],
      permissions: [],
    };
    expect(validateSession(session)).not.toBeNull();
    expect(validateSession({ ...session, tenantLogoUrl: null })).not.toBeNull();
    expect(
      validateSession({ ...session, tenantLogoUrl: 'https://cdn.example.com/l.png' })
    ).not.toBeNull();
    expect(() => validateSession({ ...session, tenantLogoUrl: 42 })).toThrow();
  });
});
