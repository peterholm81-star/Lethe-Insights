// Feeding Insights — Deterministic Synthetic Data
// =================================================
// 5 operators × 10 cages × 30 days = up to 1,500 sessions.
// Each operator feeds ~2 cages per day (realistic shift pattern),
// producing ~300 total sessions across the dataset.
//
// All randomness uses a seeded PRNG so values are stable across reloads.

import type { FeedingOperator, FeedingCage, FeedingSession } from './types';

// ---------------------------------------------------------------------------
// SEEDED PRNG (Mulberry32) — deterministic, no Math.random
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------------------
// OPERATORS — 5 distinct profiles
// ---------------------------------------------------------------------------

export const OPERATORS: FeedingOperator[] = [
  { id: 'op-1', name: 'Erik Haugen',    profile: 'Top Performer' },
  { id: 'op-2', name: 'Lars Berntsen',  profile: 'Aggressive Feeder' },
  { id: 'op-3', name: 'Ingrid Dahl',    profile: 'Cautious Feeder' },
  { id: 'op-4', name: 'Knut Ødegård',   profile: 'Inconsistent' },
  { id: 'op-5', name: 'Silje Arnesen',  profile: 'Balanced' },
];

interface OperatorTraits {
  fcrBase: number;
  fcrVar: number;
  adherenceBase: number;
  adherenceVar: number;
  reactionBase: number;
  reactionVar: number;
  consistencyBase: number;
  consistencyVar: number;
  feedRateBias: number;     // deviation from planned: 0 = perfect, +/- = over/under
  stopDelayBase: number;
  adjustmentsBase: number;
}

const OPERATOR_TRAITS: Record<string, OperatorTraits> = {
  'op-1': { // Top Performer — low FCR, high adherence, fast reactions, very consistent
    fcrBase: 1.08, fcrVar: 0.04,
    adherenceBase: 93, adherenceVar: 3,
    reactionBase: 2.5, reactionVar: 0.5,
    consistencyBase: 92, consistencyVar: 3,
    feedRateBias: 0.0, stopDelayBase: 1.5, adjustmentsBase: 3,
  },
  'op-2': { // Aggressive Feeder — pushes feed rate high, fast but overshoots
    fcrBase: 1.28, fcrVar: 0.08,
    adherenceBase: 68, adherenceVar: 8,
    reactionBase: 2.0, reactionVar: 0.8,
    consistencyBase: 74, consistencyVar: 6,
    feedRateBias: 0.15, stopDelayBase: 4.5, adjustmentsBase: 1,
  },
  'op-3': { // Cautious Feeder — underfeeds slightly, very safe, slow reactions
    fcrBase: 1.15, fcrVar: 0.03,
    adherenceBase: 82, adherenceVar: 5,
    reactionBase: 5.0, reactionVar: 1.2,
    consistencyBase: 88, consistencyVar: 4,
    feedRateBias: -0.08, stopDelayBase: 1.0, adjustmentsBase: 5,
  },
  'op-4': { // Inconsistent — wild swings, some good days, some bad
    fcrBase: 1.22, fcrVar: 0.16,
    adherenceBase: 72, adherenceVar: 15,
    reactionBase: 4.0, reactionVar: 2.5,
    consistencyBase: 55, consistencyVar: 12,
    feedRateBias: 0.05, stopDelayBase: 3.5, adjustmentsBase: 2,
  },
  'op-5': { // Balanced — solid all-round, no extremes
    fcrBase: 1.14, fcrVar: 0.05,
    adherenceBase: 85, adherenceVar: 4,
    reactionBase: 3.2, reactionVar: 0.7,
    consistencyBase: 84, consistencyVar: 5,
    feedRateBias: 0.02, stopDelayBase: 2.0, adjustmentsBase: 3,
  },
};

// ---------------------------------------------------------------------------
// CAGES — 10 cages with varying difficulty and fish size
// ---------------------------------------------------------------------------

export const CAGES: FeedingCage[] = [
  { id: 'cage-01', label: 'Cage A1', fishWeightBand: 'small',  difficulty: 1 },
  { id: 'cage-02', label: 'Cage A2', fishWeightBand: 'small',  difficulty: 2 },
  { id: 'cage-03', label: 'Cage B1', fishWeightBand: 'medium', difficulty: 2 },
  { id: 'cage-04', label: 'Cage B2', fishWeightBand: 'medium', difficulty: 3 },
  { id: 'cage-05', label: 'Cage B3', fishWeightBand: 'medium', difficulty: 3 },
  { id: 'cage-06', label: 'Cage C1', fishWeightBand: 'large',  difficulty: 2 },
  { id: 'cage-07', label: 'Cage C2', fishWeightBand: 'large',  difficulty: 4 },
  { id: 'cage-08', label: 'Cage D1', fishWeightBand: 'medium', difficulty: 4 },
  { id: 'cage-09', label: 'Cage D2', fishWeightBand: 'large',  difficulty: 5 },
  { id: 'cage-10', label: 'Cage E1', fishWeightBand: 'small',  difficulty: 3 },
];

// Planned feed rates by fish weight band (kg per 1000 fish)
const PLANNED_RATE: Record<string, number> = {
  small: 12.0,
  medium: 18.5,
  large: 24.0,
};

// ---------------------------------------------------------------------------
// SCHEDULE — deterministic operator-to-cage assignment
// ---------------------------------------------------------------------------
// Each day, each operator feeds 2 cages.
// The assignment rotates deterministically so all operators eventually
// touch most cages over the 30-day window.

function buildSchedule(): { day: string; operatorId: string; cageId: string }[] {
  const schedule: { day: string; operatorId: string; cageId: string }[] = [];
  const baseDate = new Date('2026-02-01T00:00:00Z');

  for (let d = 0; d < 30; d++) {
    const date = new Date(baseDate);
    date.setUTCDate(date.getUTCDate() + d);
    const day = date.toISOString().slice(0, 10);

    for (let opIdx = 0; opIdx < OPERATORS.length; opIdx++) {
      const op = OPERATORS[opIdx];
      // Each operator feeds 2 cages per day, rotating through all 10
      const cage1Idx = (opIdx * 2 + d) % CAGES.length;
      const cage2Idx = (opIdx * 2 + d + 1) % CAGES.length;
      schedule.push({ day, operatorId: op.id, cageId: CAGES[cage1Idx].id });
      schedule.push({ day, operatorId: op.id, cageId: CAGES[cage2Idx].id });
    }
  }

  return schedule;
}

// ---------------------------------------------------------------------------
// SESSION GENERATION
// ---------------------------------------------------------------------------

function generateSession(
  slot: { day: string; operatorId: string; cageId: string },
  rng: () => number,
): FeedingSession {
  const op = OPERATORS.find(o => o.id === slot.operatorId)!;
  const cage = CAGES.find(c => c.id === slot.cageId)!;
  const traits = OPERATOR_TRAITS[op.id];

  // Cage difficulty makes everything slightly harder
  const diffPenalty = (cage.difficulty - 1) * 0.06; // 0..0.24

  const planned = PLANNED_RATE[cage.fishWeightBand];
  const actual = round2(clamp(
    planned * (1 + traits.feedRateBias + seededRange(rng, -0.06, 0.06) + diffPenalty * seededRange(rng, -0.5, 0.5) * 0.1),
    planned * 0.7,
    planned * 1.4,
  ));

  const adherence = round2(clamp(
    traits.adherenceBase + seededRange(rng, -traits.adherenceVar, traits.adherenceVar) - diffPenalty * 8,
    30, 100,
  ));

  const reaction = round2(clamp(
    traits.reactionBase + seededRange(rng, -traits.reactionVar, traits.reactionVar) + diffPenalty * 1.2,
    0.5, 12,
  ));

  const consistency = round2(clamp(
    traits.consistencyBase + seededRange(rng, -traits.consistencyVar, traits.consistencyVar) - diffPenalty * 6,
    20, 100,
  ));

  const fcr = round2(clamp(
    traits.fcrBase + seededRange(rng, -traits.fcrVar, traits.fcrVar) + diffPenalty * 0.12,
    0.8, 2.0,
  ));

  const mealDuration = round2(clamp(seededRange(rng, 18, 45) + diffPenalty * 5, 15, 60));
  const pauseBetween = round2(clamp(seededRange(rng, 3, 12), 2, 20));
  const adjustments = Math.round(clamp(
    traits.adjustmentsBase + seededRange(rng, -1, 2) + diffPenalty * 1,
    0, 10,
  ));
  const stopDelay = round2(clamp(
    traits.stopDelayBase + seededRange(rng, -0.8, 1.5) + diffPenalty * 1.5,
    0.3, 10,
  ));
  const cameraQuality = round2(clamp(seededRange(rng, 0.6, 1.0) - diffPenalty * 0.1, 0.3, 1.0));
  const appetite = round2(clamp(seededRange(rng, 0.4, 0.95) - diffPenalty * 0.08, 0.1, 1.0));

  // Composite scores
  const growthScore = round2(clamp(
    80 - (fcr - 1.0) * 60 + seededRange(rng, -5, 5),
    20, 100,
  ));

  const riskScore = round2(clamp(
    (100 - adherence) * 0.3 + reaction * 3 + stopDelay * 4 + (100 - consistency) * 0.2 + diffPenalty * 15 + seededRange(rng, -5, 5),
    0, 100,
  ));

  // Strategy rule fields — direct feeding measurements
  const startTimeVar = (100 - traits.adherenceBase) * 0.15 + traits.reactionVar * 1.5;
  const startFirstMealTime = round2(390 + seededRange(rng, -startTimeVar, startTimeVar) + diffPenalty * 2);

  const mealPauseMinutes = round2(clamp(
    8 + seededRange(rng, -traits.adherenceVar * 0.4, traits.adherenceVar * 0.4) + diffPenalty * 0.5,
    3, 15,
  ));

  const maxFeedRateKgPerMin = round2(clamp(
    2.5 * (1 + traits.feedRateBias * 0.8 + seededRange(rng, -0.04, 0.04) + diffPenalty * 0.02),
    1.5, 4.0,
  ));

  const endFeedRateKgPerMin = round2(clamp(
    0.8 * (1 + traits.feedRateBias * 0.4 + seededRange(rng, -0.06, 0.06) + diffPenalty * 0.03),
    0.3, 1.5,
  ));

  const stopTimeVar = traits.stopDelayBase * 3 + (100 - traits.consistencyBase) * 0.1;
  const stopLastMealTime = round2(960 + seededRange(rng, -stopTimeVar, stopTimeVar) + diffPenalty * 4);

  const cameraDepthMeters = round2(clamp(
    8.0 * (1 + (1 - traits.adherenceBase / 100) * 0.08 + seededRange(rng, -0.05, 0.05) - diffPenalty * 0.03),
    5.0, 12.0,
  ));

  return {
    operatorId: op.id,
    operatorName: op.name,
    cageId: cage.id,
    day: slot.day,
    fishWeightBand: cage.fishWeightBand,
    plannedFeedRate: planned,
    actualFeedRate: actual,
    startFirstMealTime,
    mealPauseMinutes,
    maxFeedRateKgPerMin,
    endFeedRateKgPerMin,
    stopLastMealTime,
    cameraDepthMeters,
    mealDurationMinutes: mealDuration,
    pauseBetweenMealsMinutes: pauseBetween,
    reactionTimeSeconds: reaction,
    adjustmentsCount: adjustments,
    stopSignalDelaySeconds: stopDelay,
    cameraQualityScore: cameraQuality,
    appetiteScore: appetite,
    adherenceScore: adherence,
    consistencyScore: consistency,
    estimatedFCR: fcr,
    growthScore,
    riskScore,
  };
}

// ---------------------------------------------------------------------------
// DATASET — generated once, stable across module reloads
// ---------------------------------------------------------------------------

function buildDataset(): FeedingSession[] {
  const rng = mulberry32(20260301); // fixed seed
  const schedule = buildSchedule();
  return schedule.map(slot => generateSession(slot, rng));
}

export const SESSIONS: FeedingSession[] = buildDataset();
