/**
 * @file Unit tests for BusinessAdminSidebar and BusinessAdminLayout branding, height, and browser title.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { LayoutNavGroup } from '../../../components/layout/types';

vi.mock('../context/tenant-context', () => ({
  useTenant: () => ({
    business: {
      id: 'tenant-1',
      name: 'Adeh Labs',
      slug: 'adeh-labs',
    },
    subscription: {
      planName: 'Growth',
      tier: 'PRO',
      isMultiBranchSupported: true,
      maxBranches: 5,
      enabledModules: ['inventory'],
    },
    actor: {
      id: 'user-owner-1',
      fullName: 'Adeyemi Adejumo',
      email: 'adeyemi@adehlabs.com',
      designation: 'OWNER',
      permissions: ['overview:view'],
    },
    authStatus: 'ready',
    businessId: 'tenant-1',
  }),
}));

import { BusinessAdminSidebar } from '../layout/BusinessAdminSidebar';
import { applyDocumentTitle, getBusinessDisplayName } from '../business-identity';

const SAMPLE_GROUPS: LayoutNavGroup[] = [
  {
    groupTitle: 'Workspace',
    items: [
      {
        label: 'Overview',
        path: '/business/dashboard',
        icon: 'LayoutDashboard',
        end: true,
      },
    ],
  },
];

describe('BusinessAdminSidebar', () => {
  it('uses the official Cadence logo when expanded, matches h-20 header height, and avoids uppercase styling', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <BusinessAdminSidebar
          groups={SAMPLE_GROUPS}
          isCollapsed={false}
          onToggleCollapse={() => {}}
          mobileOpen={false}
          onCloseMobile={() => {}}
        />
      </MemoryRouter>
    );

    expect(html).toContain('h-20');
    expect(html).toContain('alt="Cadence"');
    expect(html).not.toContain('CADENCE');
    expect(html).not.toContain('uppercase');
    expect(html).toContain('Pro');
  });

  it('uses the Cadence mark icon when collapsed', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <BusinessAdminSidebar
          groups={SAMPLE_GROUPS}
          isCollapsed={true}
          onToggleCollapse={() => {}}
          mobileOpen={false}
          onCloseMobile={() => {}}
        />
      </MemoryRouter>
    );

    expect(html).toContain('alt="Cadence"');
    expect(html).not.toContain('CADENCE');
  });
});

describe('Business dashboard browser title', () => {
  let originalTitle: string;

  beforeEach(() => {
    originalTitle = 'Cadence';
  });

  afterEach(() => {
    // no-op
  });

  it('formats the browser title as "<Business Name> Dashboard"', () => {
    const doc = { title: originalTitle };
    const businessName = getBusinessDisplayName({ name: 'Adeh Labs' });
    const restore = applyDocumentTitle(doc, `${businessName} Dashboard`);

    expect(doc.title).toBe('Adeh Labs Dashboard');
    restore();
    expect(doc.title).toBe('Cadence');
  });
});
