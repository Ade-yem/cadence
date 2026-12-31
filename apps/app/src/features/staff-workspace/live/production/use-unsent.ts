/** @file The batches still in Production, latest first. */
import { parseBatch } from '../../../api/operations';
import { can, usePagedList, type LiveContext } from '../kit-hooks';

const NOT_SENT = { stage: 'NOT_SENT' };

export const useUnsent = (context: LiveContext, enabled = true) =>
  usePagedList(context, '/api/v1/production/batches', parseBatch, {
    pageSize: 5,
    params: NOT_SENT,
    enabled: enabled && can(context.session, 'production:read'),
  });
