// Lethe Insights — Trends Engine: Seasonality Helpers
// ====================================================
// Pure functions for transforming year-wheel month data
// into chart-ready structures. No React dependencies.

import type { YearWheelMonth } from './types';

/**
 * Maps raw YearWheelMonth rows into a 12-slot calendar array (Jan=0 .. Dec=11),
 * filling missing months with zeroed entries.
 */
export function toCalendar(data: YearWheelMonth[]): YearWheelMonth[] {
  const byMonth = new Map<number, YearWheelMonth>();
  for (const d of data) {
    if (!d.monthStart) continue;
    const m = new Date(d.monthStart + 'T00:00:00Z').getUTCMonth();
    byMonth.set(m, d);
  }
  const empty: YearWheelMonth = { monthStart: '', sessions: 0, posts: 0, postsPerSession: null, moodPos: 0, moodNeg: 0, moodBalance: null };
  return Array.from({ length: 12 }, (_, i) => byMonth.get(i) ?? { ...empty });
}

export interface MarkerSet {
  peakSessions: number | null;
  lowSessions: number | null;
  peakPps: number | null;
  bestMood: number | null;
  worstMood: number | null;
}

/**
 * Scans 12 calendar months and identifies peak/low indices for sessions,
 * posts-per-session, and mood balance.
 */
export function findMarkers(months: YearWheelMonth[]): MarkerSet {
  let peakSI = -1, lowSI = -1, peakPI = -1, bestMI = -1, worstMI = -1;
  let maxS = -1, minS = Infinity, maxP = -1, maxMood = -Infinity, minMood = Infinity;
  const hasSessions = months.some(m => m.sessions > 0);

  for (let i = 0; i < 12; i++) {
    const m = months[i];
    if (m.sessions > maxS) { maxS = m.sessions; peakSI = i; }
    if (hasSessions && m.sessions > 0 && m.sessions < minS) { minS = m.sessions; lowSI = i; }
    const pps = m.postsPerSession ?? 0;
    if (pps > maxP) { maxP = pps; peakPI = i; }
    if (m.moodBalance != null) {
      if (m.moodBalance > maxMood) { maxMood = m.moodBalance; bestMI = i; }
      if (m.moodBalance < minMood) { minMood = m.moodBalance; worstMI = i; }
    }
  }

  return {
    peakSessions: maxS > 0 ? peakSI : null,
    lowSessions: hasSessions && lowSI !== peakSI ? lowSI : null,
    peakPps: maxP > 0 ? peakPI : null,
    bestMood: maxMood > -Infinity ? bestMI : null,
    worstMood: minMood < Infinity && worstMI !== bestMI ? worstMI : null,
  };
}

/**
 * Returns glyph characters for a given month index based on marker matches.
 */
export function getGlyphs(i: number, mk: MarkerSet): string[] {
  const g: string[] = [];
  if (mk.peakSessions === i) g.push('★');
  if (mk.lowSessions === i) g.push('▽');
  if (mk.peakPps === i) g.push('⚡');
  if (mk.bestMood === i) g.push('☺');
  if (mk.worstMood === i) g.push('☹');
  return g;
}
