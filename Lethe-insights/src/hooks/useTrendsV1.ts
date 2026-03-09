import { useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { scopeKey, scopeToRegion } from '../engine/trends/scopeUtils';
import { useComparePair } from '../engine/compare';
import type {
  TrendComparisonRow,
  TrendlinePoint,
  TrendScopeData,
  TrendScope,
} from '../engine/trends/types';

export type { TrendComparisonRow, TrendlinePoint, TrendScopeData, TrendScope };

export interface UseTrendsV1Result {
  a: TrendScopeData;
  b: TrendScopeData | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

// =============================================================================
// INTERNALS
// =============================================================================

function normalizeRows(rows: Record<string, unknown>[]): TrendComparisonRow[] {
  return (rows ?? []).map(r => ({
    scopeKey: String(r.scope_key ?? ''),
    metricKey: String(r.metric_key ?? ''),
    current: Number(r.current_value ?? 0),
    previous: Number(r.previous_value ?? 0),
    deltaAbs: Number(r.delta_abs ?? 0),
    deltaPct: r.delta_pct != null ? Number(r.delta_pct) : null,
  }));
}

function normalizeTrendline(rows: Record<string, unknown>[]): TrendlinePoint[] {
  return (rows ?? []).map(r => ({
    day: String(r.day ?? ''),
    metricKey: String(r.metric_key ?? ''),
    value: Number(r.value ?? 0),
  }));
}

async function fetchOne(
  days: number,
  endDate: string,
  scope: TrendScope,
): Promise<TrendScopeData> {
  const regionArg = scopeToRegion(scope);

  const [globalRes, countryRes, trendRes] = await Promise.all([
    supabase.rpc('get_trends_comparison_v1', {
      p_scope: scope.type === 'country' ? 'country' : 'global',
      p_region: regionArg,
      p_days: days,
      p_end_date: endDate,
    }),
    supabase.rpc('get_trends_comparison_v1', {
      p_scope: 'country',
      p_region: regionArg,
      p_days: days,
      p_end_date: endDate,
    }),
    supabase.rpc('get_trends_trendline_v1', {
      p_region: regionArg,
      p_days: days,
      p_end_date: endDate,
    }),
  ]);

  if (globalRes.error) throw globalRes.error;
  if (countryRes.error) throw countryRes.error;
  if (trendRes.error) throw trendRes.error;

  let global = normalizeRows(globalRes.data ?? []);
  const countries = normalizeRows(countryRes.data ?? []);

  if (scope.type === 'country') {
    global = countries.filter(r => r.scopeKey === scope.country.toUpperCase());
  }

  return {
    global,
    countries,
    trendline: normalizeTrendline(trendRes.data ?? []),
  };
}

// =============================================================================
// HOOK
// =============================================================================

const EMPTY_SCOPE_DATA: TrendScopeData = { global: [], countries: [], trendline: [] };

export function useTrendsV1(
  days: number = 7,
  scopeA: TrendScope = { type: 'global' },
  scopeB: TrendScope | null = null,
): UseTrendsV1Result {
  const fetcher = useCallback(
    (scope: TrendScope) => {
      const endDate = new Date().toISOString().slice(0, 10);
      return fetchOne(days, endDate, scope);
    },
    [days],
  );

  return useComparePair<TrendScope, TrendScopeData>({
    scopeA,
    scopeB,
    fetcher,
    keyFn: scopeKey,
    defaultValue: EMPTY_SCOPE_DATA,
  });
}
