-- =============================================================================
-- DEV RESET: Non-Feeding Lethe Insights only
-- =============================================================================
-- SAFE SCOPE:
-- - Deletes only explicitly marked synthetic/dev rows
-- - Leaves Feeding completely untouched
-- - Does NOT delete mood aggregates automatically (no safe marker exists there)
--
-- Markers used:
-- - event_logs.session_hash LIKE 'seed_insights_%'
-- - confessions.is_demo = true
-- - confession_reports.details LIKE '[seed_insights]%'
-- - moderation_actions.context->>'source' = 'seed_insights'
--
-- Run manually on a local/dev DB only.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Remove moderation actions created by the dev seed
-- ---------------------------------------------------------------------------
DELETE FROM public.moderation_actions
WHERE COALESCE(context->>'source', '') = 'seed_insights';

-- ---------------------------------------------------------------------------
-- 2. Remove report rows tied to demo confessions or explicit seed marker
-- ---------------------------------------------------------------------------
DELETE FROM public.confession_reports
WHERE details LIKE '[seed_insights]%'
   OR confession_id IN (
     SELECT id FROM public.confessions WHERE is_demo = true
   );

-- ---------------------------------------------------------------------------
-- 3. Remove demo confessions
-- ---------------------------------------------------------------------------
DELETE FROM public.confessions
WHERE is_demo = true;

-- ---------------------------------------------------------------------------
-- 4. Remove synthetic event logs
-- ---------------------------------------------------------------------------
DELETE FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%';

-- ---------------------------------------------------------------------------
-- 5. Clean legacy demo-only tables if they exist
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'daily_metrics'
      AND column_name = 'is_demo'
  ) THEN
    EXECUTE 'DELETE FROM public.daily_metrics WHERE is_demo = true';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'demo_events'
      AND column_name = 'is_demo'
  ) THEN
    EXECUTE 'DELETE FROM public.demo_events WHERE is_demo = true';
  END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------------
-- Optional narrow mood cleanup
-- ---------------------------------------------------------------------------
-- No safe synthetic marker exists on public.confession_metrics_daily.
-- The dev seed uses deterministic upserts instead of hard deletes.
-- If you MUST wipe mood seed data in a disposable dev DB, uncomment and adjust:
--
-- DELETE FROM public.confession_metrics_daily
-- WHERE date >= current_date - 119
--   AND region IN ('Europe','North America','Asia','South America','Africa','Oceania','Middle East')
--   AND city_code IN ('LON','PAR','BER','OSL','MAD','NYC','LAX','TOR','MEX','VAN',
--                     'TYO','SEL','SIN','BOM','HKG','SAO','BUE','BOG','JNB','LOS',
--                     'NBO','SYD','MEL','AKL','DXB','TLV','RUH','UNKNOWN');
