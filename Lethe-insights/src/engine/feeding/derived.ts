// Feeding Insights — Derived Analytics
// =====================================
// Pure functions that transform raw FeedingSession[] into dashboard-ready
// shapes. No React dependencies. No side effects.

import type {
  FeedingSession,
  FeedingOverviewMetrics,
  OperatorLeaderboardRow,
  CageComparisonRow,
  FeedingTrendPoint,
  RiskSignal,
} from './types';
import { OPERATORS, CAGES, SESSIONS } from './mockData';

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------------------
// OVERVIEW METRICS
// ---------------------------------------------------------------------------

export function getFeedingOverviewMetrics(
  sessions: FeedingSession[] = SESSIONS,
): FeedingOverviewMetrics {
  const risks = getRiskSignals(sessions);
  return {
    avgEstimatedFcr: round2(avg(sessions.map(s => s.estimatedFCR))),
    avgAdherenceScore: round2(avg(sessions.map(s => s.adherenceScore))),
    avgReactionTimeSeconds: round2(avg(sessions.map(s => s.reactionTimeSeconds))),
    activeRiskSignalsCount: risks.length,
  };
}

// ---------------------------------------------------------------------------
// OPERATOR LEADERBOARD
// ---------------------------------------------------------------------------

export function getOperatorLeaderboard(
  sessions: FeedingSession[] = SESSIONS,
): OperatorLeaderboardRow[] {
  const byOp = new Map<string, FeedingSession[]>();
  for (const s of sessions) {
    const arr = byOp.get(s.operatorId) ?? [];
    arr.push(s);
    byOp.set(s.operatorId, arr);
  }

  const rows: Omit<OperatorLeaderboardRow, 'rank'>[] = [];

  for (const op of OPERATORS) {
    const opSessions = byOp.get(op.id) ?? [];
    if (opSessions.length === 0) continue;
    rows.push({
      operatorId: op.id,
      operatorName: op.name,
      profile: op.profile,
      estimatedFCR: round2(avg(opSessions.map(s => s.estimatedFCR))),
      adherenceScore: round2(avg(opSessions.map(s => s.adherenceScore))),
      reactionTimeSeconds: round2(avg(opSessions.map(s => s.reactionTimeSeconds))),
      consistencyScore: round2(avg(opSessions.map(s => s.consistencyScore))),
    });
  }

  // Rank by a composite: low FCR is best, high adherence is best, low reaction is best
  rows.sort((a, b) => {
    const scoreA = a.estimatedFCR * 40 - a.adherenceScore * 0.3 + a.reactionTimeSeconds * 2 - a.consistencyScore * 0.2;
    const scoreB = b.estimatedFCR * 40 - b.adherenceScore * 0.3 + b.reactionTimeSeconds * 2 - b.consistencyScore * 0.2;
    return scoreA - scoreB;
  });

  return rows.map((row, i) => ({ ...row, rank: i + 1 }));
}

// ---------------------------------------------------------------------------
// CAGE COMPARISON
// ---------------------------------------------------------------------------

export function getCageComparison(
  sessions: FeedingSession[] = SESSIONS,
): CageComparisonRow[] {
  const byCage = new Map<string, FeedingSession[]>();
  for (const s of sessions) {
    const arr = byCage.get(s.cageId) ?? [];
    arr.push(s);
    byCage.set(s.cageId, arr);
  }

  return CAGES.map(cage => {
    const cageSessions = byCage.get(cage.id) ?? [];
    return {
      cageId: cage.id,
      label: cage.label,
      fishWeightBand: cage.fishWeightBand,
      difficulty: cage.difficulty,
      avgRiskScore: round2(avg(cageSessions.map(s => s.riskScore))),
      avgEstimatedFCR: round2(avg(cageSessions.map(s => s.estimatedFCR))),
      avgAdherenceScore: round2(avg(cageSessions.map(s => s.adherenceScore))),
    };
  });
}

// ---------------------------------------------------------------------------
// FEEDING TREND (daily aggregates)
// ---------------------------------------------------------------------------

export function getFeedingTrend(
  sessions: FeedingSession[] = SESSIONS,
): FeedingTrendPoint[] {
  const byDay = new Map<string, FeedingSession[]>();
  for (const s of sessions) {
    const arr = byDay.get(s.day) ?? [];
    arr.push(s);
    byDay.set(s.day, arr);
  }

  const days = [...byDay.keys()].sort();
  return days.map(day => {
    const daySessions = byDay.get(day)!;
    return {
      day,
      avgEstimatedFCR: round2(avg(daySessions.map(s => s.estimatedFCR))),
      avgAdherenceScore: round2(avg(daySessions.map(s => s.adherenceScore))),
      avgReactionTimeSeconds: round2(avg(daySessions.map(s => s.reactionTimeSeconds))),
    };
  });
}

// ---------------------------------------------------------------------------
// RISK SIGNALS
// ---------------------------------------------------------------------------

export function getRiskSignals(
  sessions: FeedingSession[] = SESSIONS,
): RiskSignal[] {
  const signals: RiskSignal[] = [];

  // 1. High-risk cage: cage with highest average risk score
  const cages = getCageComparison(sessions);
  const worstCage = cages.reduce((a, b) => a.avgRiskScore > b.avgRiskScore ? a : b);
  if (worstCage.avgRiskScore > 35) {
    signals.push({
      id: 'high-risk-cage',
      severity: worstCage.avgRiskScore > 50 ? 'high' : 'medium',
      title: `${worstCage.label} has elevated risk`,
      detail: `Average risk score ${worstCage.avgRiskScore.toFixed(1)} — difficulty ${worstCage.difficulty}/5`,
    });
  }

  // 2. Slowest operator: operator with highest avg reaction time
  const leaderboard = getOperatorLeaderboard(sessions);
  const slowest = leaderboard.reduce((a, b) =>
    a.reactionTimeSeconds > b.reactionTimeSeconds ? a : b,
  );
  if (slowest.reactionTimeSeconds > 4.0) {
    signals.push({
      id: 'slow-operator',
      severity: slowest.reactionTimeSeconds > 5.5 ? 'high' : 'medium',
      title: `${slowest.operatorName} has slow reaction time`,
      detail: `Average ${slowest.reactionTimeSeconds.toFixed(1)}s — well above site target of 3.0s`,
    });
  }

  // 3. Strategy deviation: operator with lowest adherence
  const lowestAdherence = leaderboard.reduce((a, b) =>
    a.adherenceScore < b.adherenceScore ? a : b,
  );
  if (lowestAdherence.adherenceScore < 78) {
    signals.push({
      id: 'strategy-deviation',
      severity: lowestAdherence.adherenceScore < 70 ? 'high' : 'medium',
      title: `${lowestAdherence.operatorName} deviates from feeding strategy`,
      detail: `Adherence ${lowestAdherence.adherenceScore.toFixed(1)}% — review recommended`,
    });
  }

  // 4. FCR concern: any operator with FCR above threshold
  const highFCR = leaderboard.filter(r => r.estimatedFCR > 1.25);
  if (highFCR.length > 0) {
    const worst = highFCR.reduce((a, b) => a.estimatedFCR > b.estimatedFCR ? a : b);
    signals.push({
      id: 'high-fcr',
      severity: worst.estimatedFCR > 1.35 ? 'high' : 'medium',
      title: `${worst.operatorName} has high estimated FCR`,
      detail: `FCR ${worst.estimatedFCR.toFixed(2)} — ${highFCR.length} operator${highFCR.length > 1 ? 's' : ''} above 1.25 threshold`,
    });
  }

  // 5. Consistency warning: operator with lowest consistency
  const leastConsistent = leaderboard.reduce((a, b) =>
    a.consistencyScore < b.consistencyScore ? a : b,
  );
  if (leastConsistent.consistencyScore < 65) {
    signals.push({
      id: 'low-consistency',
      severity: leastConsistent.consistencyScore < 55 ? 'high' : 'medium',
      title: `${leastConsistent.operatorName} shows inconsistent performance`,
      detail: `Consistency ${leastConsistent.consistencyScore.toFixed(1)}% — high day-to-day variance`,
    });
  }

  return signals;
}
