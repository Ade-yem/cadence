/**
 * @file Renders an API-backed workspace page once the caller's permissions allow it.
 */
import React, { useMemo } from 'react';
import type { ApiClient } from '@repo/ui/api/http';
import { PageHeader } from '@repo/ui/kit';
import { scopeFor, type ReferenceData } from '../../api/reference-data';
import type { StaffSession } from '@repo/ui/auth/auth';
import { can } from './kit-hooks';
import type { OperationalPage } from './operational-registry';

export function OperationalContent({
  page,
  api,
  session,
  data,
  params = {},
  refreshData,
}: {
  page: OperationalPage;
  api: ApiClient;
  session: StaffSession;
  data: ReferenceData;
  params?: Record<string, string>;
  refreshData?: () => void;
}): React.ReactElement {
  const context = useMemo(
    () => ({ api, session, scope: scopeFor(session), refreshData }),
    [api, session, refreshData]
  );
  if (!page.permissions.some((permission) => can(session, permission)))
    return <PageHeader title="Access denied" description="Ask the owner if you need this page." />;
  return page.render(context, data, params);
}
