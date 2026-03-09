import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { scopeKey, scopeToRpc } from '../engine/trends/scopeUtils';
import type { TrendScope, YearWheelMonth } from '../engine/trends/types';

export type { YearWheelMonth };

export interface UseYearWheelV1Result {
  data: YearWheelMonth[];
  loading: boolean;
  error: string | null;
}

// =============================================================================
// INTERNALS
// =============================================================================

function normalize(rows: Record<string, unknown>[]): YearWheelMonth[] {
  return (rows ?? []).map(r => ({
    monthStart: String(r.month_start ?? ''),
    sessions: Number(r.sessions ?? 0),
    posts: Number(r.posts ?? 0),
    postsPerSession: r.posts_per_session != null ? Number(r.posts_per_session) : null,
    moodPos: Number(r.mood_pos ?? 0),
    moodNeg: Number(r.mood_neg ?? 0),
    moodBalance: r.mood_balance != null ? Number(r.mood_balance) : null,
  }));
}

// =============================================================================
// HOOK
// =============================================================================

export function useYearWheelV1(scope: TrendScope): UseYearWheelV1Result {
  const [data, setData] = useState<YearWheelMonth[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const stableKey = useMemo(() => scopeKey(scope), [
    scope.type,
    scope.type === 'region' ? scope.region : '',
    scope.type === 'country' ? scope.country : '',
  ]);

  const doFetch = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);

    const endDate = new Date().toISOString().slice(0, 10);

    try {
      const res = await supabase.rpc('get_year_wheel_v1', {
        ...scopeToRpc(scope),
        p_days: 365,
        p_end_date: endDate,
      });

      if (id !== reqId.current) return;
      if (res.error) throw res.error;

      setData(normalize(res.data ?? []));
    } catch (err: unknown) {
      if (id !== reqId.current) return;
      const e = err as Record<string, unknown> | null;
      const msg = (e && typeof e.message === 'string') ? e.message : String(err);
      setError(msg);
      setData([]);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stableKey]);

  useEffect(() => { doFetch(); }, [doFetch]);

  return { data, loading, error };
}
