// Lethe Insights — Trends Engine
// ================================
// Barrel re-exports for engine/trends module.

export type {
  TrendScope,
  TrendScopeData,
  TrendComparisonRow,
  TrendlinePoint,
  ComparisonData,
  ScopeSummary,
  MoverRow,
  EmotionFingerprintRow,
  YearWheelMonth,
} from './types';

export { scopeKey, scopeToRegion, scopeToRpc } from './scopeUtils';
export type { ScopeRpcParams } from './scopeUtils';

export { sortedGlobal, getSpikes, getGeoMovers, getTrendByMetric } from './derived';
export type { GeoMoversResult } from './derived';

export { toCalendar, findMarkers, getGlyphs } from './seasonality';
export type { MarkerSet } from './seasonality';

export { buildSeries, pickEmotions } from './fingerprint';
export type { EmotionSeries } from './fingerprint';

export { deriveSignals } from './signals';
export type { SignalCardData } from './signals';
