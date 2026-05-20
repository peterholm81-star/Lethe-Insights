-- =============================================================================
-- DEV SEED: Non-Feeding Lethe Insights mood aggregates
-- =============================================================================
-- Seeds confession_metrics_daily for 120 days across all major regions/cities.
-- Uses deterministic upserts instead of deletes because the table has no safe
-- synthetic marker column.
--
-- This file is intended for local/dev databases only.
-- =============================================================================

BEGIN;

INSERT INTO public.confession_metrics_daily (
  date,
  time_bucket,
  region,
  country_code,
  city_code,
  mood_bucket,
  count,
  created_at,
  updated_at
)
SELECT
  d.date::date,
  tb.time_bucket,
  geo.region,
  geo.country_code,
  geo.city_code,
  mood.mood_bucket,
  GREATEST(1, (
    mood.base_count
    * geo.volume_mod
    * tb.modifier
    * geo.city_mod
    * CASE EXTRACT(DOW FROM d.date)
        WHEN 0 THEN 1.10
        WHEN 6 THEN 1.18
        WHEN 5 THEN 1.08
        ELSE 1.0
      END
    * CASE
        WHEN geo.region = 'Europe' AND mood.mood_bucket IN ('anxiety', 'loneliness') THEN 1.22
        WHEN geo.region = 'North America' AND mood.mood_bucket IN ('anger', 'anxiety') THEN 1.12
        WHEN geo.region = 'Asia' AND mood.mood_bucket IN ('calm', 'hope') THEN 1.30
        WHEN geo.region = 'South America' AND mood.mood_bucket IN ('joy', 'gratitude', 'love') THEN 1.35
        WHEN geo.region = 'Africa' AND mood.mood_bucket = 'hope' THEN 1.40
        WHEN geo.region = 'Oceania' AND mood.mood_bucket IN ('calm', 'love') THEN 1.45
        WHEN geo.region = 'Middle East' AND mood.mood_bucket IN ('hope', 'anxiety') THEN 1.18
        ELSE 1.0
      END
    * (1.0 + 0.08 * sin((current_date - d.date::date) * 0.22))
    * (1.0 + CASE
        WHEN mood.is_positive THEN 0.0015
        ELSE -0.0012
      END * (120 - (current_date - d.date::date)))
  )::int) AS count,
  now(),
  now()
FROM
  generate_series(current_date - 119, current_date, '1 day'::interval) AS d(date)
CROSS JOIN (
  VALUES
    ('night', 0.55),
    ('morning', 0.85),
    ('afternoon', 1.0),
    ('evening', 1.28)
) AS tb(time_bucket, modifier)
CROSS JOIN (
  VALUES
    ('Europe',        'GB', 'LON', 1.8, 1.3),
    ('Europe',        'FR', 'PAR', 1.8, 1.2),
    ('Europe',        'DE', 'BER', 1.8, 1.1),
    ('Europe',        'NO', 'OSL', 1.8, 0.9),
    ('Europe',        'ES', 'MAD', 1.8, 0.95),
    ('North America', 'US', 'NYC', 2.0, 1.4),
    ('North America', 'US', 'LAX', 2.0, 1.2),
    ('North America', 'CA', 'TOR', 2.0, 1.0),
    ('North America', 'MX', 'MEX', 2.0, 0.85),
    ('North America', 'CA', 'VAN', 2.0, 0.8),
    ('Asia',          'JP', 'TYO', 1.5, 1.2),
    ('Asia',          'KR', 'SEL', 1.5, 1.0),
    ('Asia',          'SG', 'SIN', 1.5, 0.95),
    ('Asia',          'IN', 'BOM', 1.5, 1.05),
    ('Asia',          'HK', 'HKG', 1.5, 0.9),
    ('South America', 'BR', 'SAO', 1.2, 1.2),
    ('South America', 'AR', 'BUE', 1.2, 1.0),
    ('South America', 'CO', 'BOG', 1.2, 0.9),
    ('Africa',        'ZA', 'JNB', 0.85, 1.1),
    ('Africa',        'NG', 'LOS', 0.85, 1.0),
    ('Africa',        'KE', 'NBO', 0.85, 0.9),
    ('Oceania',       'AU', 'SYD', 0.65, 1.2),
    ('Oceania',       'AU', 'MEL', 0.65, 1.0),
    ('Oceania',       'NZ', 'AKL', 0.65, 0.9),
    ('Middle East',   'AE', 'DXB', 0.95, 1.15),
    ('Middle East',   'IL', 'TLV', 0.95, 1.0),
    ('Middle East',   'SA', 'RUH', 0.95, 0.85)
) AS geo(region, country_code, city_code, volume_mod, city_mod)
CROSS JOIN (
  VALUES
    ('calm',       4, true),
    ('joy',        3, true),
    ('love',       3, true),
    ('hope',       3, true),
    ('gratitude',  2, true),
    ('confidence', 2, true),
    ('anxiety',    2, false),
    ('sadness',    2, false),
    ('anger',      1, false),
    ('loneliness', 2, false),
    ('desire',     1, false),
    ('shame',      1, false)
) AS mood(mood_bucket, base_count, is_positive)
ON CONFLICT (date, time_bucket, region, country_code, city_code, mood_bucket)
DO UPDATE SET
  count = EXCLUDED.count,
  updated_at = now();

COMMIT;
