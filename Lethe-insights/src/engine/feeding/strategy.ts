// Feeding Strategy — Cage-Day Compliance Model
// ==============================================
// Single source of truth for strategy compliance scoring.
//
// Base unit: one cage, one day.
// NOT per feeding session. NOT directly per operator.
//
// Operator compliance = avg of cage-day scores for cages that operator handled.
// Facility compliance = avg of cage-day scores for cages in that facility.
// Site compliance     = avg of all cage-day scores.
//
// Strategy targets follow a hierarchy: company → site → cage.
// Current implementation uses one default target set. The StrategyTargets
// interface is designed to support per-cage overrides in the future.

import type { FeedingSession } from './types';

// ---------------------------------------------------------------------------
// STRATEGY TARGET DEFINITIONS
// ---------------------------------------------------------------------------

export interface TimeRule {
  /** Target value in minutes (from midnight for start/stop, absolute for pause) */
  target: number;
  /** Allowed deviation in minutes */
  toleranceMinutes: number;
}

export interface NumericRule {
  /** Target value in domain units (kg/min, meters) */
  target: number;
  /** Allowed relative deviation, e.g. 0.05 = ±5% */
  tolerancePct: number;
}

export interface StrategyTargets {
  startFirstMeal: TimeRule;
  mealPause: TimeRule;
  stopLastMeal: TimeRule;
  maxDose: NumericRule;
  endDose: NumericRule;
  cameraDepth: NumericRule;
}

/** Default site-level strategy targets. */
export const DEFAULT_TARGETS: StrategyTargets = {
  startFirstMeal: { target: 390, toleranceMinutes: 10 },   // 06:30 ± 10 min
  mealPause:      { target: 8,   toleranceMinutes: 3 },    // 8 ± 3 min
  stopLastMeal:   { target: 960, toleranceMinutes: 15 },   // 16:00 ± 15 min
  maxDose:        { target: 2.5, tolerancePct: 0.05 },     // 2.5 kg/min ± 5%
  endDose:        { target: 0.8, tolerancePct: 0.05 },     // 0.8 kg/min ± 5%
  cameraDepth:    { target: 8.0, tolerancePct: 0.05 },     // 8.0 m ± 5%
};

// ---------------------------------------------------------------------------
// RULE LABELS (Norwegian aquaculture terminology)
// ---------------------------------------------------------------------------

export const STRAT_LABELS = [
  'Start første måltid',
  'Måltidspause',
  'Maksdose',
  'Sluttdose',
  'Stopp siste måltid',
  'Kameradybde ved måltidsslutt',
] as const;

export const STRAT_RULE_COUNT = 6;

// ---------------------------------------------------------------------------
// CAGE-DAY EVALUATION
// ---------------------------------------------------------------------------

/**
 * Evaluate one cage-day record against the 6 strategy rules.
 * Returns a boolean array: true = within tolerance, false = outside.
 */
export function evalCageDay(
  s: FeedingSession,
  targets: StrategyTargets = DEFAULT_TARGETS,
): boolean[] {
  const t = targets;
  return [
    Math.abs(s.startFirstMealTime - t.startFirstMeal.target) <= t.startFirstMeal.toleranceMinutes,
    Math.abs(s.mealPauseMinutes - t.mealPause.target) <= t.mealPause.toleranceMinutes,
    Math.abs(s.maxFeedRateKgPerMin - t.maxDose.target) / t.maxDose.target <= t.maxDose.tolerancePct,
    Math.abs(s.endFeedRateKgPerMin - t.endDose.target) / t.endDose.target <= t.endDose.tolerancePct,
    Math.abs(s.stopLastMealTime - t.stopLastMeal.target) <= t.stopLastMeal.toleranceMinutes,
    Math.abs(s.cameraDepthMeters - t.cameraDepth.target) / t.cameraDepth.target <= t.cameraDepth.tolerancePct,
  ];
}

/**
 * Score one cage-day: (passed rules / 6) × 100.
 * Result is one of: 0, 16.67, 33.33, 50, 66.67, 83.33, 100.
 */
export function cageDayScore(
  s: FeedingSession,
  targets: StrategyTargets = DEFAULT_TARGETS,
): number {
  return r2(evalCageDay(s, targets).filter(Boolean).length / STRAT_RULE_COUNT * 100);
}

// ---------------------------------------------------------------------------
// AGGREGATION — cage-day records → compliance metrics
// ---------------------------------------------------------------------------

/**
 * Per-rule pass rates across a set of cage-day records.
 * Returns 6 percentages: what fraction of cage-days passed each rule.
 */
export function cageDayRuleRates(
  ss: FeedingSession[],
  targets: StrategyTargets = DEFAULT_TARGETS,
): number[] {
  if (!ss.length) return Array(STRAT_RULE_COUNT).fill(0);
  const evals = ss.map(s => evalCageDay(s, targets));
  return Array.from({ length: STRAT_RULE_COUNT }, (_, r) =>
    r2(evals.filter(e => e[r]).length / evals.length * 100)
  );
}

/**
 * Overall compliance: average of cage-day scores.
 * Used for cage, operator, facility, or site compliance depending on
 * which cage-day records are passed in.
 */
export function cageDayCompliance(
  ss: FeedingSession[],
  targets: StrategyTargets = DEFAULT_TARGETS,
): number {
  if (!ss.length) return 0;
  return r2(avg(ss.map(s => cageDayScore(s, targets))));
}

// ---------------------------------------------------------------------------
// STRATEGY DETAIL — for radar + detail panel
// ---------------------------------------------------------------------------

export interface StratPoint {
  label: string;
  /** Target description for display (e.g. "06:30 ± 10 min") */
  maal: string;
  /** Average actual value for display (e.g. "06:32") */
  faktisk: string;
  /** Per-rule pass rate across cage-days (0–100) */
  score: number;
  status: 'god' | 'middels' | 'svak';
}

export type CageDayStatus = 'god' | 'middels' | 'svak';

export function statusOf(score: number): CageDayStatus {
  return score >= 80 ? 'god' : score >= 60 ? 'middels' : 'svak';
}

/**
 * Derive strategy detail for a set of cage-day records.
 * Returns one StratPoint per rule with target, average actual, pass rate, and status.
 * Used by the strategy radar and the detail panel.
 */
export function deriveStrategi(
  ss: FeedingSession[],
  targets: StrategyTargets = DEFAULT_TARGETS,
): StratPoint[] {
  if (!ss.length) return STRAT_LABELS.map(l => ({ label: l, maal: '—', faktisk: '—', score: 0, status: 'svak' as const }));

  const rates = cageDayRuleRates(ss, targets);
  const t = targets;

  const aStart = avg(ss.map(s => s.startFirstMealTime));
  const aPause = avg(ss.map(s => s.mealPauseMinutes));
  const aMaxD  = avg(ss.map(s => s.maxFeedRateKgPerMin));
  const aEndD  = avg(ss.map(s => s.endFeedRateKgPerMin));
  const aStop  = avg(ss.map(s => s.stopLastMealTime));
  const aCam   = avg(ss.map(s => s.cameraDepthMeters));

  return [
    { label: STRAT_LABELS[0], maal: `${fmtKl(t.startFirstMeal.target)} ± ${t.startFirstMeal.toleranceMinutes} min`, faktisk: fmtKl(aStart), score: rates[0], status: statusOf(rates[0]) },
    { label: STRAT_LABELS[1], maal: `${t.mealPause.target} ± ${t.mealPause.toleranceMinutes} min`, faktisk: `${aPause.toFixed(1)} min`, score: rates[1], status: statusOf(rates[1]) },
    { label: STRAT_LABELS[2], maal: `${t.maxDose.target} ± 5% kg/min`, faktisk: `${aMaxD.toFixed(2)} kg/min`, score: rates[2], status: statusOf(rates[2]) },
    { label: STRAT_LABELS[3], maal: `${t.endDose.target} ± 5% kg/min`, faktisk: `${aEndD.toFixed(2)} kg/min`, score: rates[3], status: statusOf(rates[3]) },
    { label: STRAT_LABELS[4], maal: `${fmtKl(t.stopLastMeal.target)} ± ${t.stopLastMeal.toleranceMinutes} min`, faktisk: fmtKl(aStop), score: rates[4], status: statusOf(rates[4]) },
    { label: STRAT_LABELS[5], maal: `${t.cameraDepth.target} ± 5% m`, faktisk: `${aCam.toFixed(1)} m`, score: rates[5], status: statusOf(rates[5]) },
  ];
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function avg(v: number[]): number {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Format minutes-from-midnight as HH:MM */
export function fmtKl(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
