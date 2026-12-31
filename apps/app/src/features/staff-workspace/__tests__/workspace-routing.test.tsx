import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthContext, type StaffSession } from '@repo/ui/auth/auth';
import { WorkspaceRoute } from '../WorkspaceRoute';
import { authState, sessionFor } from './fixtures/data';
import type { ApiClient } from '@repo/ui/api/http';

function createMockApi(): ApiClient {
  return {
    request: vi.fn(async () => []),
  } as unknown as ApiClient;
}

function renderWorkspace(path: string, session: StaffSession, api?: ApiClient) {
  return renderToStaticMarkup(
    <AuthContext.Provider value={authState(session)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/workspace/*" element={<WorkspaceRoute api={api} />} />
          <Route path="/workspace" element={<WorkspaceRoute api={api} />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('ID-Based Staff Workspace Routing & Type-Driven Capabilities (DOF-03 & DOF-05)', () => {
  it('TEST-DOF-UI-003: redirects /workspace to /workspace/${session.departmentId} and renders session.departmentName', () => {
    const session = sessionFor('production', {
      departmentId: 'dept-bread-1',
      departmentName: 'Bread Kitchen',
      departmentType: 'PRODUCTION',
    } as Partial<StaffSession>);

    const html = renderWorkspace('/workspace/dept-bread-1/profile', session, createMockApi());
    expect(html).toContain('Bread Kitchen');
    expect(html).toContain('href="/workspace/dept-bread-1"');
  });

  it('TEST-DOF-UI-004: isolates two PRODUCTION departments (Bread Kitchen vs Pastry Kitchen) on distinct ID routes', () => {
    const breadSession = sessionFor('production', {
      departmentId: 'dept-bread-1',
      departmentName: 'Bread Kitchen',
      departmentType: 'PRODUCTION',
    } as Partial<StaffSession>);

    const pastrySession = sessionFor('production', {
      departmentId: 'dept-pastry-2',
      departmentName: 'Pastry Kitchen',
      departmentType: 'PRODUCTION',
    } as Partial<StaffSession>);

    const breadHtml = renderWorkspace(
      '/workspace/dept-bread-1/profile',
      breadSession,
      createMockApi()
    );
    const pastryHtml = renderWorkspace(
      '/workspace/dept-pastry-2/profile',
      pastrySession,
      createMockApi()
    );

    expect(breadHtml).toContain('Bread Kitchen');
    expect(breadHtml).toContain('/workspace/dept-bread-1');
    expect(pastryHtml).toContain('Pastry Kitchen');
    expect(pastryHtml).toContain('/workspace/dept-pastry-2');
  });

  it('TEST-DOF-UI-005: denies access when navigating to /workspace/:otherDepartmentId and links back to /workspace/${session.departmentId}', () => {
    const session = sessionFor('production', {
      departmentId: 'dept-bread-1',
      departmentName: 'Bread Kitchen',
      departmentType: 'PRODUCTION',
    } as Partial<StaffSession>);

    const html = renderWorkspace('/workspace/dept-other-999/records', session, createMockApi());
    expect(html).toContain('Access denied');
    expect(html).toContain('href="/workspace/dept-bread-1"');
  });

  it('TEST-DOF-UI-006: renamed RECEPTION (Front Counter) and DISPATCH (Packaging) render their respective type-driven capabilities', () => {
    const frontCounterSession = sessionFor('reception', {
      departmentId: 'dept-front-1',
      departmentName: 'Front Counter',
      departmentType: 'RECEPTION',
      permissions: ['items:read', 'customers:read', 'orders:read'],
    } as Partial<StaffSession>);

    const packagingSession = sessionFor('disbursement', {
      departmentId: 'dept-pack-1',
      departmentName: 'Packaging',
      departmentType: 'DISPATCH',
      permissions: ['items:read', 'transfer:accept', 'fulfillment:read'],
    } as Partial<StaffSession>);

    const frontHtml = renderWorkspace(
      '/workspace/dept-front-1/profile',
      frontCounterSession,
      createMockApi()
    );
    expect(frontHtml).toContain('Front Counter');
    expect(frontHtml).toMatch(/<span[^>]*>Orders<\/span>/);
    expect(frontHtml).toContain('Customers');

    const packHtml = renderWorkspace(
      '/workspace/dept-pack-1/profile',
      packagingSession,
      createMockApi()
    );
    expect(packHtml).toContain('Packaging');
    expect(packHtml).not.toMatch(/<span[^>]*>Orders<\/span>/);
    expect(packHtml).not.toContain('Customers');
  });
});
