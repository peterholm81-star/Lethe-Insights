import { useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { scopeKey, scopeToRegion } from '../engine/trends/scopeUtils';
import { useComparePair } from '../engine/compare';
import type {
  TrendScope,
  TrendComparisonRow,
  ComparisonData,
  ScopeSummary,
} from '../engine/trends/types';

export type { ComparisonData, ScopeSummary };

export interface UseTrendsSummaryV1Result {
  loading: boolean;
  error: string | null;
  a: ScopeSummary;
  b: ScopeSummary | null;
}

// =============================================================================
// INTERNALS
// =============================================================================

function normalizeRows(raw: Record<string, unknown>[]): TrendComparisonRow[] {
  return (raw ?? []).map(r => ({
    scopeKey: String(r.scope_key ?? ''),
    metricKey: String(r.metric_key ?? ''),
    current: Number(r.current_value ?? 0),
    previous: Number(r.previous_value ?? 0),
    deltaAbs: Number(r.delta_abs ?? 0),
    deltaPct: r.delta_pct != null ? Number(r.delta_pct) : null,
  }));
}

async function fetchComparison(
  scope: TrendScope,
  days: number,
  endDate: string,
): Promise<ComparisonData | null> {
  const regionArg = scopeToRegion(scope);
  const rpcScope = scope.type === 'country' ? 'country' : 'global';

  const res = await supabase.rpc('get_trends_comparison_v1', {
    p_scope: rpcScope,
    p_region: regionArg,
    p_days: days,
    p_end_date: endDate,
  });

  if (res.error) throw res.error;

  let rows = normalizeRows(res.data ?? []);

  if (scope.type === 'country') {
    rows = rows.filter(r => r.scopeKey === scope.country.toUpperCase());
  }

  return { rows };
}

async function fetchScopeSummary(
  scope: TrendScope,
  endDate: string,
): Promise<ScopeSummary> {
  const [d7, d30] = await Promise.all([
    fetchComparison(scope, 7, endDate).catch(() => null),
    fetchComparison(scope, 30, endDate).catch(() => null),
  ]);
  return { d7, d30 };
}

// =============================================================================
// HOOK
// =============================================================================

const EMPTY_SUMMARY: ScopeSummary = { d7: null, d30: null };

export function useTrendsSummaryV1(
  scopeA: TrendScope,
  scopeB: TrendScope | null = null,
): UseTrendsSummaryV1Result {
  const fetcher = useCallback(
    (scope: TrendScope) => {
      const endDate = new Date().toISOString().slice(0, 10);
      return fetchScopeSummary(scope, endDate);
    },
    [],
  );

  const { a, b, loading, error } = useComparePair<TrendScope, ScopeSummary>({
    scopeA,
    scopeB,
    fetcher,
    keyFn: scopeKey,
    defaultValue: EMPTY_SUMMARY,
  });

  return { loading, error, a, b };
}
