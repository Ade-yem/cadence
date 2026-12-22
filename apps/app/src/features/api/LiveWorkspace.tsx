import { DispatchOverview } from '../staff-workspace/live/DispatchOverview';
import { OverviewPage } from '../staff-workspace/live/reception/OverviewPage';
import { CataloguePage } from '../staff-workspace/live/reception/CataloguePage';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, Navigate } from 'react-router';
import { PERMISSION_KEYS, type DepartmentType } from '@repo/shared';
import { useAuth, type Department, type StaffSession } from '@repo/ui/auth/auth';
import { StaffShell } from '../staff-workspace/StaffShell';
import { StaffHeading } from '../staff-workspace/StaffPages';
import { DirectoryDialog } from './DirectoryDialog';
import { loadReferenceData, scopeFor, type ReferenceData } from './reference-data';
import { type ApiClient } from '@repo/ui/api/http';
import { CustomerDirectory } from './ReferenceDirectories';
import { CatalogueLive, ProfileLive, SuppliersLive } from '../staff-workspace/live/DirectoryLive';
import { OperationalContent } from '../staff-workspace/live/operational-pages';
import {
  matchOperationalPage,
  OPERATIONAL_PAGES,
} from '../staff-workspace/live/operational-registry';
import { WorkspaceOverview } from '../staff-workspace/live/WorkspaceOverview';
import '../staff-workspace/live/overview.css';
import '../staff-workspace/live/pages.css';
import './api.css';

function resolveDepartmentType(
  departmentType: DepartmentType | undefined,
  legacyDepartment: Department
): DepartmentType {
  if (departmentType) return departmentType;
  const fallback: Record<Department, DepartmentType> = {
    production: 'PRODUCTION',
    reception: 'RECEPTION',
    disbursement: 'DISPATCH',
    procurement: 'STORE',
  };
  return fallback[legacyDepartment];
}

export function LiveWorkspace({ api, session }: { api: ApiClient; session: StaffSession }) {
  const auth = useAuth(),
    { pathname } = useLocation(),
    departmentId = session.departmentId ?? session.department,
    departmentType = resolveDepartmentType(session.departmentType, session.department),
    base = `/workspace/${departmentId}`;
  const page = pathname.slice(base.length).replace(/\/$/, '');
  const [loaded, setLoaded] = useState<{ data: ReferenceData | null; error: string }>({
    data: null,
    error: '',
  });
  const [attempt, setAttempt] = useState(0),
    [dialog, setDialog] = useState<'supplier' | 'customer' | null>(null),
    [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void loadReferenceData(api, session, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setLoaded({ data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setLoaded({
            data: null,
            error:
              error instanceof Error ? error.message : 'Workspace records could not be loaded.',
          });
      });
    return () => controller.abort();
  }, [api, session, attempt]);
  /** Re-fetches in the background; the page the user is on stays mounted. */
  const refresh = useCallback(() => setAttempt((a) => a + 1), []);
  const reload = () => {
    setLoaded({ data: null, error: '' });
    setAttempt((a) => a + 1);
  };
  if (pathname === '/workspace' || pathname === '/workspace/')
    return <Navigate to={base} replace />;
  if (pathname !== base && !pathname.startsWith(`${base}/`))
    return (
      <section className="sw-root sw-session">
        <h1>Access denied</h1>
        <p>This URL is outside your selected workspace.</p>
        <Link className="sw-primary" to={base}>
          Return to workspace
        </Link>
      </section>
    );
  const can = (permission: string) => session.permissions.includes(permission);
  const labels: Record<DepartmentType, string> = {
    PRODUCTION: 'Production',
    RECEPTION: 'Reception',
    DISPATCH: 'Dispatch',
    STORE: 'Manager workspace',
  };
  // Tenants created before the rename still carry the department name "Store".
  const departmentLabel =
    departmentType === 'STORE' && (!session.departmentName || session.departmentName === 'Store')
      ? labels.STORE
      : (session.departmentName ?? labels[departmentType]);
  const match = matchOperationalPage(departmentType, page);
  const operational = match?.page;
  const operationalLinks = OPERATIONAL_PAGES[departmentType]
    .filter((p) => p.label && p.permissions.some(can))
    .map((p) => ({ path: `${base}${p.path}`, label: p.label! }));
  const staticLinks = (
    [
      { path: base, label: 'Overview' },
      {
        path: `${base}/catalogue`,
        label:
          departmentType === 'PRODUCTION' || departmentType === 'STORE'
            ? 'Material catalogue'
            : 'Product catalogue',
        permission: PERMISSION_KEYS.ITEMS_READ,
      },
      ...(departmentType === 'STORE'
        ? [
            {
              path: `${base}/suppliers`,
              label: 'Suppliers',
              permission: PERMISSION_KEYS.SUPPLIERS_READ,
            },
          ]
        : departmentType === 'RECEPTION'
          ? [
              {
                path: `${base}/customers`,
                label: 'Customers',
                permission: PERMISSION_KEYS.CUSTOMERS_READ,
              },
            ]
          : []),
      { path: `${base}/profile`, label: 'My profile' },
    ] as { path: string; label: string; permission?: string }[]
  )
    .filter((link) => !link.permission || can(link.permission))
    .filter(
      (link) => !OPERATIONAL_PAGES[departmentType].some((p) => `${base}${p.path}` === link.path)
    );
  const links = [staticLinks[0]!, ...operationalLinks, ...staticLinks.slice(1)];
  let content;
  if (operational && loaded.data)
    content = (
      <OperationalContent
        page={operational}
        api={api}
        session={session}
        data={loaded.data}
        params={match?.params}
        refreshData={refresh}
      />
    );
  else if (page === '/profile')
    content = (
      <ProfileLive
        displayName={session.displayName}
        email={session.email}
        role={session.role}
        branchName={session.branchName}
        departmentLabel={departmentLabel}
        onChangeWorkspace={() => {
          auth.client?.clearWorkspace?.();
          void auth.refresh();
        }}
      />
    );
  else if (
    (page === '/suppliers' &&
      (departmentType !== 'STORE' || !can(PERMISSION_KEYS.SUPPLIERS_READ))) ||
    (page === '/customers' &&
      (departmentType !== 'RECEPTION' || !can(PERMISSION_KEYS.CUSTOMERS_READ))) ||
    (page === '/catalogue' && !can(PERMISSION_KEYS.ITEMS_READ))
  )
    content = (
      <StaffHeading
        title="Access denied"
        description="Your assigned permissions do not allow this page."
      />
    );
  else if (!operational && !['', '/catalogue', '/suppliers', '/customers'].includes(page))
    content = (
      <StaffHeading
        title="Page not found"
        description="This page is not available in your workspace."
      />
    );
  else if (!loaded.data)
    content = (
      <>
        <StaffHeading
          title={loaded.error ? 'Records unavailable' : 'Loading your workspace'}
          description={loaded.error || 'Loading your authorized records.'}
        />
        {loaded.error ? (
          <section className="sw-panel sw-detail">
            <p role="alert">{loaded.error}</p>
            <button className="sw-primary" onClick={reload}>
              Retry loading records
            </button>
            {loaded.error.includes('sign in') && (
              <Link className="sw-quiet" to="/login">
                Sign in
              </Link>
            )}
          </section>
        ) : (
          <p role="status">Please wait…</p>
        )}
      </>
    );
  else if (!page && session.department === 'disbursement')
    content = <DispatchOverview context={{ api, session, scope: scopeFor(session) }} />;
  else if (!page && session.department === 'reception')
    content = (
      <OverviewPage
        context={{ api, session, scope: scopeFor(session) }}
        currency={loaded.data.items?.find((i) => i.currency)?.currency ?? 'NGN'}
      />
    );
  else if (!page)
    content = (
      <WorkspaceOverview
        api={api}
        session={session}
        data={loaded.data}
        base={base}
        departmentLabel={departmentLabel}
        links={links}
      />
    );
  else if (page === '/suppliers')
    content = (
      <SuppliersLive
        context={{ api, session, scope: scopeFor(session) }}
        suppliers={loaded.data.suppliers ?? []}
        onAddSupplier={
          can(PERMISSION_KEYS.SUPPLIERS_MANAGE) ? () => setDialog('supplier') : undefined
        }
      />
    );
  else if (page === '/customers')
    content = (
      <CustomerDirectory
        source={loaded.data.customers ?? []}
        permissions={session.permissions}
        onAdd={() => setDialog('customer')}
      />
    );
  else if (session.department === 'reception')
    content = (
      <CataloguePage
        context={{ api, session, scope: scopeFor(session) }}
        items={loaded.data.items ?? []}
      />
    );
  else
    content = (
      <CatalogueLive
        context={{ api, session, scope: scopeFor(session) }}
        source={loaded.data.items ?? []}
        department={session.department}
      />
    );

  return (
    <StaffShell
      base={base}
      department={departmentLabel}
      navigationLinks={links}
      showSyncLink={false}
      dialog={
        dialog ? (
          <DirectoryDialog
            kind={dialog}
            api={api}
            session={session}
            onClose={() => setDialog(null)}
            onSaved={() => {
              setDialog(null);
              setNotice('Record saved.');
              reload();
            }}
          />
        ) : undefined
      }
    >
      {notice && (
        <p role="status" className="sw-callout">
          {notice}
        </p>
      )}
      {content}
      {['/catalogue', '/suppliers', '/customers'].includes(page) && loaded.data && (
        <button className="sw-quiet api-refresh" onClick={reload}>
          Refresh directory
        </button>
      )}
    </StaffShell>
  );
}
