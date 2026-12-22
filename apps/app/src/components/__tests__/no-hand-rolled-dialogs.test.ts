/**
 * @file TEST-MOD-MIG-001: every dialog is the shared Modal. A new hand-rolled dialog fails here.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = join(process.cwd(), '..');
const MARKERS = /aria-modal|<dialog|fixed inset-0/;

/** Not modals: mobile navigation drawers and the full-screen welcome splash. */
const NOT_MODALS = new Set([
  'admin/src/components/layout/AuthenticatedSidebar.tsx',
  'admin/src/features/platform-admin/AdminSidebar.tsx',
  'app/src/components/layout/AuthenticatedSidebar.tsx',
  'app/src/features/client-admin/layout/BusinessAdminSidebar.tsx',
  'app/src/features/client-admin/overview/components/WelcomeSplash.tsx',
  'marketing/src/components/layout/Navbar.tsx',
]);

/** Staff-workspace dialogs, migrated in phase 6 once the staff pages are reviewed. Shrink only. */
const PENDING_STAFF_MIGRATION = new Set([
  'app/src/features/api/DirectoryDialog.tsx',
  'app/src/features/staff-workspace/BatchDraftDialog.tsx',
  'app/src/features/staff-workspace/live/ConfirmPanel.tsx',
  'app/src/features/staff-workspace/live/kit.tsx',
  'app/src/features/staff-workspace/procurement/AddSupplierDialog.tsx',
  'app/src/features/staff-workspace/procurement/CreatePoDialog.tsx',
  'app/src/features/staff-workspace/procurement/ReceivePoDialog.tsx',
  'app/src/features/staff-workspace/reception/OrderDetail.tsx',
  'app/src/features/staff-workspace/reception/PaymentDialog.tsx',
]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'node_modules' || name === '__tests__' ? [] : sources(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

it('TEST-MOD-MIG-001 no hand-rolled dialog outside @repo/ui', () => {
  const offenders = ['app', 'admin', 'marketing']
    .flatMap((app) => sources(join(ROOT, app, 'src')))
    .filter((file) => MARKERS.test(readFileSync(file, 'utf8')))
    .map((file) => relative(ROOT, file))
    .filter((file) => !NOT_MODALS.has(file) && !PENDING_STAFF_MIGRATION.has(file));
  expect(offenders, `Use @repo/ui/component/Modal instead of: ${offenders.join(', ')}`).toEqual([]);
});

it('TEST-MOD-MIG-001 the pending list only names files that still need migrating', () => {
  const stale = [...PENDING_STAFF_MIGRATION].filter(
    (file) => !MARKERS.test(readFileSync(join(ROOT, file), 'utf8'))
  );
  expect(stale, `Remove migrated files from PENDING_STAFF_MIGRATION: ${stale.join(', ')}`).toEqual(
    []
  );
});
