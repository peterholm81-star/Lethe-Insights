// Compare Engine v1 — Generic A/B Fetch Hook
// =============================================
// Eliminates the duplicated A/B fetch boilerplate found across
// Trends hooks. Product-agnostic: works with any scope type and
// any async data fetcher.

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ComparePair, ScopeFetcher } from './types';

// ---------------------------------------------------------------------------
// OPTIONS & RESULT
// ---------------------------------------------------------------------------

export interface UseComparePairOptions<S, D> {
  /** Primary scope (always fetched). */
  scopeA: S;
  /** Secondary scope (fetched in parallel when non-null). */
  scopeB: S | null;
  /**
   * Async function that loads data for a single scope.
   * Wrap with useCallback in the consumer so identity is stable.
   */
  fetcher: ScopeFetcher<S, D>;
  /** Returns a stable string key for a scope (used for dep tracking). */
  keyFn: (scope: S | null) => string;
  /** Value used for initial state and error-reset of scope A. */
  defaultValue: D;
}

export type UseComparePairResult<D> = ComparePair<D> & {
  refetch: () => void;
};

// ---------------------------------------------------------------------------
// HOOK
// ---------------------------------------------------------------------------

export function useComparePair<S, D>({
  scopeA,
  scopeB,
  fetcher,
  keyFn,
  defaultValue,
}: UseComparePairOptions<S, D>): UseComparePairResult<D> {
  const [a, setA] = useState<D>(defaultValue);
  const [b, setB] = useState<D | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const keyA = keyFn(scopeA);
  const keyB = keyFn(scopeB);

  const doFetch = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);

    try {
      const [resA, resB] = await Promise.all([
        fetcher(scopeA),
        scopeB ? fetcher(scopeB) : Promise.resolve(null),
      ]);

      if (id !== reqId.current) return;
      setA(resA);
      setB(resB);
    } catch (err: unknown) {
      if (id !== reqId.current) return;
      const e = err as Record<string, unknown> | null;
      const msg = (e && typeof e.message === 'string') ? e.message : String(err);
      setError(msg);
      setA(defaultValue);
      setB(null);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyA, keyB, fetcher]);

  useEffect(() => { doFetch(); }, [doFetch]);

  return { a, b, loading, error, refetch: doFetch };
}
