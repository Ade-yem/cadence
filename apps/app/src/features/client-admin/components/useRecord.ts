/**
 * @file Loads one tenant record with loading, error and retry state.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSafeClientAdminErrorMessage } from '../services/client-admin-api';

export function useRecord<T>(
  load: () => Promise<T>,
  enabled: boolean,
  fallback: string,
  /** Reloads when this changes, keeping the current data on screen. */
  revision = 0
) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({
    data: null,
    error: null,
  });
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
        setState({ data: null, error: getSafeClientAdminErrorMessage(err, fallback) });
      return null;
    }
  }, [fallback]);

  /** Retry from the UI: clears a shown error straight away, then loads again. */
  const reload = useCallback(() => {
    setState((s) => ({ data: s.data, error: null }));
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
