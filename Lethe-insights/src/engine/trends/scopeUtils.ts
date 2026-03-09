// Lethe Insights — Trends Engine: Scope Utilities
// =================================================
// Pure helper functions for TrendScope manipulation.
// No React or runtime dependencies.

import type { TrendScope } from './types';

export function scopeKey(s: TrendScope | null): string {
  if (!s) return '';
  if (s.type === 'global') return 'global';
  if (s.type === 'region') return `region:${s.region}`;
  return `country:${s.country}`;
}

export function scopeToRegion(s: TrendScope): string | null {
  if (s.type === 'region') return s.region;
  return null;
}

export interface ScopeRpcParams {
  p_scope: string;
  p_region: string | null;
  p_country: string | null;
  p_city: string | null;
}

export function scopeToRpc(s: TrendScope): ScopeRpcParams {
  if (s.type === 'region')
    return { p_scope: 'region', p_region: s.region, p_country: null, p_city: null };
  if (s.type === 'country')
    return { p_scope: 'country', p_region: null, p_country: s.country, p_city: null };
  return { p_scope: 'global', p_region: null, p_country: null, p_city: null };
}
