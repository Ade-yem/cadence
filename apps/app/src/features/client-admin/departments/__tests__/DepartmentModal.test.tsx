// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { DepartmentModal } from '../components/DepartmentModal';
import type { ClientBranch, ClientDepartment } from '../../types';

const branches: ClientBranch[] = [
  {
    id: 'branch-1',
    businessId: 'tenant-1',
    name: 'Main Branch',
    code: 'MAIN',
    address: '123 Baker St',
    contactEmail: 'main@bakery.test',
    contactPhone: '08000000000',
    timezone: 'Africa/Lagos',
    managerMembershipId: null,
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

afterEach(cleanup);

/** The modal renders in a portal on document.body, so read the markup from there. */
const renderToStaticMarkup = (element: React.ReactElement) => {
  render(element);
  return document.body.innerHTML;
};

describe('DepartmentModal (DOF-02)', () => {
  it('TEST-DOF-UI-001: renders all 4 DEPARTMENT_TYPES with required selection on create', () => {
    const html = renderToStaticMarkup(
      <DepartmentModal
        isOpen
        department={null}
        branches={branches}
        onClose={vi.fn()}
        onSave={vi.fn(async () => ({ success: true }))}
      />
    );

    expect(html).toContain('RECEPTION');
    expect(html).toContain('PRODUCTION');
    expect(html).toContain('DISPATCH');
    expect(html).toContain('STORE');
    expect(html).toContain('aria-required="true"');
  });

  it('TEST-DOF-UI-002: pre-populates department.type when editing an existing department', () => {
    const existingDepartment: ClientDepartment & { type?: string } = {
      id: 'dept-1',
      businessId: 'tenant-1',
      branchId: 'branch-1',
      name: 'Bread Kitchen',
      code: 'BREAD',
      type: 'PRODUCTION',
      description: 'Primary bread oven floor',
      status: 'active',
      staffCount: 4,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const html = renderToStaticMarkup(
      <DepartmentModal
        isOpen
        department={existingDepartment}
        branches={branches}
        onClose={vi.fn()}
        onSave={vi.fn(async () => ({ success: true }))}
      />
    );

    expect(html).toContain('PRODUCTION');
    const selected = Array.from(document.querySelectorAll('select')).find((el) =>
      Array.from(el.options).some((o) => o.value === 'PRODUCTION')
    );
    expect(selected?.value).toBe('PRODUCTION');
  });
});
