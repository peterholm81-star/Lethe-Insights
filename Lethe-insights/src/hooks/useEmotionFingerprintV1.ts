import { useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { scopeKey, scopeToRpc } from '../engine/trends/scopeUtils';
import { useComparePair } from '../engine/compare';
import type { TrendScope, EmotionFingerprintRow } from '../engine/trends/types';

export type { EmotionFingerprintRow };

export interface UseEmotionFingerprintV1Result {
  rowsA: EmotionFingerprintRow[];
  rowsB: EmotionFingerprintRow[] | null;
  loading: boolean;
  error: string | null;
}

// =============================================================================
// INTERNALS
// =============================================================================

function normalize(rows: Record<string, unknown>[]): EmotionFingerprintRow[] {
  return (rows ?? []).map(r => ({
    monthStart: String(r.month_start ?? ''),
    emotion: String(r.emotion ?? '').toLowerCase(),
    count: Number(r.count ?? 0),
  }));
}

async function fetchOne(scope: TrendScope, endDate: string): Promise<EmotionFingerprintRow[]> {
  const res = await supabase.rpc('get_emotion_fingerprint_v1', {
    ...scopeToRpc(scope),
    p_days: 365,
    p_end_date: endDate,
  });
  if (res.error) throw res.error;
  return normalize(res.data ?? []);
}

// =============================================================================
// HOOK
// =============================================================================

export function useEmotionFingerprintV1(
  scopeA: TrendScope,
  scopeB: TrendScope | null = null,
): UseEmotionFingerprintV1Result {
  const fetcher = useCallback(
    (scope: TrendScope) => {
      const endDate = new Date().toISOString().slice(0, 10);
      return fetchOne(scope, endDate);
    },
    [],
  );

  const { a, b, loading, error } = useComparePair<TrendScope, EmotionFingerprintRow[]>({
    scopeA,
    scopeB,
    fetcher,
    keyFn: scopeKey,
    defaultValue: [],
  });

  return { rowsA: a, rowsB: b, loading, error };
}
