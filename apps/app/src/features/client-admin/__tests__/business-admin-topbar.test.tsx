/**
 * @file Unit tests for BusinessAdminTopbar sign-out wiring.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { UserAccountDropdownProps } from '../../../components/layout/types';
import { AuthContext, type AuthState } from '../../integration/auth';

const mockNavigate = vi.fn();
let capturedDropdownProps: UserAccountDropdownProps | undefined;

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useLocation: () => ({ pathname: '/business/dashboard' }),
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../context/tenant-context', () => ({
  useTenant: () => ({
    business: {
      id: 'tenant-1',
      name: 'Golden Crust Bakery',
      slug: 'golden-crust',
    },
    subscription: undefined,
    actor: {
      id: 'user-owner-1',
      fullName: 'Adaeze Okonkwo',
      email: 'adaeze@bakery.ng',
      designation: 'OWNER',
      permissions: ['tenant:read'],
    },
  }),
}));

vi.mock('../../../components/layout/UserAccountDropdown', () => ({
  UserAccountDropdown: (props: UserAccountDropdownProps) => {
    capturedDropdownProps = props;
    return <div data-testid="user-account-dropdown" />;
  },
}));

import { BusinessAdminTopbar } from '../layout/BusinessAdminTopbar';

function createAuthState(signOut: () => Promise<void>): AuthState {
  return {
    status: 'ready',
    session: null,
    client: null,
    refresh: async () => {},
    signIn: async () => {
      throw new Error('not implemented');
    },
    signOut,
  };
}

describe('BusinessAdminTopbar sign-out', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    capturedDropdownProps = undefined;
  });

  it('calls auth.signOut and navigates to /login with replace when sign-out succeeds', async () => {
    const signOut = vi.fn(async () => undefined);

    renderToStaticMarkup(
      <AuthContext.Provider value={createAuthState(signOut)}>
        <BusinessAdminTopbar onToggleSidebar={() => {}} />
      </AuthContext.Provider>
    );

    expect(capturedDropdownProps?.onSignOut).toBeDefined();
    await capturedDropdownProps?.onSignOut?.();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true });
  });

  it('does not navigate to /login when auth.signOut rejects', async () => {
    const signOut = vi.fn(async () => {
      throw new Error('Network error');
    });

    renderToStaticMarkup(
      <AuthContext.Provider value={createAuthState(signOut)}>
        <BusinessAdminTopbar onToggleSidebar={() => {}} />
      </AuthContext.Provider>
    );

    expect(capturedDropdownProps?.onSignOut).toBeDefined();
    await capturedDropdownProps?.onSignOut?.();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('renders an h-20 header without red title text and formats role designation in natural case', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={createAuthState(async () => undefined)}>
        <BusinessAdminTopbar onToggleSidebar={() => {}} />
      </AuthContext.Provider>
    );

    expect(html).toContain('h-20');
    expect(html).not.toContain('text-[#DF1B22]');
    expect(capturedDropdownProps?.actor.designation).toBe('Owner');
  });
});
