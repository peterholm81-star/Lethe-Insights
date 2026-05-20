import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';

const HOOK_NAME = 'MOOD_PULSE_BY_COUNTRY';

export interface CountryPulseData {
  countryCode: string;
  balanceScore: number;
  prevBalanceScore: number;
  deltaBalanceScore: number;
  positiveShare: number;
  negativeShare: number;
  totalConfessions: number;
}

export interface UseMoodPulseByCountryResult {
  data: CountryPulseData[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

const REGION_COUNTRIES: Record<string, string[]> = {
  'Europe': ['GB', 'FR', 'DE', 'NO', 'ES'],
  'North America': ['US', 'CA', 'MX'],
  'Asia': ['JP', 'KR', 'SG', 'IN', 'HK'],
  'South America': ['BR', 'AR', 'CO'],
  'Africa': ['ZA', 'NG', 'KE'],
  'Oceania': ['AU', 'NZ'],
  'Middle East': ['AE', 'IL', 'SA'],
};

function rangeToDays(range: string): number {
  switch (range) {
    case '24h': return 1;
    case '7d': return 7;
    case '30d': return 30;
    default: return 7;
  }
}

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

export function useMoodPulseByCountry(
  timeRange: string,
  region: string | null,
): UseMoodPulseByCountryResult {
  const [data, setData] = useState<CountryPulseData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cacheRef = useRef<Map<string, CountryPulseData[]>>(new Map());
  const inFlightRef = useRef(false);

  const countries = useMemo(() => (
    region && region !== 'Global' ? (REGION_COUNTRIES[region] ?? []) : []
  ), [region]);

  const fetchData = useCallback(async (force: boolean = false) => {
    const key = `${timeRange}|${region ?? 'none'}`;

    if (!region || region === 'Global' || countries.length === 0) {
      setData([]);
      setLoading(false);
      setError(null);
      return;
    }

    if (!force && cacheRef.current.has(key)) {
      setData(cacheRef.current.get(key) ?? []);
      setLoading(false);
      setError(null);
      return;
    }

    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - rangeToDays(timeRange) + 1);

      const rows = await Promise.all(
        countries.map(async (countryCode) => {
          const { data: rpcData, error: rpcError } = await supabase.rpc('rpc_get_mood_pulse', {
            p_start_date: formatDate(startDate),
            p_end_date: formatDate(endDate),
            p_region: null,
            p_country_code: countryCode,
            p_city_code: null,
          });

          if (rpcError) {
            throw new Error(`${HOOK_NAME} ${countryCode}: ${rpcError.message}`);
          }

          const row = Array.isArray(rpcData) && rpcData.length > 0 ? rpcData[0] : null;
          return {
            countryCode,
            balanceScore: Number(row?.balance_score) || 0,
            prevBalanceScore: Number(row?.prev_balance_score) || 0,
            deltaBalanceScore: Number(row?.delta_balance_score) || 0,
            positiveShare: Number(row?.positive_share) || 0,
            negativeShare: Number(row?.negative_share) || 0,
            totalConfessions: Number(row?.total_confessions) || 0,
          } satisfies CountryPulseData;
        }),
      );

      cacheRef.current.set(key, rows);
      setData(rows);
      setLoading(false);
      setError(null);
    } catch (err: unknown) {
      if (import.meta.env.DEV) {
        console.error(`[${HOOK_NAME}] Fetch error:`, err);
      }
      const message = err instanceof Error ? err.message : 'Failed to load country mood data';
      setError(message);
      setData([]);
      setLoading(false);
    } finally {
      inFlightRef.current = false;
    }
  }, [countries, region, timeRange]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refetch = useCallback(() => {
    fetchData(true);
  }, [fetchData]);

  return { data, loading, error, refetch };
}
