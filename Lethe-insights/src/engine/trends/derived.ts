// Lethe Insights — Trends Engine: Derived Analytics
// ===================================================
// Pure functions that transform TrendScopeData into
// view-ready structures. No React dependencies.

import type { TrendScopeData, TrendComparisonRow } from './types';

const DEFAULT_SPIKE_THRESHOLD = 25;
const DEFAULT_GEO_LIMIT = 5;

/**
 * Global metrics sorted by absolute delta magnitude (biggest movers first).
 */
export function sortedGlobal(data: TrendScopeData): TrendComparisonRow[] {
  return [...data.global].sort((a, b) => Math.abs(b.deltaAbs) - Math.abs(a.deltaAbs));
}

/**
 * Metrics whose |deltaPct| exceeds the threshold, sorted by magnitude.
 */
export function getSpikes(
  data: TrendScopeData,
  threshold: number = DEFAULT_SPIKE_THRESHOLD,
): TrendComparisonRow[] {
  return data.global
    .filter(r => r.deltaPct != null && Math.abs(r.deltaPct) >= threshold)
    .sort((a, b) => Math.abs(b.deltaPct ?? 0) - Math.abs(a.deltaPct ?? 0));
}

export interface GeoMoversResult {
  up: TrendComparisonRow[];
  down: TrendComparisonRow[];
}

/**
 * Top N rising and falling countries for a given metric.
 */
export function getGeoMovers(
  data: TrendScopeData,
  metricKey: string = 'sessions',
  n: number = DEFAULT_GEO_LIMIT,
): GeoMoversResult {
  const filtered = data.countries.filter(r => r.metricKey === metricKey && r.deltaPct != null);
  const sorted = [...filtered].sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0));
  return {
    up: sorted.filter(r => (r.deltaPct ?? 0) > 0).slice(0, n),
    down: sorted.filter(r => (r.deltaPct ?? 0) < 0).slice(-n).reverse(),
  };
}

/**
 * Trendline points grouped by metric key, day-sorted, as plain number arrays
 * suitable for sparkline rendering.
 */
export function getTrendByMetric(data: TrendScopeData): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  const sorted = [...data.trendline].sort((a, b) => a.day.localeCompare(b.day));
  for (const p of sorted) {
    if (!map[p.metricKey]) map[p.metricKey] = [];
    map[p.metricKey].push(p.value);
  }
  return map;
}
