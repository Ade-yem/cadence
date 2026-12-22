/**
 * @file Renders an API-backed workspace page once the caller's permissions allow it.
 */
import React, { useMemo } from 'react';
import type { ApiClient } from '@repo/ui/api/http';
import { scopeFor, type ReferenceData } from '../../api/reference-data';
import type { StaffSession } from '@repo/ui/auth/auth';
import { StaffHeading } from '../StaffPages';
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
    return (
      <StaffHeading
        title="Access denied"
        description="Your assigned permissions do not allow this page."
      />
    );
  return page.render(context, data, params);
}
