/**
 * @file Loads one tenant record with loading, error and retry state.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@repo/ui/api/http';
import { getSafeClientAdminErrorMessage } from '../services/client-admin-api';

export function useRecord<T>(
  load: () => Promise<T>,
  enabled: boolean,
  fallback: string,
  /** Reloads when this changes, keeping the current data on screen. */
  revision: number | string = 0
) {
  const [state, setState] = useState<{ data: T | null; error: string | null; forbidden?: boolean }>(
    {
      data: null,
      error: null,
    }
  );
  const request = useRef(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const run = useCallback(async () => {
    const current = ++request.current;
    try {
      const data = await loadRef.current();
      if (current === request.current) setState({ data, error: null });
      return data;
    } catch (err) {
      if (current === request.current)
        setState({
          data: null,
          error: getSafeClientAdminErrorMessage(err, fallback),
          forbidden: err instanceof ApiError && err.status === 403,
        });
      return null;
    }
  }, [fallback]);

  /** Retry from the UI: clears a shown error straight away, then loads again. */
  const reload = useCallback(() => {
    setState((s) => ({ data: s.data, error: null, forbidden: false }));
    return run();
  }, [run]);

  useEffect(() => {
    if (enabled) void run();
    return () => {
      request.current += 1;
    };
  }, [enabled, run, revision]);

  const set = useCallback((data: T) => setState({ data, error: null }), []);
  return { ...state, reload, set };
}
