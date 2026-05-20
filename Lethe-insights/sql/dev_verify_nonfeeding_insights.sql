-- =============================================================================
-- VERIFY: Non-Feeding Lethe Insights synthetic seed
-- =============================================================================

-- Event log coverage
SELECT 'seed_event_logs_rows' AS metric, COUNT(*)::bigint AS value
FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%';

SELECT 'seed_sessions_120d' AS metric, COUNT(DISTINCT session_hash)::bigint AS value
FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%'
  AND day_bucket >= current_date - 119;

SELECT region, COUNT(DISTINCT session_hash)::bigint AS sessions
FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%'
  AND day_bucket >= current_date - 119
GROUP BY region
ORDER BY sessions DESC;

SELECT event_name, COUNT(*)::bigint AS rows
FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%'
  AND day_bucket >= current_date - 119
GROUP BY event_name
ORDER BY rows DESC;

SELECT emotion_bucket, COUNT(*)::bigint AS rows
FROM public.event_logs
WHERE session_hash LIKE 'seed_insights_%'
  AND day_bucket >= current_date - 119
  AND event_name = 'post_success'
GROUP BY emotion_bucket
ORDER BY rows DESC
LIMIT 12;

-- Reports / moderation
SELECT 'demo_confessions' AS metric, COUNT(*)::bigint AS value
FROM public.confessions
WHERE is_demo = true;

SELECT 'demo_reports' AS metric, COUNT(*)::bigint AS value
FROM public.confession_reports
WHERE details LIKE '[seed_insights]%';

SELECT 'seed_moderation_actions' AS metric, COUNT(*)::bigint AS value
FROM public.moderation_actions
WHERE COALESCE(context->>'source', '') = 'seed_insights';

-- Mood coverage
SELECT region, COUNT(DISTINCT date)::int AS days, SUM(count)::bigint AS total_confessions
FROM public.confession_metrics_daily
WHERE date >= current_date - 119
GROUP BY region
ORDER BY total_confessions DESC;
