import { describe, expect, it, vi } from 'vitest';
import { createAuthClient, resolveFrontendUrl } from '@repo/ui/api/auth-client';
import { ApiError, createApiClient, type ApiClient } from '@repo/ui/api/http';
import { resolvePostLoginPath, type AuthenticatedSession } from '@repo/ui/auth/auth';
const user = { id: 'user', email: 'staff@example.test', name: 'Assigned staff' };
function pageOf(data: unknown[], page = 1, totalPages = 1) {
  return { data, page: { page, pageSize: 100, totalPages, totalRecords: data.length } };
}
function setup() {
  let signedIn = true,
    hasTenant = true;
  const stored = new Map<string, string>();
  const storage = {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => {
      stored.delete(k);
    },
  };
  const context = {
    tenantId: 'tenant',
    membershipId: 'member',
    role: 'MANAGER',
    permissions: [
      'branches:read',
      'departments:read',
      'items:read',
      'suppliers:read',
      'suppliers:manage',
    ],
  };
  const request = vi.fn<ApiClient['request']>(async (path) => {
    if (path === '/api/auth/get-session')
      return signedIn
        ? {
            user,
            session: {
              userId: user.id,
              expiresAt: new Date(Date.now() + 3600000).toISOString(),
              token: 'never-copy-this-token',
            },
          }
        : null;
    if (path === '/api/v1/me')
      return {
        user,
        memberships: hasTenant
          ? [{ id: 'member', tenantId: 'tenant', role: 'MANAGER', status: 'ACTIVE' }]
          : [],
        activeContext: hasTenant ? context : null,
      };
    if (path.startsWith('/api/v1/branches?'))
      return pageOf([
        {
          id: 'branch',
          tenantId: 'tenant',
          name: 'Assigned branch',
          status: 'ACTIVE',
          timezone: 'Africa/Lagos',
        },
      ]);
    if (path.startsWith('/api/v1/departments'))
      return pageOf([
        {
          id: 'department',
          tenantId: 'tenant',
          branchId: 'branch',
          name: 'Warehouse',
          type: 'STORE',
          status: 'ACTIVE',
        },
      ]);
    if (path === '/api/auth/sign-in/email' || path === '/api/auth/sign-in/username') {
      signedIn = true;
      return { user, token: 'not-a-browser-token' };
    }
    if (path === '/api/auth/sign-out') {
      signedIn = false;
      return { success: true };
    }
    if (path === '/api/auth/sign-up/email') {
      signedIn = true;
      return { user };
    }
    if (path === '/api/v1/tenants') {
      hasTenant = true;
      return { tenant: { id: 'tenant' } };
    }
    throw new Error(`Unexpected path ${path}`);
  });
  return {
    client: createAuthClient({ request }, storage),
    request,
    stored,
    context,
    signOut: () => {
      signedIn = false;
    },
    withoutTenant: () => {
      hasTenant = false;
    },
  };
}
describe('documented cookie authentication', () => {
  it('keeps onboarding unconfirmed if the refreshed context differs from the created tenant', async () => {
    const { client, request, withoutTenant } = setup();
    withoutTenant();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) => {
      const result = await original(path, options);
      return path === '/api/v1/tenants' ? { tenant: { id: 'different-tenant' } } : result;
    });
    await expect(client.onboardBusiness!('Bakery')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      outcomeUnknown: true,
    });
    expect(request.mock.calls.filter(([path]) => path === '/api/v1/tenants')).toHaveLength(1);
  });
  it('verifies get-session and /me without inventing a workspace, plan or permissions', async () => {
    const { client, context } = setup();
    const session = await client.getSession();
    expect(session).toMatchObject({
      userId: user.id,
      department: null,
      subscriptionStatus: 'UNKNOWN',
      tenantName: null,
      enabledModules: [],
      planModules: [],
      permissions: context.permissions,
    });
  });
  it('TEST-ODX-CLI-SES-001: carries the server-resolved business name and logo into the session', async () => {
    const { client, context } = setup();
    Object.assign(context, {
      tenantName: 'Grand Flourish Bakery',
      tenantLogoUrl: 'https://cdn.example.com/logo.png',
    });
    const session = await client.getSession();
    expect(session).toMatchObject({
      tenantName: 'Grand Flourish Bakery',
      tenantLogoUrl: 'https://cdn.example.com/logo.png',
    });
  });
  it('TEST-ODX-CLI-SES-002: tolerates an older /me without business name or logo', async () => {
    const { client } = setup();
    const session = await client.getSession();
    expect(session).toMatchObject({ tenantName: null, tenantLogoUrl: null });
  });
  it('signs in with email and obtains the actual cookie session', async () => {
    const { client, request, signOut } = setup();
    signOut();
    await client.signIn(user.email, 'test-password');
    expect(request).toHaveBeenCalledWith('/api/auth/sign-in/email', {
      method: 'POST',
      body: { email: user.email, password: 'test-password', rememberMe: false },
    });
    expect(request).toHaveBeenCalledWith('/api/auth/get-session');
    expect(request).toHaveBeenCalledWith('/api/v1/me');
  });
  it('signs in with a username through the username endpoint, never the email one', async () => {
    const { client, request, signOut } = setup();
    signOut();
    await client.signIn('  Baker.One  ', 'test-password');
    expect(request).toHaveBeenCalledWith('/api/auth/sign-in/username', {
      method: 'POST',
      body: { username: 'Baker.One', password: 'test-password', rememberMe: false },
    });
    expect(request).not.toHaveBeenCalledWith('/api/auth/sign-in/email', expect.anything());
    expect(request).toHaveBeenCalledWith('/api/v1/me');
  });
  it('treats any identifier containing @ as an email', async () => {
    const { client, request, signOut } = setup();
    signOut();
    await client.signIn(' Baker@Example.com ', 'test-password');
    expect(request).toHaveBeenCalledWith('/api/auth/sign-in/email', {
      method: 'POST',
      body: { email: 'Baker@Example.com', password: 'test-password', rememberMe: false },
    });
    expect(request).not.toHaveBeenCalledWith('/api/auth/sign-in/username', expect.anything());
  });
  it('does not report signed-in success if the cookie session is missing', async () => {
    const { client, request } = setup();
    request.mockImplementation(async (path) =>
      path === '/api/auth/get-session' ? null : { user }
    );
    await expect(client.signIn(user.email, 'test-password')).rejects.toMatchObject({
      code: 'SESSION_UNAVAILABLE',
    });
  });
  it('validates chosen branch and department on the server before remembering selectors', async () => {
    const { client, request, stored } = setup();
    const session = await client.selectWorkspace!('branch', 'department');
    expect(session).toMatchObject({
      department: 'procurement',
      departmentId: 'department',
      branchName: 'Assigned branch',
      role: 'MANAGER',
    });
    expect(request).toHaveBeenCalledWith('/api/v1/departments', {
      scope: { tenantId: 'tenant', branchId: 'branch', departmentId: 'department' },
    });
    expect([...stored.values()].join('')).not.toContain('token');
    expect(await client.getSession()).toMatchObject({ department: 'procurement' });
  });
  it('does not accept forged selectors or authorization fields from browser storage', async () => {
    const { client, stored } = setup();
    stored.set(
      'cadence:workspace-selection:v1',
      JSON.stringify({
        userId: 'other',
        tenantId: 'tenant',
        branchId: 'branch',
        departmentId: 'department',
        permissions: ['everything'],
      })
    );
    expect(await client.getSession()).toMatchObject({ department: null });
  });
  it('rejects a forbidden scope without saving it or granting default actions', async () => {
    const { client, request, stored } = setup();
    const real = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) => {
      if (options?.scope?.branchId)
        throw new ApiError(403, 'SCOPE_FORBIDDEN', 'Forbidden workspace');
      return real(path, options);
    });
    await expect(client.selectWorkspace!('branch', 'department')).rejects.toMatchObject({
      status: 403,
    });
    expect(stored.size).toBe(0);
  });
  it('rejects mismatched /me identity', async () => {
    const { client, request } = setup(),
      real = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) =>
      path === '/api/v1/me'
        ? { ...((await real(path, options)) as object), user: { ...user, id: 'someone-else' } }
        : real(path, options)
    );
    await expect(client.getSession()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
  it('registers only identity fields and never sends a username, which is owner-assigned to staff', async () => {
    const { client, request } = setup();
    await client.register({
      businessName: 'Business',
      fullName: user.name,
      email: user.email,
      username: 'ignored',
      password: 'test-password',
      confirmPassword: 'test-password',
      agreeToTerms: true,
    });
    expect(request).toHaveBeenCalledWith('/api/auth/sign-up/email', {
      method: 'POST',
      body: {
        name: user.name,
        email: user.email,
        password: 'test-password',
        businessName: 'Business',
        callbackURL: resolveFrontendUrl('/'),
      },
    });
    expect(request).not.toHaveBeenCalledWith('/api/v1/tenants', expect.anything());
  });
  it('creates a business only after authenticated onboarding and avoids repeating an existing setup', async () => {
    const { client, request, withoutTenant } = setup();
    withoutTenant();
    await client.onboardBusiness!('Bakery');
    expect(request).toHaveBeenCalledWith('/api/v1/tenants', {
      method: 'POST',
      body: { name: 'Bakery' },
    });
    await client.onboardBusiness!('Bakery');
    expect(request.mock.calls.filter(([path]) => path === '/api/v1/tenants')).toHaveLength(1);
  });
  it('requests a password reset email when backend email delivery is configured', async () => {
    const { client, request } = setup();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) =>
      path === '/api/auth/request-password-reset' ? { status: true } : original(path, options)
    );
    expect(client.passwordResetAvailable).toBe(true);
    await client.requestPasswordReset(user.email);
    expect(request).toHaveBeenCalledWith('/api/auth/request-password-reset', {
      method: 'POST',
      body: { email: user.email, redirectTo: resolveFrontendUrl('/reset-password') },
    });
  });
  it('signs out on the server and clears only scope selectors', async () => {
    const { client, stored } = setup();
    stored.set('retained-draft', 'evidence');
    await client.selectWorkspace!('branch', 'department');
    await client.signOut();
    expect(await client.getSession()).toBeNull();
    expect(stored.get('retained-draft')).toBe('evidence');
    expect(stored.size).toBe(1);
  });
});

it('keeps inactive memberships out of business onboarding and operational access', async () => {
  const { client, request } = setup(),
    real = request.getMockImplementation()!;
  request.mockImplementation(async (path, options) =>
    path === '/api/v1/me'
      ? {
          user,
          memberships: [{ id: 'member', tenantId: 'tenant', role: 'MANAGER', status: 'SUSPENDED' }],
          activeContext: null,
        }
      : real(path, options)
  );
  expect(await client.getSession()).toMatchObject({
    accountStatus: 'SUSPENDED',
    department: null,
    permissions: [],
  });
  await expect(client.onboardBusiness!('Business')).rejects.toMatchObject({
    code: 'ACCOUNT_UNAVAILABLE',
  });
  expect(request).not.toHaveBeenCalledWith('/api/v1/tenants', expect.anything());
});

describe('frontend redirect URL & duplicate sign-up error mapping', () => {
  it('resolves full frontend URL when window.location.origin is available and falls back to path otherwise', () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    expect(resolveFrontendUrl('/')).toBe('http://localhost:5173/');
    expect(resolveFrontendUrl('/reset-password')).toBe('http://localhost:5173/reset-password');
    vi.unstubAllGlobals();
    expect(resolveFrontendUrl('/')).toBe('/');
  });

  it('maps EMAIL_NOT_VERIFIED_RESENT to a clear message telling the user verification email was sent', async () => {
    const api = createApiClient({
      fetcher: async () =>
        new Response(
          JSON.stringify({
            code: 'EMAIL_NOT_VERIFIED_RESENT',
            message: 'raw',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        ),
    });

    await expect(
      api.request('/api/auth/sign-up/email', {
        method: 'POST',
        body: { name: 'Test', email: 'unverified@example.com', password: 'Password123!' },
      })
    ).rejects.toMatchObject({
      status: 409,
      code: 'EMAIL_NOT_VERIFIED_RESENT',
      message:
        'Your email address is not verified. A new verification email has been sent to your email.',
    });
  });

  it('routes verified OWNER sessions to /business and staff sessions to their designated department', () => {
    const base: AuthenticatedSession = {
      userId: 'u1',
      email: 'owner@example.com',
      displayName: 'Owner',
      role: 'OWNER',
      tenantId: 't1',
      tenantName: 'Bakery',
      branchId: 'b1',
      branchName: 'Main',
      department: null,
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
  });

  it('checks business name availability via /api/v1/tenants/check-name', async () => {
    const request = vi.fn<ApiClient['request']>(async () => ({ available: false }));
    const client = createAuthClient({ request });

    const available = await client.checkBusinessNameAvailable!('Adeh Labs');

    expect(request).toHaveBeenCalledWith('/api/v1/tenants/check-name?name=Adeh%20Labs');
    expect(available).toBe(false);
  });
});

describe('TEST-OPW-CA-006 workspace choices fallback', () => {
  it('reads every page of branches and departments before resolving a selection', async () => {
    const { client, request } = setup();
    const base = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) => {
      if (path.startsWith('/api/v1/departments?page=1'))
        return pageOf(
          [
            {
              id: 'other',
              tenantId: 'tenant',
              branchId: 'branch',
              name: 'A',
              type: 'STORE',
              status: 'ACTIVE',
            },
          ],
          1,
          2
        );
      if (path.startsWith('/api/v1/departments?page=2'))
        return pageOf(
          [
            {
              id: 'department',
              tenantId: 'tenant',
              branchId: 'branch',
              name: 'B',
              type: 'STORE',
              status: 'ACTIVE',
            },
          ],
          2,
          2
        );
      return base(path, options);
    });
    await expect(client.selectWorkspace!('branch', 'department')).resolves.toMatchObject({
      departmentId: 'department',
    });
  });

  it('rejects a department that belongs to another tenant', async () => {
    const { client, request } = setup();
    const base = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) =>
      path.startsWith('/api/v1/departments?')
        ? pageOf([
            {
              id: 'department',
              tenantId: 'x',
              branchId: 'branch',
              name: 'B',
              type: 'STORE',
              status: 'ACTIVE',
            },
          ])
        : base(path, options)
    );
    await expect(client.selectWorkspace!('branch', 'department')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
});

describe('auto-resolving staff department from /me activeContext', () => {
  it('populates branch and department in session when /me includes active assignments for staff', async () => {
    const { client, context } = setup();
    Object.assign(context, {
      permissions: ['items:read'],
      branches: [
        {
          id: 'branch-1',
          name: 'Main Branch',
          code: 'MAIN',
          status: 'ACTIVE',
          timezone: 'Africa/Lagos',
        },
      ],
      departments: [
        {
          id: 'dept-1',
          branchId: 'branch-1',
          name: 'Main Store',
          code: 'STORE',
          type: 'STORE',
          status: 'ACTIVE',
        },
      ],
    });
    const session = await client.getSession();
    expect(session).toMatchObject({
      branchId: 'branch-1',
      branchName: 'Main Branch',
      department: 'procurement',
      departmentId: 'dept-1',
      departmentName: 'Main Store',
      departmentType: 'STORE',
    });
  });

  it('opens a manager assigned to the Manager department in their branch’s Store', async () => {
    const { client, context } = setup();
    const branch = { status: 'ACTIVE', timezone: 'Africa/Lagos' };
    Object.assign(context, {
      branches: [
        { ...branch, id: 'branch-1', name: 'Main', code: 'MAIN' },
        { ...branch, id: 'branch-2', name: 'Second', code: 'TWO' },
      ],
      departments: [
        ['mgr', 'branch-1', 'MANAGER', 'ACTIVE'],
        ['store-2', 'branch-2', 'STORE', 'ACTIVE'],
        ['store-old', 'branch-1', 'STORE', 'INACTIVE'],
        ['store-1', 'branch-1', 'STORE', 'ACTIVE'],
      ].map(([id, branchId, type, status]) => ({
        id,
        branchId,
        type,
        status,
        name: id,
        code: id,
      })),
    });
    expect(await client.getSession()).toMatchObject({
      branchId: 'branch-1',
      department: 'procurement',
      departmentId: 'store-1',
    });
  });

  it('does not auto-select an inactive department or a department in an inactive branch', async () => {
    const { client, context } = setup();
    Object.assign(context, {
      branches: [
        {
          id: 'branch-1',
          name: 'Main Branch',
          code: 'MAIN',
          status: 'INACTIVE',
          timezone: 'Africa/Lagos',
        },
      ],
      departments: [
        {
          id: 'dept-1',
          branchId: 'branch-1',
          name: 'Main Store',
          code: 'STORE',
          type: 'STORE',
          status: 'ACTIVE',
        },
      ],
    });
    const session = await client.getSession();
    expect(session).toMatchObject({ department: null });
  });

  it('does not auto-select a department for OWNER sessions', async () => {
    const { client, request, context } = setup();
    const base = request.getMockImplementation()!;
    Object.assign(context, {
      role: 'OWNER',
      branches: [
        {
          id: 'branch-1',
          name: 'Main Branch',
          code: 'MAIN',
          status: 'ACTIVE',
          timezone: 'Africa/Lagos',
        },
      ],
      departments: [
        {
          id: 'dept-1',
          branchId: 'branch-1',
          name: 'Main Store',
          code: 'STORE',
          type: 'STORE',
          status: 'ACTIVE',
        },
      ],
    });
    request.mockImplementation(async (path, options) => {
      if (path === '/api/v1/me') {
        return {
          user,
          memberships: [{ id: 'member', tenantId: 'tenant', role: 'OWNER', status: 'ACTIVE' }],
          activeContext: context,
        };
      }
      return base(path, options);
    });
    const session = await client.getSession();
    expect(session).toMatchObject({ role: 'OWNER', department: null });
  });
});
