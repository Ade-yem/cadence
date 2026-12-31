/** @file The staff workspace: loads what every page shares, then shows the page for the address. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { PERMISSION_KEYS, type DepartmentType } from '@repo/shared';
import { useAuth, type Department, type StaffSession } from '@repo/ui/auth/auth';
import type { ApiClient } from '@repo/ui/api/http';
import { Button, ButtonLink, EmptyMessage, PageHeader, Panel } from '@repo/ui/kit';
import { StaffShell } from '../staff-workspace/StaffShell';
import { ProfilePage } from '../staff-workspace/live/ProfilePage';
import { DispatchOverview } from '../staff-workspace/live/dispatch/OverviewPage';
import { can, type LiveContext } from '../staff-workspace/live/kit-hooks';
import { ManagerOverview } from '../staff-workspace/live/manager/OverviewPage';
import { OperationalContent } from '../staff-workspace/live/operational-pages';
import {
  matchOperationalPage,
  OPERATIONAL_PAGES,
} from '../staff-workspace/live/operational-registry';
import { ProductionOverview } from '../staff-workspace/live/production/OverviewPage';
import { CataloguePage } from '../staff-workspace/live/reception/CataloguePage';
import { OverviewPage } from '../staff-workspace/live/reception/OverviewPage';
import { loadReferenceData, scopeFor, type ReferenceData } from './reference-data';

const TYPE_OF: Record<Department, DepartmentType> = {
  production: 'PRODUCTION',
  reception: 'RECEPTION',
  disbursement: 'DISPATCH',
  procurement: 'STORE',
};
const LABELS: Record<DepartmentType, string> = {
  PRODUCTION: 'Production',
  RECEPTION: 'Reception',
  DISPATCH: 'Dispatch',
  STORE: 'Manager',
  MANAGER: 'Manager',
};

function Overview({ context, data }: { context: LiveContext; data: ReferenceData }) {
  switch (context.session.department) {
    case 'disbursement':
      return <DispatchOverview context={context} />;
    case 'reception':
      return <OverviewPage context={context} items={data.items ?? []} />;
    case 'production':
      return <ProductionOverview context={context} />;
    default:
      return <ManagerOverview context={context} />;
  }
}

export function LiveWorkspace({ api, session }: { api: ApiClient; session: StaffSession }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  const departmentId = session.departmentId ?? session.department;
  const type = session.departmentType ?? TYPE_OF[session.department];
  const base = `/workspace/${departmentId}`;
  const page = pathname.slice(base.length).replace(/\/$/, '');
  const [loaded, setLoaded] = useState<{ data: ReferenceData | null; error: string }>({
    data: null,
    error: '',
  });
  const [attempt, setAttempt] = useState(0);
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
            error: error instanceof Error ? error.message : 'Your records could not be loaded.',
          });
      });
    return () => controller.abort();
  }, [api, session, attempt]);
  /** Re-fetches in the background; the page the user is on stays mounted. */
  const refresh = useCallback(() => setAttempt((a) => a + 1), []);
  if (pathname === '/workspace' || pathname === '/workspace/')
    return <Navigate to={base} replace />;
  if (pathname !== base && !pathname.startsWith(`${base}/`))
    return (
      <main className="cd-page">
        <PageHeader title="Access denied" />
        <Panel>
          <EmptyMessage
            title="This address is outside your workspace"
            action={<ButtonLink to={base}>Return to your workspace</ButtonLink>}
          />
        </Panel>
      </main>
    );

  // Tenants created before the rename still carry the department name "Store".
  const department =
    type === 'STORE' && (!session.departmentName || session.departmentName === 'Store')
      ? LABELS.STORE
      : (session.departmentName ?? LABELS[type]);
  // Reception looks prices up here. Production sees its materials on the overview, and Dispatch its
  // products under Stock.
  const looksUp = type === 'RECEPTION';
  const links = [
    { path: base, label: 'Overview' },
    ...OPERATIONAL_PAGES[type]
      .filter((p) => p.label && p.permissions.some((permission) => can(session, permission)))
      .map((p) => ({ path: `${base}${p.path}`, label: p.label! })),
    ...(looksUp && can(session, PERMISSION_KEYS.ITEMS_READ)
      ? [{ path: `${base}/catalogue`, label: 'Catalogue' }]
      : []),
  ];
  const match = matchOperationalPage(type, page);
  const catalogue = page === '/catalogue' && looksUp;

  let content;
  if (page === '/profile')
    content = (
      <ProfilePage
        session={session}
        department={department}
        onChangeWorkspace={() => {
          auth.client?.clearWorkspace?.();
          void auth.refresh();
        }}
      />
    );
  else if (page && !match && !catalogue)
    content = (
      <>
        <PageHeader title="Page not found" />
        <Panel>
          <EmptyMessage
            title="There is no page at this address"
            action={<ButtonLink to={base}>Go to your overview</ButtonLink>}
          />
        </Panel>
      </>
    );
  else if (catalogue && !can(session, PERMISSION_KEYS.ITEMS_READ))
    content = (
      <PageHeader title="Access denied" description="Ask the owner if you need this page." />
    );
  else if (loaded.error)
    content = (
      <>
        <PageHeader title="Couldn’t load your workspace" />
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Your records did not load"
              action={
                <>
                  <Button
                    tone="primary"
                    onClick={() => {
                      setLoaded({ data: null, error: '' });
                      refresh();
                    }}
                  >
                    Try again
                  </Button>
                  {loaded.error.includes('sign in') && <Link to="/login">Sign in</Link>}
                </>
              }
            >
              {loaded.error}
            </EmptyMessage>
          </div>
        </Panel>
      </>
    );
  else if (!loaded.data)
    content = (
      <>
        <PageHeader title="Loading your workspace" />
        <p role="status">Please wait…</p>
      </>
    );
  else if (match)
    content = (
      <OperationalContent
        page={match.page}
        api={api}
        session={session}
        data={loaded.data}
        params={match.params}
        refreshData={refresh}
      />
    );
  else
    content = (
      <WithContext api={api} session={session} refreshData={refresh}>
        {(context) =>
          catalogue ? (
            <CataloguePage context={context} items={loaded.data!.items ?? []} />
          ) : (
            <Overview context={context} data={loaded.data!} />
          )
        }
      </WithContext>
    );

  return (
    <StaffShell base={base} department={department} navigationLinks={links} showSyncLink={false}>
      {content}
    </StaffShell>
  );
}

/** Keeps one context while the workspace re-renders, so the pages do not reload their records. */
function WithContext({
  api,
  session,
  refreshData,
  children,
}: Omit<LiveContext, 'scope'> & { children: (context: LiveContext) => React.ReactElement }) {
  const context = useMemo(
    () => ({ api, session, scope: scopeFor(session), refreshData }),
    [api, session, refreshData]
  );
  return children(context);
}
