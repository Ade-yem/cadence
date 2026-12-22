import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import {
  AuthContext,
  resolvePostLoginPath,
  type AuthenticatedSession,
  type AuthState,
} from '@repo/ui/auth/auth';
import { LoginForm } from '@repo/ui/component/LoginForm';
import { RegisterForm } from '@repo/ui/component/RegisterForm';
import { ForgotPasswordForm } from '@repo/ui/component/ForgotPasswordForm';

function makeAuthState(overrides: Partial<AuthState> = {}): AuthState {
  return {
    status: 'ready',
    session: null,
    client: null,
    refresh: async () => {},
    signIn: async () => {
      throw new Error('not implemented');
    },
    signOut: async () => {},
    ...overrides,
  };
}

describe('Authentication forms & role-aware routing', () => {
  it('TEST-AUTH-FE-005a: routes OWNER sessions to /business and staff sessions to /workspace/:departmentId', () => {
    const base: AuthenticatedSession = {
      userId: 'u1',
      email: 'owner@cadence.test',
      displayName: 'Owner',
      role: 'OWNER',
      tenantId: 't1',
      tenantName: 'Bakery',
      branchId: 'b1',
      branchName: 'Main',
      department: 'production',
      departmentId: 'dept-1',
      expiresAt: Date.now() + 60_000,
      accountStatus: 'ACTIVE',
      subscriptionStatus: 'ACTIVE',
      enabledModules: [],
      planModules: [],
      permissions: [],
    };

    expect(resolvePostLoginPath(base)).toBe('/business');
    expect(
      resolvePostLoginPath({
        ...base,
        role: 'PRODUCTION_SUPERVISOR',
        department: 'production',
        departmentId: 'dept-prod-1',
      })
    ).toBe('/workspace/dept-prod-1');
    expect(
      resolvePostLoginPath({
        ...base,
        role: 'MANAGER',
        department: null,
        departmentId: undefined,
      })
    ).toBe('/workspace');
  });

  it('TEST-AUTH-FE-005b: renders LoginForm unavailable notice when auth.client is null', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={makeAuthState({ status: 'unavailable', client: null })}>
        <MemoryRouter>
          <LoginForm />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(html).toContain('Sign-in is currently unavailable');
    expect(html).toContain('Login');
  });

  it('TEST-AUTH-FE-006: renders RegisterForm with business name, email, and password inputs', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={makeAuthState({ status: 'ready', client: null })}>
        <MemoryRouter>
          <RegisterForm />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(html).toContain('Business');
    expect(html).toContain('e-Mail Address');
    expect(html).toContain('Password');
  });

  it('TEST-AUTH-FE-007: renders ForgotPasswordForm for requesting password reset', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={makeAuthState({ status: 'ready', client: null })}>
        <MemoryRouter>
          <ForgotPasswordForm />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(html).toContain('Business Email Address');
  });
});
