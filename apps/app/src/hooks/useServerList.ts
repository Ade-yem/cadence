/**
 * @file Server-driven list state: page, size, debounced search and filters.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OffsetPage } from '@repo/shared';
import {
  classifyClientAdminError,
  getSafeClientAdminErrorMessage,
  type ListQuery,
} from '../features/client-admin/services/client-admin-api';

export type ServerListStatus = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized';

export interface UseServerListOptions<T> {
  fetchPage: (query: ListQuery & { type?: 'system' | 'custom' }) => Promise<OffsetPage<T>>;
  search: string;
  status?: string;
  type?: 'system' | 'custom';
  /** Bump to refetch after a mutation. */
  revision?: number;
  enabled?: boolean;
  initialPageSize?: number;
  debounceMs?: number;
  errorMessage: string;
}

/**
 * @description Loads one server page at a time. Filter changes return to page 1, stale responses are
 * ignored, and a page emptied by a deletion falls back to the last page.
 */
export function useServerList<T>({
  fetchPage,
  search,
  status,
  type,
  revision = 0,
  enabled = true,
  initialPageSize = 10,
  debounceMs = 300,
  errorMessage,
}: UseServerListOptions<T>) {
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), search ? debounceMs : 0);
    return () => clearTimeout(timer);
  }, [search, debounceMs]);

  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const filterKey = JSON.stringify([debounced, status, type, pageSize]);
  const [selected, setSelected] = useState({ key: filterKey, page: 1 });
  const page = selected.key === filterKey ? selected.page : 1;

  const [result, setResult] = useState<{
    /** The request this result answers; `null` until the first one settles. */
    key: string | null;
    data: OffsetPage<T> | null;
    status: ServerListStatus;
    error?: string;
  }>({
    key: null,
    data: null,
    status: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([page, pageSize, debounced, status, type, revision, attempt]);
  const request = useRef(0);
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  });

  useEffect(() => {
    if (!enabled) return;
    const current = ++request.current;
    fetchRef
      .current({ page, pageSize, search: debounced, status, type })
      .then((data) => {
        if (current !== request.current) return;
        if (data.page.totalRecords > 0 && page > data.page.totalPages) {
          setSelected({ key: filterKey, page: data.page.totalPages });
          return;
        }
        setResult({ key: requestKey, data, status: 'ready' });
      })
      .catch((error: unknown) => {
        if (current !== request.current) return;
        const kind = classifyClientAdminError(error);
        setResult({
          key: requestKey,
          data: null,
          status: kind === 'unauthorized' || kind === 'forbidden' ? kind : 'error',
          error: getSafeClientAdminErrorMessage(error, errorMessage),
        });
      });
    return () => {
      request.current += 1;
    };
  }, [
    enabled,
    page,
    pageSize,
    debounced,
    status,
    type,
    revision,
    attempt,
    filterKey,
    requestKey,
    errorMessage,
  ]);

  const setPage = useCallback(
    (next: number) => setSelected({ key: filterKey, page: Math.max(1, next) }),
    [filterKey]
  );
  const setPageSize = useCallback((size: number) => setPageSizeState(size), []);
  const reload = useCallback(async () => setAttempt((n) => n + 1), []);

  // Loading is derived: the newest request has not settled yet.
  const resultStatus: ServerListStatus =
    enabled && result.key !== requestKey ? 'loading' : result.status;

  return {
    rows: result.data?.data ?? [],
    /** Skeleton only before the first response; refetches keep the current rows. */
    status: resultStatus === 'loading' && result.data ? ('ready' as const) : resultStatus,
    busy: resultStatus === 'loading',
    error: result.error,
    page,
    pageSize,
    totalPages: result.data?.page.totalPages ?? 0,
    totalRecords: result.data?.page.totalRecords ?? 0,
    setPage,
    setPageSize,
    reload,
  };
}
