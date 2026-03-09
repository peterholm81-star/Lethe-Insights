// Lethe Insights — Trends Engine: Domain Types
// ==============================================
// Pure types shared by all Trends hooks and components.
// No React or runtime dependencies.

export type TrendScope =
  | { type: 'global' }
  | { type: 'region'; region: string }
  | { type: 'country'; country: string };

export interface TrendComparisonRow {
  scopeKey: string;
  metricKey: string;
  current: number;
  previous: number;
  deltaAbs: number;
  deltaPct: number | null;
}

export interface TrendlinePoint {
  day: string;
  metricKey: string;
  value: number;
}

export interface TrendScopeData {
  global: TrendComparisonRow[];
  countries: TrendComparisonRow[];
  trendline: TrendlinePoint[];
}

export interface ComparisonData {
  rows: TrendComparisonRow[];
}

export interface ScopeSummary {
  d7: ComparisonData | null;
  d30: ComparisonData | null;
}

export interface MoverRow {
  tag: string;
  current7d: number;
  baseline28d: number;
  deltaPct: number | null;
  status: 'rising' | 'falling' | 'emerging';
}

export interface EmotionFingerprintRow {
  monthStart: string;
  emotion: string;
  count: number;
}

export interface YearWheelMonth {
  monthStart: string;
  sessions: number;
  posts: number;
  postsPerSession: number | null;
  moodPos: number;
  moodNeg: number;
  moodBalance: number | null;
}
