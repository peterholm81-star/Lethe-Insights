import { useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { scopeKey, scopeToRpc } from '../engine/trends/scopeUtils';
import { useComparePair } from '../engine/compare';
import type { TrendScope, MoverRow } from '../engine/trends/types';

export type { MoverRow };

export interface UseTrendsMoversV1Result {
  rowsA: MoverRow[];
  rowsB: MoverRow[] | null;
  loading: boolean;
  error: string | null;
}

// =============================================================================
// INTERNALS
// =============================================================================

function normalize(rows: Record<string, unknown>[]): MoverRow[] {
  return (rows ?? []).map(r => ({
    tag: String(r.tag ?? ''),
    current7d: Number(r.current_7d ?? 0),
    baseline28d: Number(r.baseline_28d ?? 0),
    deltaPct: r.delta_pct != null ? Number(r.delta_pct) : null,
    status: (['rising', 'falling', 'emerging'].includes(String(r.status))
      ? String(r.status)
      : 'falling') as MoverRow['status'],
  }));
}

async function fetchOne(scope: TrendScope, endDate: string): Promise<MoverRow[]> {
  const res = await supabase.rpc('get_trends_movers_v1', {
    ...scopeToRpc(scope),
    p_end_date: endDate,
  });
  if (res.error) throw res.error;
  return normalize(res.data ?? []);
}

// =============================================================================
// HOOK
// =============================================================================

export function useTrendsMoversV1(
  scopeA: TrendScope,
  scopeB: TrendScope | null = null,
): UseTrendsMoversV1Result {
  const fetcher = useCallback(
    (scope: TrendScope) => {
      const endDate = new Date().toISOString().slice(0, 10);
      return fetchOne(scope, endDate);
    },
    [],
  );

  const { a, b, loading, error } = useComparePair<TrendScope, MoverRow[]>({
    scopeA,
    scopeB,
    fetcher,
    keyFn: scopeKey,
    defaultValue: [],
  });

  return { rowsA: a, rowsB: b, loading, error };
}
