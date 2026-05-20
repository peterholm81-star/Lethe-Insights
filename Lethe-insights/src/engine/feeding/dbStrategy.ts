import type { SupabaseClient } from '@supabase/supabase-js';
import type { FeedingSession } from './types';
import {
  DEFAULT_TARGETS,
  evalCageDay,
  cageDayScore,
  type StrategyTargets,
} from './strategy';

// ---------------------------------------------------------------------------
// TYPES
// ---------------------------------------------------------------------------

export interface FeedingSessionRow {
  id: string;
  date: string;
  cage_id: string;
  operator_id: string;

  // Planned strategy
  start_first_meal_time: number | null;
  meal_pause_minutes: number | null;
  max_feed_rate: number | null;
  end_feed_rate: number | null;
  stop_last_meal_time: number | null;
  camera_depth_meters: number | null;

  // Actual execution
  actual_start_first_meal_time: number | null;
  actual_meal_pause_minutes: number | null;
  actual_max_feed_rate: number | null;
  actual_end_feed_rate: number | null;
  actual_stop_last_meal_time: number | null;
  actual_camera_depth_meters: number | null;

  feed_delivered_kg?: number | null;
  estimated_fcr?: number | null;
  strategy_compliance_score?: number | null;
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function numberOr<T extends number | null | undefined>(
  value: T,
  fallback: number,
): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function buildTargetsFromSession(session: FeedingSessionRow): StrategyTargets {
  return {
    startFirstMeal: {
      target: numberOr(session.start_first_meal_time, DEFAULT_TARGETS.startFirstMeal.target),
      toleranceMinutes: DEFAULT_TARGETS.startFirstMeal.toleranceMinutes,
    },
    mealPause: {
      target: numberOr(session.meal_pause_minutes, DEFAULT_TARGETS.mealPause.target),
      toleranceMinutes: DEFAULT_TARGETS.mealPause.toleranceMinutes,
    },
    stopLastMeal: {
      target: numberOr(session.stop_last_meal_time, DEFAULT_TARGETS.stopLastMeal.target),
      toleranceMinutes: DEFAULT_TARGETS.stopLastMeal.toleranceMinutes,
    },
    maxDose: {
      target: numberOr(session.max_feed_rate, DEFAULT_TARGETS.maxDose.target),
      tolerancePct: DEFAULT_TARGETS.maxDose.tolerancePct,
    },
    endDose: {
      target: numberOr(session.end_feed_rate, DEFAULT_TARGETS.endDose.target),
      tolerancePct: DEFAULT_TARGETS.endDose.tolerancePct,
    },
    cameraDepth: {
      target: numberOr(session.camera_depth_meters, DEFAULT_TARGETS.cameraDepth.target),
      tolerancePct: DEFAULT_TARGETS.cameraDepth.tolerancePct,
    },
  };
}

// ---------------------------------------------------------------------------
// PUBLIC API
// ---------------------------------------------------------------------------

/**
 * Map one `feeding_sessions` database row into the object shape expected by
 * the shared strategy engine. Planned values stay on the DB row and are used
 * to build StrategyTargets; the returned object represents actual execution.
 */
export function mapSessionToStrategyInput(session: FeedingSessionRow): FeedingSession {
  return {
    operatorId: session.operator_id,
    operatorName: '',
    cageId: session.cage_id,
    day: session.date,
    fishWeightBand: 'medium',

    // Not used by evalCageDay/cageDayScore, but required by FeedingSession type
    plannedFeedRate: numberOr(session.max_feed_rate, 0),
    actualFeedRate: numberOr(session.actual_max_feed_rate, 0),

    // Direct strategy measurements (actuals)
    startFirstMealTime: numberOr(
      session.actual_start_first_meal_time,
      numberOr(session.start_first_meal_time, DEFAULT_TARGETS.startFirstMeal.target),
    ),
    mealPauseMinutes: numberOr(
      session.actual_meal_pause_minutes,
      numberOr(session.meal_pause_minutes, DEFAULT_TARGETS.mealPause.target),
    ),
    maxFeedRateKgPerMin: numberOr(
      session.actual_max_feed_rate,
      numberOr(session.max_feed_rate, DEFAULT_TARGETS.maxDose.target),
    ),
    endFeedRateKgPerMin: numberOr(
      session.actual_end_feed_rate,
      numberOr(session.end_feed_rate, DEFAULT_TARGETS.endDose.target),
    ),
    stopLastMealTime: numberOr(
      session.actual_stop_last_meal_time,
      numberOr(session.stop_last_meal_time, DEFAULT_TARGETS.stopLastMeal.target),
    ),
    cameraDepthMeters: numberOr(
      session.actual_camera_depth_meters,
      numberOr(session.camera_depth_meters, DEFAULT_TARGETS.cameraDepth.target),
    ),

    // Legacy/unused placeholder fields
    mealDurationMinutes: 0,
    pauseBetweenMealsMinutes: 0,
    reactionTimeSeconds: 0,
    adjustmentsCount: 0,
    stopSignalDelaySeconds: 0,
    cameraQualityScore: 0,
    appetiteScore: 0,
    adherenceScore: 0,
    consistencyScore: 0,
    estimatedFCR: numberOr(session.estimated_fcr, 0),
    growthScore: 0,
    riskScore: 0,
  };
}

/**
 * Compute one feeding_session's strategy compliance score (0–100).
 * Planned strategy values are used as targets; actual execution values are
 * evaluated against those targets by the shared cage-day strategy model.
 */
export function computeStrategyCompliance(session: FeedingSessionRow): number {
  const input = mapSessionToStrategyInput(session);
  const targets = buildTargetsFromSession(session);

  // Run both for clarity/debug symmetry with the shared model API.
  evalCageDay(input, targets);
  return cageDayScore(input, targets);
}

/**
 * Fetch all feeding_sessions, compute strategy compliance, and update
 * strategy_compliance_score in batches.
 */
export async function computeAndUpdateAllSessions(
  supabase: SupabaseClient,
): Promise<{ total: number; updated: number }> {
  const { data, error } = await supabase
    .from('feeding_sessions')
    .select([
      'id',
      'date',
      'cage_id',
      'operator_id',
      'start_first_meal_time',
      'meal_pause_minutes',
      'max_feed_rate',
      'end_feed_rate',
      'stop_last_meal_time',
      'camera_depth_meters',
      'actual_start_first_meal_time',
      'actual_meal_pause_minutes',
      'actual_max_feed_rate',
      'actual_end_feed_rate',
      'actual_stop_last_meal_time',
      'actual_camera_depth_meters',
      'feed_delivered_kg',
      'estimated_fcr',
      'strategy_compliance_score',
    ].join(','));

  if (error) {
    throw new Error(`Failed to fetch feeding_sessions: ${error.message}`);
  }

  const sessions = (data ?? []) as unknown as FeedingSessionRow[];
  const updates = sessions.map((session) => ({
    id: session.id,
    strategy_compliance_score: computeStrategyCompliance(session),
  }));

  const BATCH_SIZE = 100;
  let updated = 0;

  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const batch = updates.slice(i, i + BATCH_SIZE);

    await Promise.all(
      batch.map(async (row) => {
        const { error: updateError } = await supabase
          .from('feeding_sessions')
          .update({ strategy_compliance_score: row.strategy_compliance_score })
          .eq('id', row.id);

        if (updateError) {
          throw new Error(
            `Failed to update feeding_session ${row.id}: ${updateError.message}`,
          );
        }
      }),
    );

    updated += batch.length;
  }

  return { total: sessions.length, updated };
}
