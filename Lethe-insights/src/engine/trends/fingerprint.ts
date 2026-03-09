// Lethe Insights — Trends Engine: Fingerprint Helpers
// ====================================================
// Pure functions for shaping emotion fingerprint data
// into chart-ready series. No React dependencies.

import type { EmotionFingerprintRow } from './types';

const PREFERRED_EMOTIONS = ['love', 'desire', 'loneliness', 'hope', 'anxiety', 'anger'];

const EMOTION_COLORS: Record<string, string> = {
  love:       'rgba(240,90,140,0.8)',
  desire:     'rgba(200,130,220,0.8)',
  loneliness: 'rgba(100,140,220,0.8)',
  hope:       'rgba(100,210,170,0.8)',
  anxiety:    'rgba(230,180,60,0.8)',
  anger:      'rgba(220,80,70,0.8)',
  joy:        'rgba(255,210,80,0.8)',
  calm:       'rgba(120,200,200,0.8)',
  gratitude:  'rgba(160,210,120,0.8)',
  confidence: 'rgba(180,150,240,0.8)',
  sadness:    'rgba(100,120,200,0.8)',
  shame:      'rgba(180,100,120,0.8)',
};

const FALLBACK_COLORS = [
  'rgba(240,90,140,0.8)', 'rgba(200,130,220,0.8)', 'rgba(100,140,220,0.8)',
  'rgba(100,210,170,0.8)', 'rgba(230,180,60,0.8)', 'rgba(220,80,70,0.8)',
];

export interface EmotionSeries {
  emotion: string;
  color: string;
  /** 12 normalized values (0..1), one per month */
  values: number[];
  /** 12 raw counts, one per month */
  rawValues: number[];
  /** Month index (0..11) with the highest count */
  peakMonth: number;
  total: number;
}

/**
 * Builds per-emotion 12-month series from raw fingerprint rows.
 * Each emotion is self-normalized (0..1) so shapes show seasonal rhythm,
 * not absolute volume.
 */
export function buildSeries(
  rows: EmotionFingerprintRow[],
  emotions: string[],
): EmotionSeries[] {
  const map = new Map<string, number[]>();
  for (const r of rows) {
    if (!r.monthStart || !r.emotion) continue;
    const emo = r.emotion.toLowerCase();
    if (!emotions.includes(emo)) continue;
    if (!map.has(emo)) map.set(emo, new Array(12).fill(0));
    const m = new Date(r.monthStart + 'T00:00:00Z').getUTCMonth();
    map.get(emo)![m] += r.count;
  }

  return emotions
    .filter(e => map.has(e))
    .map((emo, idx) => {
      const raw = map.get(emo)!;
      const maxVal = Math.max(...raw, 1);
      const values = raw.map(v => v / maxVal);
      const peakMonth = raw.indexOf(Math.max(...raw));
      const color = EMOTION_COLORS[emo] ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
      return { emotion: emo, color, values, rawValues: raw, peakMonth, total: raw.reduce((a, b) => a + b, 0) };
    });
}

/**
 * Selects up to 6 emotions to display: preferred emotions first (if present),
 * then top by volume to fill remaining slots.
 */
export function pickEmotions(rows: EmotionFingerprintRow[]): string[] {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const e = r.emotion.toLowerCase();
    totals.set(e, (totals.get(e) ?? 0) + r.count);
  }
  const present = new Set(totals.keys());
  const picked: string[] = [];
  for (const e of PREFERRED_EMOTIONS) {
    if (present.has(e) && picked.length < 6) picked.push(e);
  }
  if (picked.length < 6) {
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    for (const [e] of sorted) {
      if (!picked.includes(e) && picked.length < 6) picked.push(e);
    }
  }
  return picked;
}
