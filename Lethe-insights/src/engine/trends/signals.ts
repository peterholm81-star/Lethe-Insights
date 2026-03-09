// Lethe Insights — Trends Engine: Signal Derivation
// ===================================================
// Pure functions that distill raw trends data into a small
// set of high-level signal cards for "mission control" headers.
// No React dependencies. Reusable across products.

import type { TrendScopeData, TrendComparisonRow, MoverRow } from './types';

// =============================================================================
// PUBLIC TYPES
// =============================================================================

export interface SignalCardData {
  label: string;
  value: string;
  detail: string;
  sentiment: 'positive' | 'negative' | 'neutral';
}

// =============================================================================
// INTERNAL HELPERS
// =============================================================================

const METRIC_NAMES: Record<string, string> = {
  sessions: 'Sessions',
  reads: 'Reads',
  posts: 'Posts',
  ads_shown: 'Ads',
};

const PRIMARY_PRIORITY = ['sessions', 'posts', 'reads', 'ads_shown'];

function fmtDelta(pct: number): string {
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function fmtNum(n: number): string {
  if (n >= 10_000) return `${(n / 1000).toFixed(0)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function toSentiment(pct: number | null): SignalCardData['sentiment'] {
  if (pct == null) return 'neutral';
  if (pct > 2) return 'positive';
  if (pct < -2) return 'negative';
  return 'neutral';
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

interface Candidate {
  name: string;
  source: 'metric' | 'emotion';
  deltaPct: number;
  current: string;
  previous: string;
}

function buildCandidates(
  global: TrendComparisonRow[],
  emotionMovers: MoverRow[],
): Candidate[] {
  const out: Candidate[] = [];

  for (const r of global) {
    if (r.deltaPct == null) continue;
    out.push({
      name: METRIC_NAMES[r.metricKey] ?? r.metricKey,
      source: 'metric',
      deltaPct: r.deltaPct,
      current: fmtNum(r.current),
      previous: fmtNum(r.previous),
    });
  }

  for (const m of emotionMovers) {
    if (m.deltaPct == null) continue;
    out.push({
      name: capitalize(m.tag),
      source: 'emotion',
      deltaPct: m.deltaPct,
      current: String(m.current7d),
      previous: String(Math.round(m.baseline28d / 4)),
    });
  }

  return out;
}

// =============================================================================
// CARD DERIVATION
// =============================================================================

function derivePrimary(global: TrendComparisonRow[]): SignalCardData {
  for (const key of PRIMARY_PRIORITY) {
    const row = global.find(r => r.metricKey === key && r.deltaPct != null);
    if (row) {
      const name = METRIC_NAMES[key] ?? key;
      return {
        label: 'Primary Signal',
        value: fmtDelta(row.deltaPct!),
        detail: `${name} ${fmtNum(row.current)} (was ${fmtNum(row.previous)})`,
        sentiment: toSentiment(row.deltaPct),
      };
    }
  }

  return {
    label: 'Primary Signal',
    value: '—',
    detail: 'Awaiting data',
    sentiment: 'neutral',
  };
}

function deriveRising(
  global: TrendComparisonRow[],
  emotionMovers: MoverRow[],
): SignalCardData {
  const candidates = buildCandidates(global, emotionMovers)
    .filter(c => c.deltaPct > 0)
    .sort((a, b) => b.deltaPct - a.deltaPct);

  if (candidates.length === 0) {
    return {
      label: 'Fastest Rising',
      value: '—',
      detail: 'No rising signals',
      sentiment: 'neutral',
    };
  }

  const top = candidates[0];
  const tag = top.source === 'emotion' ? 'emotion' : 'metric';
  return {
    label: 'Fastest Rising',
    value: fmtDelta(top.deltaPct),
    detail: `${top.name} (${tag})`,
    sentiment: 'positive',
  };
}

function deriveFalling(
  global: TrendComparisonRow[],
  emotionMovers: MoverRow[],
): SignalCardData {
  const candidates = buildCandidates(global, emotionMovers)
    .filter(c => c.deltaPct < 0)
    .sort((a, b) => a.deltaPct - b.deltaPct);

  if (candidates.length === 0) {
    return {
      label: 'Fastest Falling',
      value: '—',
      detail: 'No falling signals',
      sentiment: 'neutral',
    };
  }

  const top = candidates[0];
  const tag = top.source === 'emotion' ? 'emotion' : 'metric';
  return {
    label: 'Fastest Falling',
    value: fmtDelta(top.deltaPct),
    detail: `${top.name} (${tag})`,
    sentiment: 'negative',
  };
}

function deriveStrength(
  data: TrendScopeData,
  emotionMovers: MoverRow[],
): SignalCardData {
  const metricsWithDelta = data.global.filter(r => r.deltaPct != null).length;

  const uniqueDays = new Set(data.trendline.map(p => p.day)).size;

  const emoCount = emotionMovers.length;

  const parts: string[] = [];
  if (metricsWithDelta > 0) parts.push(`${metricsWithDelta} metrics`);
  if (uniqueDays > 0) parts.push(`${uniqueDays}d trendline`);
  if (emoCount > 0) parts.push(`${emoCount} emotions`);

  let level: string;
  let sentiment: SignalCardData['sentiment'];

  if (metricsWithDelta >= 3 && uniqueDays >= 14 && emoCount >= 3) {
    level = 'High';
    sentiment = 'positive';
  } else if (metricsWithDelta >= 2 && (uniqueDays >= 7 || emoCount >= 1)) {
    level = 'Medium';
    sentiment = 'neutral';
  } else if (metricsWithDelta >= 1) {
    level = 'Low';
    sentiment = 'negative';
  } else {
    level = 'Insufficient';
    sentiment = 'negative';
  }

  return {
    label: 'Signal Strength',
    value: level,
    detail: parts.length > 0 ? parts.join(' · ') : 'No comparison data',
    sentiment,
  };
}

// =============================================================================
// MAIN API
// =============================================================================

/**
 * Derives 4 signal cards from existing trends page data.
 * Returns [Primary, Rising, Falling, Strength].
 */
export function deriveSignals(
  data: TrendScopeData,
  emotionMovers: MoverRow[],
): SignalCardData[] {
  return [
    derivePrimary(data.global),
    deriveRising(data.global, emotionMovers),
    deriveFalling(data.global, emotionMovers),
    deriveStrength(data, emotionMovers),
  ];
}
