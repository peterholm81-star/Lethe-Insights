// Feeding Insights Engine
// =======================
// Barrel re-exports for the aquaculture feeding analytics module.

// Types
export type {
  FeedingScope,
  FeedingOperator,
  FeedingCage,
  FeedingSession,
  FeedingOverviewMetrics,
  OperatorLeaderboardRow,
  CageComparisonRow,
  FeedingTrendPoint,
  RiskSignal,
} from './types';

// Mock data
export { OPERATORS, CAGES, SESSIONS } from './mockData';

// Derived analytics (legacy — uses session-level adherence/consistency fields)
export {
  getFeedingOverviewMetrics,
  getOperatorLeaderboard,
  getCageComparison,
  getFeedingTrend,
  getRiskSignals,
} from './derived';

// Cage-day strategy compliance model (source of truth)
export {
  DEFAULT_TARGETS,
  STRAT_LABELS,
  STRAT_RULE_COUNT,
  evalCageDay,
  cageDayScore,
  cageDayRuleRates,
  cageDayCompliance,
  deriveStrategi,
  statusOf,
  fmtKl,
} from './strategy';
export type {
  StrategyTargets,
  TimeRule,
  NumericRule,
  StratPoint,
  CageDayStatus,
} from './strategy';
