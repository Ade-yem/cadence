/**
 * @file Hooks and helpers shared by the API-backed workspace pages: exactly-once submission,
 * offline handling, local drafts and server lists.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { OffsetPage } from '@repo/shared';
import { parseKeysetPage, parseOffsetPage } from '@repo/ui/api/contracts';
import { ApiError, type ApiClient, type ApiScope } from '@repo/ui/api/http';
import { createKeyCache } from '../../api/idempotency';
import { fetchAllPages } from '@repo/ui/api/paging';
import type { StaffSession } from '@repo/ui/auth/auth';

export interface LiveContext {
  api: ApiClient;
  session: StaffSession;
  scope: ApiScope;
  /** Reloads the workspace's catalogue and directories in the background, e.g. after adding a customer. */
  refreshData?: () => void;
}

export const can = (session: StaffSession, permission: string) =>
  session.permissions.includes(permission);

/**
 * Checks whether the active department enables a capability.
 * Defaults to `true` when the session does not carry department capabilities
 * (e.g. owners or legacy sessions), while the server remains the authoritative check.
 */
export const hasCapability = (
  session: StaffSession & { departmentCapabilities?: readonly string[] },
  capability: string
) =>
  session.departmentCapabilities === undefined ||
  session.departmentCapabilities.includes(capability);

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
}

/** Form state kept on this device until the server confirms it. */
export function useDraft<T>(
  session: StaffSession,
  name: string,
  initial: () => T,
  isValid: (value: unknown) => value is T
) {
  const key = `cadence:draft:${session.tenantId}:${session.userId}:${session.departmentId}:${name}`;
  const [draft, setDraft] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      return isValid(stored) ? stored : initial();
    } catch {
      return initial();
    }
  });
  const dirty = useRef(false);
  const update = useCallback((next: React.SetStateAction<T>) => {
    dirty.current = true;
    setDraft(next);
  }, []);
  useEffect(() => {
    if (!dirty.current) return;
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      /* Storage may be unavailable; the form itself keeps the input. */
    }
  }, [draft, key]);
  const clear = useCallback(() => {
    dirty.current = false;
    setDraft(initial());
    try {
      localStorage.removeItem(key);
    } catch {
      /* Nothing to remove. */
    }
  }, [key, initial]);
  return [draft, update, clear] as const;
}

/**
 * One `Idempotency-Key` per distinct input: retrying after a lost response cannot post twice.
 */
export function useSubmit({ api, scope }: LiveContext) {
  const keys = useRef(createKeyCache());
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const submit = useCallback(
    async <T>(
      path: string,
      body: unknown,
      parse: (value: unknown) => T,
      method: 'POST' | 'PATCH' | 'DELETE' = 'POST'
    ): Promise<T | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setBusy(true);
      setError(null);
      setErrorCode(null);
      try {
        const response = await api.request(path, {
          method,
          scope,
          ...(body === undefined ? {} : { body }),
          // Repeating a change or a removal does no harm, so only new records need a key.
          ...(method === 'POST' ? { idempotencyKey: keys.current.keyFor([path, body]) } : {}),
        });
        const result = parse(response);
        keys.current.reset();
        return result;
      } catch (err) {
        setErrorCode(err instanceof ApiError ? err.code : null);
        setError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Could not save. Try again.'
        );
        return null;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [api, scope]
  );
  return { submit, busy, error, errorCode, setError };
}

/** Every row of a list endpoint, with reload. */
export function useList<T>(
  { api, scope }: Pick<LiveContext, 'api' | 'scope'>,
  path: string,
  parse: (row: unknown) => T,
  enabled = true
) {
  const [state, setState] = useState<{ rows: T[] | null; error: string | null }>({
    rows: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const parser = useRef(parse);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchAllPages(api, path, scope, parser.current, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setState({ rows, error: null });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setState({
            rows: null,
            error: err instanceof Error ? err.message : 'Could not load records.',
          });
      });
    return () => controller.abort();
  }, [api, scope, path, enabled, attempt]);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, reload };
}

function buildQuery(params: Record<string, string | string[] | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== '') search.append(key, item);
      }
    } else {
      search.set(key, String(value));
    }
  }
  return search.toString();
}

/** Server-paginated offset list with filter parameters and total count. */
export function usePagedList<T>(
  { api, scope }: Pick<LiveContext, 'api' | 'scope'>,
  path: string,
  parse: (row: unknown) => T,
  options: {
    page?: number;
    pageSize?: number;
    params?: Record<string, string | string[] | undefined>;
    enabled?: boolean;
  } = {}
) {
  const { page = 1, pageSize = 25, params, enabled = true } = options;
  const query = buildQuery({ ...params, page, pageSize });
  const [state, setState] = useState<{
    rows: T[] | null;
    pageInfo: OffsetPage<T>['page'] | null;
    error: string | null;
    forbidden?: boolean;
    loading: boolean;
  }>({ rows: null, pageInfo: null, error: null, loading: enabled });
  const [attempt, setAttempt] = useState(0);
  const parser = useRef(parse);

  useEffect(() => {
    if (!enabled) {
      setState({ rows: null, pageInfo: null, error: null, loading: false });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: null, forbidden: false }));
    api
      .request(`${path}?${query}`, { scope, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        const parsed = parseOffsetPage(response, parser.current);
        setState({ rows: parsed.data, pageInfo: parsed.page, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          rows: null,
          pageInfo: null,
          error: err instanceof Error ? err.message : 'Could not load records.',
          forbidden: err instanceof ApiError && err.status === 403,
          loading: false,
        });
      });
    return () => controller.abort();
  }, [api, scope, path, query, enabled, attempt]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, reload };
}

/** Keyset-paginated list with incremental "Load more" support. */
export function useKeysetList<T>(
  { api, scope }: Pick<LiveContext, 'api' | 'scope'>,
  path: string,
  parse: (row: unknown) => T,
  options: {
    limit?: number;
    params?: Record<string, string | string[] | undefined>;
    enabled?: boolean;
  } = {}
) {
  const { limit = 50, params, enabled = true } = options;
  const baseQuery = buildQuery({ ...params, limit });
  const [state, setState] = useState<{
    rows: T[] | null;
    nextCursor: string | null;
    error: string | null;
    forbidden?: boolean;
    loading: boolean;
    loadingMore: boolean;
  }>({ rows: null, nextCursor: null, error: null, loading: enabled, loadingMore: false });
  const [attempt, setAttempt] = useState(0);
  const parser = useRef(parse);

  useEffect(() => {
    if (!enabled) {
      setState({ rows: null, nextCursor: null, error: null, loading: false, loadingMore: false });
      return;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: null, forbidden: false }));
    api
      .request(`${path}?${baseQuery}`, { scope, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        const parsed = parseKeysetPage(response, parser.current);
        setState({
          rows: parsed.data,
          nextCursor: parsed.page.nextCursor,
          error: null,
          loading: false,
          loadingMore: false,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          rows: null,
          nextCursor: null,
          error: err instanceof Error ? err.message : 'Could not load records.',
          forbidden: err instanceof ApiError && err.status === 403,
          loading: false,
          loadingMore: false,
        });
      });
    return () => controller.abort();
  }, [api, scope, path, baseQuery, enabled, attempt]);

  const loadMore = useCallback(async () => {
    if (!state.nextCursor || state.loadingMore) return;
    setState((prev) => ({ ...prev, loadingMore: true, error: null, forbidden: false }));
    try {
      const moreQuery = buildQuery({ ...params, limit, cursor: state.nextCursor });
      const response = await api.request(`${path}?${moreQuery}`, { scope });
      const parsed = parseKeysetPage(response, parser.current);
      setState((prev) => ({
        rows: [...(prev.rows ?? []), ...parsed.data],
        nextCursor: parsed.page.nextCursor,
        error: null,
        loading: false,
        loadingMore: false,
      }));
    } catch (err: unknown) {
      setState((prev) => ({
        ...prev,
        loadingMore: false,
        error: err instanceof Error ? err.message : 'Could not load more records.',
        forbidden: err instanceof ApiError && err.status === 403,
      }));
    }
  }, [api, scope, path, params, limit, state.nextCursor, state.loadingMore]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return {
    rows: state.rows,
    hasMore: state.nextCursor !== null,
    error: state.error,
    forbidden: state.forbidden,
    loading: state.loading,
    loadingMore: state.loadingMore,
    loadMore,
    reload,
  };
}

/** One record, with reload. The last value stays on screen while it reloads. */
export function useResource<T>(
  { api, scope }: Pick<LiveContext, 'api' | 'scope'>,
  path: string,
  parse: (value: unknown) => T,
  enabled = true
) {
  const [state, setState] = useState<{
    path: string;
    data: T | null;
    error: string | null;
    settled: boolean;
  }>({ path, data: null, error: null, settled: false });
  const [attempt, setAttempt] = useState(0);
  const parser = useRef(parse);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api
      .request(path, { scope, signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted)
          setState({ path, data: parser.current(value), error: null, settled: true });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setState({
            path,
            data: null,
            error: err instanceof Error ? err.message : 'Could not load this record.',
            settled: true,
          });
      });
    return () => controller.abort();
  }, [api, scope, path, enabled, attempt]);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  const current = enabled && state.path === path;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    /** True once an answer arrived; `data` can then be a real `null`. */
    settled: current && state.settled,
    reload,
  };
}

/** `value`, once it has stopped changing, so typing in a search box sends one request. */
export function useDebounced(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
