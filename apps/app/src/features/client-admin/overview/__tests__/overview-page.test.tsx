/**
 * @file Markup tests for the owner dashboard: identity, quick-action rail, activity feed,
 * welcome splash, and absence of raw identifiers (ODX-01..ODX-06).
 */

import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AuthContext, type AuthState, type AuthenticatedSession } from '@repo/ui/auth/auth';
import type { ApiClient } from '@repo/ui/api/http';
import { TenantProvider } from '../../context/TenantContext';
import { BusinessAdminLayout } from '../../layout/BusinessAdminLayout';
import { BusinessOverviewPage } from '../BusinessOverviewPage';
import { BusinessMark } from '../components/BusinessMark';
import { DashboardHeader } from '../components/DashboardHeader';
import { QuickActionRail } from '../components/QuickActionRail';
import { ActivityList } from '../components/RecentActivityFeed';
import { WelcomeSplashView } from '../components/WelcomeSplash';
import { getQuickActions } from '../quick-actions';
import { CLIENT_PERMISSIONS } from '../../permissions';
import type { BusinessActivityRecord } from '../../types';

const TENANT_ID = 'c5b1e053-b3a8-46c0-8b47-3018077150bc';
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i;

const ownerSession: AuthenticatedSession = {
  userId: 'user-owner-1',
  email: 'owner@bakery.ng',
  displayName: 'Adeyemi Adejumo',
  role: 'OWNER',
  tenantId: TENANT_ID,
  tenantName: 'Grand Flourish Bakery',
  tenantLogoUrl: null,
  branchId: '',
  branchName: '',
  department: null,
  expiresAt: Date.now() + 3600_000,
  accountStatus: 'ACTIVE',
  subscriptionStatus: 'UNKNOWN',
  enabledModules: [],
  planModules: [],
  permissions: Object.values(CLIENT_PERMISSIONS),
};

function authState(session: AuthenticatedSession | null): AuthState {
  return {
    status: 'ready',
    session,
    client: null,
    refresh: vi.fn(async () => undefined),
    signIn: vi.fn(),
    signOut: vi.fn(async () => undefined),
  };
}

function renderDashboard(session: AuthenticatedSession) {
  const api: ApiClient = { request: vi.fn(async () => []) };
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/business/dashboard']}>
      <AuthContext.Provider value={authState(session)}>
        <TenantProvider api={api}>
          <BusinessAdminLayout>
            <BusinessOverviewPage />
          </BusinessAdminLayout>
        </TenantProvider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

const activity = (overrides: Partial<BusinessActivityRecord> = {}): BusinessActivityRecord => ({
  id: 'evt-1',
  businessId: TENANT_ID,
  action: 'tenant:onboard',
  subjectType: 'tenant',
  summary: {},
  actorName: null,
  timestamp: '2026-12-07T15:13:55.899Z',
  ...overrides,
});

describe('Owner dashboard identity (ODX-01, ODX-02)', () => {
  it('TEST-ODX-UI-HDR-001: renders the business name as a focusable h1', () => {
    const html = renderDashboard(ownerSession);
    expect(html).toMatch(
      /<h1[^>]*id="dashboard-heading"[^>]*tabindex="-1"[^>]*>[^<]*Grand Flourish Bakery/
    );
  });

  it('TEST-ODX-UI-HDR-002 / TEST-ODX-INT-001: shows no tenant identifier in header, topbar, or sidebar', () => {
    const html = renderDashboard(ownerSession);
    expect(html).not.toContain(TENANT_ID);
    expect(html).not.toContain(TENANT_ID.slice(0, 8));
    expect(html).not.toContain('Tenant ID');
    expect(html).not.toMatch(UUID_PATTERN);
    expect(html.match(/Grand Flourish Bakery/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('TEST-ODX-UI-HDR-003: uses a neutral placeholder when the name is unknown', () => {
    const html = renderDashboard({ ...ownerSession, tenantName: null });
    expect(html).toContain('Your business');
    expect(html).not.toMatch(/Tenant [0-9a-f]{8}/);
  });

  it('TEST-ODX-UI-HDR-005: removes the developer-facing sync status pill', () => {
    const html = renderDashboard(ownerSession);
    expect(html).not.toContain('Structure synced with live tenant API');
  });

  it('shows the role in plain words', () => {
    const html = renderToStaticMarkup(
      <DashboardHeader businessName="Grand Flourish Bakery" roleLabel="Owner" />
    );
    expect(html).toContain('Owner');
  });

  it('TEST-ODX-UI-LOGO-001: renders the logo with alt text and fixed dimensions', () => {
    const html = renderToStaticMarkup(
      <BusinessMark
        name="Grand Flourish Bakery"
        logoUrl="https://cdn.example.com/logo.png"
        size="md"
      />
    );
    expect(html).toContain('alt="Grand Flourish Bakery logo"');
    expect(html).toContain('src="https://cdn.example.com/logo.png"');
    expect(html).toMatch(/width="40"/);
    expect(html).toMatch(/height="40"/);
  });

  it('TEST-ODX-UI-LOGO-002: renders a monogram when there is no logo', () => {
    const html = renderToStaticMarkup(<BusinessMark name="Grand Flourish Bakery" size="md" />);
    expect(html).toContain('GF');
    expect(html).not.toContain('<img');
  });
});

describe('Quick-action rail (ODX-04)', () => {
  const all = Object.values(CLIENT_PERMISSIONS);

  it('TEST-ODX-UI-RAIL-001: renders icon-only links with accessible names and tooltips', () => {
    const actions = getQuickActions({ permissions: all, isMultiBranchSupported: false });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <QuickActionRail actions={actions} orientation="vertical" />
      </MemoryRouter>
    );
    expect(html.match(/<a /g)).toHaveLength(4);
    for (const label of ['Add department', 'Invite staff', 'Schedule shift', 'Business profile']) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html.match(/role="tooltip"/g)).toHaveLength(4);
    expect(html).not.toContain('Onboard new workers');
  });

  it('TEST-ODX-UI-RAIL-002: filters actions by permission', () => {
    const actions = getQuickActions({
      permissions: [CLIENT_PERMISSIONS.STAFF_MANAGE],
      isMultiBranchSupported: true,
    });
    expect(actions.map((a) => a.label)).toEqual(['Invite staff']);
  });

  it('TEST-ODX-UI-RAIL-003: renders nothing when no action is permitted', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <QuickActionRail
          actions={getQuickActions({ permissions: [], isMultiBranchSupported: true })}
          orientation="vertical"
        />
      </MemoryRouter>
    );
    expect(html).toBe('');
  });

  it('TEST-ODX-UI-RAIL-004: offers Add branch only on multi-branch plans', () => {
    expect(
      getQuickActions({ permissions: all, isMultiBranchSupported: true }).map((a) => a.id)
    ).toEqual(['departments', 'staff', 'shifts', 'branches']);
    expect(
      getQuickActions({ permissions: all, isMultiBranchSupported: false }).map((a) => a.id)
    ).toEqual(['departments', 'staff', 'shifts', 'profile']);
    expect(
      getQuickActions({
        permissions: [CLIENT_PERMISSIONS.BRANCHES_MANAGE],
        isMultiBranchSupported: false,
      })
    ).toEqual([]);
  });

  it('TEST-ODX-UI-RAIL-005: removes the old full-width quick actions band', () => {
    const html = renderDashboard(ownerSession);
    expect(html).not.toContain('Frequently performed bakery workspace operations');
    expect(html).not.toContain('>Quick Actions<');
    expect(html).toContain('aria-label="Invite staff"');
  });
});

describe('Recent activity (ODX-05)', () => {
  const now = new Date('2026-12-07T17:13:55.899Z');

  it('TEST-ODX-UI-FEED-001: shows plain sentences, not raw keys', () => {
    const html = renderToStaticMarkup(
      <ActivityList records={[activity()]} businessName="Grand Flourish Bakery" now={now} />
    );
    expect(html).toContain('Grand Flourish Bakery was set up on Cadence');
    expect(html).not.toContain('tenant:onboard');
    expect(html).not.toContain('on tenant');
    expect(html).not.toContain('Actor:');
    expect(html).not.toContain('System');
  });

  it('TEST-ODX-UI-FEED-002: renders a time element with relative label and full date', () => {
    const html = renderToStaticMarkup(
      <ActivityList records={[activity()]} businessName="Grand Flourish Bakery" now={now} />
    );
    expect(html).toMatch(/<time[^>]*datetime="2026-12-07T15:13:55.899Z"[^>]*title="[^"]+"/i);
    expect(html).toContain('2 hours ago');
  });

  it('limits the dashboard list to five rows', () => {
    const records = Array.from({ length: 8 }, (_, i) => activity({ id: `evt-${i}` }));
    const html = renderToStaticMarkup(
      <ActivityList records={records} businessName="Grand Flourish Bakery" now={now} limit={5} />
    );
    expect(html.match(/<time/g)).toHaveLength(5);
  });
});

describe('Welcome splash (ODX-03)', () => {
  const props = {
    businessName: 'Grand Flourish Bakery',
    onSkip: () => undefined,
    onFadeEnd: () => undefined,
  };

  it('TEST-ODX-UI-SPL-001/002: shows the mark first, then the business name and what is happening', () => {
    const html = renderToStaticMarkup(<WelcomeSplashView {...props} phase="visible" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('Opening your workspace…');
    expect(html.indexOf('GF')).toBeGreaterThan(-1);
    expect(html.indexOf('GF')).toBeLessThan(html.indexOf('Grand Flourish Bakery'));
    expect(html.indexOf('Grand Flourish Bakery')).toBeLessThan(html.indexOf('<b>Cadence</b>'));
  });

  it('TEST-ODX-UI-SPL-003: fades with an opacity transition that respects reduced motion', () => {
    const visible = renderToStaticMarkup(<WelcomeSplashView {...props} phase="visible" />);
    const leaving = renderToStaticMarkup(<WelcomeSplashView {...props} phase="leaving" />);
    for (const cls of ['transition-opacity', 'duration-500', 'motion-reduce:transition-none']) {
      expect(visible).toContain(cls);
    }
    expect(visible).toContain('opacity-100');
    expect(leaving).toContain('opacity-0');
  });

  it('shows the logo inside the splash when available', () => {
    const html = renderToStaticMarkup(
      <WelcomeSplashView {...props} phase="visible" logoUrl="https://cdn.example.com/logo.png" />
    );
    // The name is written beside it, so the picture itself stays silent.
    expect(html).toContain('src="https://cdn.example.com/logo.png"');
    expect(html).toContain('Grand Flourish Bakery');
  });

  it('TEST-ODX-UI-SPL-007: renders no splash during server render or before the session resolves', () => {
    const html = renderDashboard(ownerSession);
    expect(html).not.toContain('welcome-splash');
    expect(html).not.toContain('Opening your workspace');
  });
});
