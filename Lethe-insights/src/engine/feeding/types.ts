// Feeding Insights — Domain Types
// ================================
// Pure type definitions for the aquaculture feeding analytics engine.
// No runtime dependencies.

// ---------------------------------------------------------------------------
// SCOPE — what the user is looking at
// ---------------------------------------------------------------------------

export type FeedingScope =
  | { type: 'all' }
  | { type: 'operator'; operatorId: string }
  | { type: 'cage'; cageId: string };

// ---------------------------------------------------------------------------
// ENTITIES
// ---------------------------------------------------------------------------

export interface FeedingOperator {
  id: string;
  name: string;
  /** Short archetype label for demo context (e.g. "Top Performer") */
  profile: string;
}

export interface FeedingCage {
  id: string;
  /** Human-readable label (e.g. "Cage A1") */
  label: string;
  /** Dominant fish weight band for this cage */
  fishWeightBand: 'small' | 'medium' | 'large';
  /** Baseline difficulty: 1 = easy/stable, 5 = volatile/challenging */
  difficulty: number;
}

// ---------------------------------------------------------------------------
// SESSION — one operator × one cage × one day
// ---------------------------------------------------------------------------

export interface FeedingSession {
  operatorId: string;
  operatorName: string;
  cageId: string;
  day: string; // YYYY-MM-DD

  fishWeightBand: 'small' | 'medium' | 'large';

  /** Strategy-prescribed feed rate (kg per 1000 fish) */
  plannedFeedRate: number;
  /** Actual delivered feed rate */
  actualFeedRate: number;

  // --- Strategy rule fields (direct measurements) ---

  /** Actual start time of first meal (minutes from midnight, e.g. 390 = 06:30) */
  startFirstMealTime: number;
  /** Actual pause between meals in minutes */
  mealPauseMinutes: number;
  /** Peak feed rate during session (kg/min) */
  maxFeedRateKgPerMin: number;
  /** Feed rate at end of meal (kg/min) */
  endFeedRateKgPerMin: number;
  /** Actual stop time of last meal (minutes from midnight, e.g. 960 = 16:00) */
  stopLastMealTime: number;
  /** Camera depth at end of meal (meters) */
  cameraDepthMeters: number;

  // --- Legacy fields (used by derived analytics / risk signals) ---

  mealDurationMinutes: number;
  pauseBetweenMealsMinutes: number;
  reactionTimeSeconds: number;
  adjustmentsCount: number;
  stopSignalDelaySeconds: number;
  cameraQualityScore: number;
  appetiteScore: number;
  adherenceScore: number;
  consistencyScore: number;
  estimatedFCR: number;
  growthScore: number;
  riskScore: number;
}

// ---------------------------------------------------------------------------
// DERIVED — shapes returned by dashboard helpers
// ---------------------------------------------------------------------------

export interface FeedingOverviewMetrics {
  avgEstimatedFcr: number;
  avgAdherenceScore: number;
  avgReactionTimeSeconds: number;
  activeRiskSignalsCount: number;
}

export interface OperatorLeaderboardRow {
  operatorId: string;
  operatorName: string;
  profile: string;
  estimatedFCR: number;
  adherenceScore: number;
  reactionTimeSeconds: number;
  consistencyScore: number;
  rank: number;
}

export interface CageComparisonRow {
  cageId: string;
  label: string;
  fishWeightBand: 'small' | 'medium' | 'large';
  difficulty: number;
  avgRiskScore: number;
  avgEstimatedFCR: number;
  avgAdherenceScore: number;
}

export interface FeedingTrendPoint {
  day: string;
  avgEstimatedFCR: number;
  avgAdherenceScore: number;
  avgReactionTimeSeconds: number;
}

export interface RiskSignal {
  id: string;
  severity: 'low' | 'medium' | 'high';
  title: string;
  detail: string;
}
