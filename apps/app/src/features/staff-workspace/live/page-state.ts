/** @file What a list page keeps in its address, and which page of the list is showing. */
import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';

/** The address's values, and a setter that changes some and leaves the rest. */
export function useAddress(): [
  URLSearchParams,
  (changes: Record<string, string | null | undefined>) => void,
] {
  const [params, setParams] = useSearchParams();
  const change = useCallback(
    (changes: Record<string, string | null | undefined>) =>
      setParams(
        (now) => {
          const next = new URLSearchParams(now);
          for (const [name, value] of Object.entries(changes))
            if (value) next.set(name, value);
            else next.delete(name);
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );
  return [params, change];
}

/** The page number, which starts again at 1 whenever the filter changes. */
export function usePageOf(filter: string): [number, (page: number) => void] {
  const [state, setState] = useState({ filter, page: 1 });
  return [state.filter === filter ? state.page : 1, (page) => setState({ filter, page })];
}
