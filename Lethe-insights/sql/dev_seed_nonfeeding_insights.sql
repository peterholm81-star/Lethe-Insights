-- =============================================================================
-- DEV SEED: Non-Feeding Lethe Insights source data
-- =============================================================================
-- Seeds fresh synthetic data for:
-- - event_logs
-- - confessions
-- - confession_reports
-- - moderation_actions
--
-- EXPLICITLY EXCLUDES:
-- - Feeding prototype / feeding frontend-only module
--
-- Characteristics:
-- - Deterministic (setseed)
-- - 120 days of time-series coverage
-- - Multi-region / multi-country / multi-city spread
-- - Trends / monetization / reports / overview / engagement friendly
-- - All event_logs rows marked with session_hash LIKE 'seed_insights_%'
-- - All confessions marked with is_demo = true
-- - All report/action rows marked with source = seed_insights
-- =============================================================================

BEGIN;

SELECT setseed(0.424242);

-- ---------------------------------------------------------------------------
-- Preflight checks
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'event_logs'
  ) THEN
    RAISE EXCEPTION 'Missing table: public.event_logs';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_logs' AND column_name = 'emotion_bucket'
  ) THEN
    RAISE EXCEPTION 'Missing column: public.event_logs.emotion_bucket';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'confessions'
  ) THEN
    RAISE EXCEPTION 'Missing table: public.confessions';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'confession_reports'
  ) THEN
    RAISE EXCEPTION 'Missing table: public.confession_reports';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'moderation_actions'
  ) THEN
    RAISE EXCEPTION 'Missing table: public.moderation_actions';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Seed event_logs
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_start_date date := current_date - 119;
  v_end_date   date := current_date;

  v_day date;
  v_sessions_today integer;
  v_sess_idx integer;
  v_page_idx integer;

  v_session_hash text;
  v_region text;
  v_country_code text;
  v_city_code text;
  v_mode text;
  v_geo_rand float;
  v_mode_rand float;
  v_base_time timestamptz;
  v_event_time timestamptz;
  v_time_bucket integer;
  v_event_hour integer;
  v_page_count integer;
  v_has_post_attempt boolean;
  v_has_post_success boolean;
  v_has_ad_shown boolean;
  v_continues_after_ad boolean;
  v_ad_time timestamptz;
  v_emotion text;
  v_day_index integer := 0;
BEGIN
  FOR v_day IN
    SELECT generate_series(v_start_date, v_end_date, '1 day'::interval)::date
  LOOP
    v_day_index := v_day_index + 1;

    -- Volume pattern: weekday/weekend rhythm + broad seasonality + recent lift
    v_sessions_today := 180
      + CASE EXTRACT(DOW FROM v_day)
          WHEN 0 THEN 35   -- Sunday
          WHEN 5 THEN 20   -- Friday
          WHEN 6 THEN 45   -- Saturday
          ELSE 0
        END
      + ROUND(25 * sin(v_day_index * 0.17))::int
      + CASE
          WHEN v_day >= current_date - 14 THEN 18
          WHEN v_day >= current_date - 45 THEN 8
          ELSE 0
        END;

    FOR v_sess_idx IN 1..v_sessions_today LOOP
      v_session_hash := 'seed_insights_' || md5(v_day::text || '_' || v_sess_idx::text);

      -- Geo distribution
      v_geo_rand := random();
      IF v_geo_rand < 0.27 THEN
        v_region := 'Europe';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'LON'; v_country_code := 'GB';
          WHEN 1 THEN v_city_code := 'PAR'; v_country_code := 'FR';
          WHEN 2 THEN v_city_code := 'BER'; v_country_code := 'DE';
          WHEN 3 THEN v_city_code := 'OSL'; v_country_code := 'NO';
          ELSE   v_city_code := 'MAD'; v_country_code := 'ES';
        END CASE;
      ELSIF v_geo_rand < 0.50 THEN
        v_region := 'North America';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'NYC'; v_country_code := 'US';
          WHEN 1 THEN v_city_code := 'LAX'; v_country_code := 'US';
          WHEN 2 THEN v_city_code := 'TOR'; v_country_code := 'CA';
          WHEN 3 THEN v_city_code := 'MEX'; v_country_code := 'MX';
          ELSE   v_city_code := 'VAN'; v_country_code := 'CA';
        END CASE;
      ELSIF v_geo_rand < 0.67 THEN
        v_region := 'Asia';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'TYO'; v_country_code := 'JP';
          WHEN 1 THEN v_city_code := 'SEL'; v_country_code := 'KR';
          WHEN 2 THEN v_city_code := 'SIN'; v_country_code := 'SG';
          WHEN 3 THEN v_city_code := 'BOM'; v_country_code := 'IN';
          ELSE   v_city_code := 'HKG'; v_country_code := 'HK';
        END CASE;
      ELSIF v_geo_rand < 0.77 THEN
        v_region := 'South America';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'SAO'; v_country_code := 'BR';
          WHEN 1 THEN v_city_code := 'BUE'; v_country_code := 'AR';
          ELSE   v_city_code := 'BOG'; v_country_code := 'CO';
        END CASE;
      ELSIF v_geo_rand < 0.85 THEN
        v_region := 'Africa';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'JNB'; v_country_code := 'ZA';
          WHEN 1 THEN v_city_code := 'LOS'; v_country_code := 'NG';
          ELSE   v_city_code := 'NBO'; v_country_code := 'KE';
        END CASE;
      ELSIF v_geo_rand < 0.92 THEN
        v_region := 'Oceania';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'SYD'; v_country_code := 'AU';
          WHEN 1 THEN v_city_code := 'MEL'; v_country_code := 'AU';
          ELSE   v_city_code := 'AKL'; v_country_code := 'NZ';
        END CASE;
      ELSIF v_geo_rand < 0.98 THEN
        v_region := 'Middle East';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'DXB'; v_country_code := 'AE';
          WHEN 1 THEN v_city_code := 'TLV'; v_country_code := 'IL';
          ELSE   v_city_code := 'RUH'; v_country_code := 'SA';
        END CASE;
      ELSE
        v_region := 'Unknown';
        v_city_code := 'UNKNOWN';
        v_country_code := 'ZZ';
      END IF;

      -- Mode mix
      v_mode_rand := random();
      IF v_mode_rand < 0.52 THEN
        v_mode := 'world';
      ELSIF v_mode_rand < 0.84 THEN
        v_mode := 'near';
      ELSE
        v_mode := 'somewhere';
      END IF;

      -- Time of day: evening-heavy but not exclusively
      v_event_hour := CASE
        WHEN random() < 0.15 THEN 7 + (random() * 3)::int
        WHEN random() < 0.45 THEN 12 + (random() * 4)::int
        ELSE 18 + (random() * 7)::int
      END;
      IF v_event_hour >= 24 THEN
        v_event_hour := v_event_hour - 24;
      END IF;

      v_base_time := v_day
        + (v_event_hour || ' hours')::interval
        + ((random() * 60)::int || ' minutes')::interval
        + ((random() * 60)::int || ' seconds')::interval;

      v_time_bucket := CASE
        WHEN EXTRACT(HOUR FROM v_base_time) BETWEEN 6 AND 11 THEN 1
        WHEN EXTRACT(HOUR FROM v_base_time) BETWEEN 12 AND 17 THEN 2
        WHEN EXTRACT(HOUR FROM v_base_time) BETWEEN 18 AND 21 THEN 3
        ELSE 4
      END;

      INSERT INTO public.event_logs (
        event_name, created_at, day_bucket, time_bucket,
        session_hash, country_code, region, city_code, mode
      ) VALUES (
        'session_start', v_base_time, v_day, v_time_bucket,
        v_session_hash, v_country_code, v_region, v_city_code, v_mode
      );

      v_event_time := v_base_time + ((random() * 5 + 1) || ' seconds')::interval;

      -- Page fetches
      IF random() < 0.12 THEN
        v_page_count := 14 + (random() * 12)::int;
      ELSIF random() < 0.30 THEN
        v_page_count := 1 + (random() * 3)::int;
      ELSE
        v_page_count := 4 + (random() * 7)::int;
      END IF;

      v_has_ad_shown := FALSE;
      v_ad_time := NULL;

      FOR v_page_idx IN 1..v_page_count LOOP
        v_event_hour := EXTRACT(HOUR FROM v_event_time)::int;
        v_time_bucket := CASE
          WHEN v_event_hour BETWEEN 6 AND 11 THEN 1
          WHEN v_event_hour BETWEEN 12 AND 17 THEN 2
          WHEN v_event_hour BETWEEN 18 AND 21 THEN 3
          ELSE 4
        END;

        INSERT INTO public.event_logs (
          event_name, created_at, day_bucket, time_bucket,
          session_hash, country_code, region, city_code, mode
        ) VALUES (
          'page_fetch', v_event_time, v_day, v_time_bucket,
          v_session_hash, v_country_code, v_region, v_city_code, v_mode
        );

        IF v_page_idx = 6 AND NOT v_has_ad_shown THEN
          v_ad_time := v_event_time + ((random() * 3 + 1) || ' seconds')::interval;
          INSERT INTO public.event_logs (
            event_name, created_at, day_bucket, time_bucket,
            session_hash, country_code, region, city_code, mode
          ) VALUES (
            'ad_shown', v_ad_time, v_day,
            CASE
              WHEN EXTRACT(HOUR FROM v_ad_time) BETWEEN 6 AND 11 THEN 1
              WHEN EXTRACT(HOUR FROM v_ad_time) BETWEEN 12 AND 17 THEN 2
              WHEN EXTRACT(HOUR FROM v_ad_time) BETWEEN 18 AND 21 THEN 3
              ELSE 4
            END,
            v_session_hash, v_country_code, v_region, v_city_code, v_mode
          );
          v_has_ad_shown := TRUE;
          v_continues_after_ad := random() < 0.72;
          IF NOT v_continues_after_ad THEN
            EXIT;
          END IF;
        END IF;

        v_event_time := v_event_time + ((random() * 35 + 5) || ' seconds')::interval;
      END LOOP;

      -- Posting funnel
      v_has_post_attempt := random() < CASE
        WHEN v_region = 'South America' THEN 0.38
        WHEN v_region = 'Asia' THEN 0.34
        WHEN v_region = 'Europe' THEN 0.30
        ELSE 0.28
      END;

      IF v_has_post_attempt THEN
        v_event_time := v_event_time + ((random() * 25 + 8) || ' seconds')::interval;

        INSERT INTO public.event_logs (
          event_name, created_at, day_bucket, time_bucket,
          session_hash, country_code, region, city_code, mode
        ) VALUES (
          'post_attempt', v_event_time, v_day,
          CASE
            WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 6 AND 11 THEN 1
            WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 12 AND 17 THEN 2
            WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 18 AND 21 THEN 3
            ELSE 4
          END,
          v_session_hash, v_country_code, v_region, v_city_code, v_mode
        );

        v_has_post_success := random() < 0.71;
        IF v_has_post_success THEN
          v_event_time := v_event_time + ((random() * 4 + 1) || ' seconds')::interval;

          -- Emotion bucket mix for Trends/Mood cross-story
          IF v_region = 'Europe' THEN
            v_emotion := CASE
              WHEN random() < 0.24 THEN 'anxiety'
              WHEN random() < 0.41 THEN 'loneliness'
              WHEN random() < 0.56 THEN 'hope'
              WHEN random() < 0.69 THEN 'calm'
              WHEN random() < 0.80 THEN 'gratitude'
              WHEN random() < 0.89 THEN 'anger'
              ELSE 'desire'
            END;
          ELSIF v_region = 'North America' THEN
            v_emotion := CASE
              WHEN random() < 0.20 THEN 'anxiety'
              WHEN random() < 0.34 THEN 'anger'
              WHEN random() < 0.49 THEN 'hope'
              WHEN random() < 0.62 THEN 'relief' -- fallback below
              WHEN random() < 0.75 THEN 'confidence'
              ELSE 'joy'
            END;
            IF v_emotion = 'relief' THEN v_emotion := 'joy'; END IF;
          ELSIF v_region = 'Asia' THEN
            v_emotion := CASE
              WHEN random() < 0.30 THEN 'calm'
              WHEN random() < 0.50 THEN 'hope'
              WHEN random() < 0.65 THEN 'desire'
              WHEN random() < 0.77 THEN 'gratitude'
              WHEN random() < 0.88 THEN 'anxiety'
              ELSE 'love'
            END;
          ELSIF v_region = 'South America' THEN
            v_emotion := CASE
              WHEN random() < 0.32 THEN 'joy'
              WHEN random() < 0.52 THEN 'gratitude'
              WHEN random() < 0.67 THEN 'love'
              WHEN random() < 0.79 THEN 'hope'
              WHEN random() < 0.90 THEN 'calm'
              ELSE 'desire'
            END;
          ELSIF v_region = 'Africa' THEN
            v_emotion := CASE
              WHEN random() < 0.30 THEN 'hope'
              WHEN random() < 0.50 THEN 'gratitude'
              WHEN random() < 0.64 THEN 'calm'
              WHEN random() < 0.78 THEN 'joy'
              WHEN random() < 0.90 THEN 'loneliness'
              ELSE 'anxiety'
            END;
          ELSIF v_region = 'Oceania' THEN
            v_emotion := CASE
              WHEN random() < 0.36 THEN 'calm'
              WHEN random() < 0.58 THEN 'love'
              WHEN random() < 0.74 THEN 'joy'
              WHEN random() < 0.87 THEN 'gratitude'
              ELSE 'hope'
            END;
          ELSE
            v_emotion := CASE
              WHEN random() < 0.24 THEN 'hope'
              WHEN random() < 0.42 THEN 'anxiety'
              WHEN random() < 0.58 THEN 'calm'
              WHEN random() < 0.72 THEN 'gratitude'
              WHEN random() < 0.86 THEN 'anger'
              ELSE 'desire'
            END;
          END IF;

          INSERT INTO public.event_logs (
            event_name, created_at, day_bucket, time_bucket,
            session_hash, country_code, region, city_code, mode, emotion_bucket
          ) VALUES (
            'post_success', v_event_time, v_day,
            CASE
              WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 6 AND 11 THEN 1
              WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 12 AND 17 THEN 2
              WHEN EXTRACT(HOUR FROM v_event_time) BETWEEN 18 AND 21 THEN 3
              ELSE 4
            END,
            v_session_hash, v_country_code, v_region, v_city_code, v_mode, v_emotion
          );
        END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Seed confessions + reports + moderation actions
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_start_date date := current_date - 119;
  v_end_date   date := current_date;
  v_day date;
  v_conf_idx integer;
  v_report_idx integer;
  v_confessions_today integer;
  v_geo_rand float;
  v_region text;
  v_city_code text;
  v_lat double precision;
  v_lng double precision;
  v_text text;
  v_intent text;
  v_lang text;
  v_created_at timestamptz;
  v_confession_id uuid;
  v_report_id uuid;
  v_reason text;
  v_report_count integer;
  v_report_prob numeric;
  v_action text;
  v_day_index integer := 0;
  v_is_hidden boolean;
BEGIN
  FOR v_day IN
    SELECT generate_series(v_start_date, v_end_date, '1 day'::interval)::date
  LOOP
    v_day_index := v_day_index + 1;
    v_confessions_today := 16
      + CASE EXTRACT(DOW FROM v_day) WHEN 5 THEN 4 WHEN 6 THEN 6 WHEN 0 THEN 5 ELSE 0 END
      + ROUND(3 * sin(v_day_index * 0.19))::int;

    FOR v_conf_idx IN 1..v_confessions_today LOOP
      v_geo_rand := random();
      IF v_geo_rand < 0.24 THEN
        v_region := 'Europe';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'LON'; v_lat := 51.5074; v_lng := -0.1278;
          WHEN 1 THEN v_city_code := 'PAR'; v_lat := 48.8566; v_lng := 2.3522;
          WHEN 2 THEN v_city_code := 'BER'; v_lat := 52.5200; v_lng := 13.4050;
          WHEN 3 THEN v_city_code := 'OSL'; v_lat := 59.9139; v_lng := 10.7522;
          ELSE      v_city_code := 'MAD'; v_lat := 40.4168; v_lng := -3.7038;
        END CASE;
      ELSIF v_geo_rand < 0.46 THEN
        v_region := 'North America';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'NYC'; v_lat := 40.7128; v_lng := -74.0060;
          WHEN 1 THEN v_city_code := 'LAX'; v_lat := 34.0522; v_lng := -118.2437;
          WHEN 2 THEN v_city_code := 'TOR'; v_lat := 43.6532; v_lng := -79.3832;
          WHEN 3 THEN v_city_code := 'MEX'; v_lat := 19.4326; v_lng := -99.1332;
          ELSE      v_city_code := 'VAN'; v_lat := 49.2827; v_lng := -123.1207;
        END CASE;
      ELSIF v_geo_rand < 0.63 THEN
        v_region := 'Asia';
        CASE (random() * 4)::int
          WHEN 0 THEN v_city_code := 'TYO'; v_lat := 35.6762; v_lng := 139.6503;
          WHEN 1 THEN v_city_code := 'SEL'; v_lat := 37.5665; v_lng := 126.9780;
          WHEN 2 THEN v_city_code := 'SIN'; v_lat := 1.3521;  v_lng := 103.8198;
          WHEN 3 THEN v_city_code := 'BOM'; v_lat := 19.0760; v_lng := 72.8777;
          ELSE      v_city_code := 'HKG'; v_lat := 22.3193; v_lng := 114.1694;
        END CASE;
      ELSIF v_geo_rand < 0.73 THEN
        v_region := 'South America';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'SAO'; v_lat := -23.5505; v_lng := -46.6333;
          WHEN 1 THEN v_city_code := 'BUE'; v_lat := -34.6037; v_lng := -58.3816;
          ELSE      v_city_code := 'BOG'; v_lat := 4.7110;   v_lng := -74.0721;
        END CASE;
      ELSIF v_geo_rand < 0.81 THEN
        v_region := 'Africa';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'JNB'; v_lat := -26.2041; v_lng := 28.0473;
          WHEN 1 THEN v_city_code := 'LOS'; v_lat := 6.5244;   v_lng := 3.3792;
          ELSE      v_city_code := 'NBO'; v_lat := -1.2921;  v_lng := 36.8219;
        END CASE;
      ELSIF v_geo_rand < 0.88 THEN
        v_region := 'Oceania';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'SYD'; v_lat := -33.8688; v_lng := 151.2093;
          WHEN 1 THEN v_city_code := 'MEL'; v_lat := -37.8136; v_lng := 144.9631;
          ELSE      v_city_code := 'AKL'; v_lat := -36.8509; v_lng := 174.7645;
        END CASE;
      ELSIF v_geo_rand < 0.96 THEN
        v_region := 'Middle East';
        CASE (random() * 2)::int
          WHEN 0 THEN v_city_code := 'DXB'; v_lat := 25.2048; v_lng := 55.2708;
          WHEN 1 THEN v_city_code := 'TLV'; v_lat := 32.0853; v_lng := 34.7818;
          ELSE      v_city_code := 'RUH'; v_lat := 24.7136; v_lng := 46.6753;
        END CASE;
      ELSE
        v_region := 'Unknown';
        v_city_code := 'UNKNOWN';
        v_lat := NULL;
        v_lng := NULL;
      END IF;

      v_created_at := v_day
        + ((18 + (random() * 5)::int) || ' hours')::interval
        + ((random() * 60)::int || ' minutes')::interval;

      v_intent := CASE (random() * 5)::int
        WHEN 0 THEN 'curiosity'
        WHEN 1 THEN 'loneliness'
        WHEN 2 THEN 'desire'
        WHEN 3 THEN 'regret'
        WHEN 4 THEN 'anger'
        ELSE 'relief'
      END;

      v_text := CASE v_intent
        WHEN 'curiosity' THEN '[seed_insights] I keep scrolling because reading strangers feels easier than thinking.'
        WHEN 'loneliness' THEN '[seed_insights] I miss being known without having to explain everything.'
        WHEN 'desire' THEN '[seed_insights] Sometimes I want a different life but I am scared to admit it.'
        WHEN 'regret' THEN '[seed_insights] There is one message I never sent and it still follows me.'
        WHEN 'anger' THEN '[seed_insights] I am tired of pretending this did not change me.'
        ELSE '[seed_insights] Saying this out loud makes it feel a little lighter.'
      END;

      v_lang := CASE v_region
        WHEN 'Europe' THEN CASE WHEN random() < 0.25 THEN 'no' ELSE 'en' END
        WHEN 'South America' THEN 'es'
        WHEN 'Asia' THEN 'en'
        ELSE 'en'
      END;

      v_is_hidden := FALSE;

      INSERT INTO public.confessions (
        text, intent, language, region, city_code, lat, lng, created_at, is_demo, is_hidden
      ) VALUES (
        v_text, v_intent, v_lang, v_region, v_city_code, v_lat, v_lng, v_created_at, true, false
      )
      RETURNING id INTO v_confession_id;

      -- Reports + moderation hotspots
      v_report_prob := CASE
        WHEN v_city_code IN ('BER','NYC','SAO') THEN 0.22
        WHEN v_city_code IN ('LON','LAX','DXB') THEN 0.16
        ELSE 0.10
      END;

      IF random() < v_report_prob THEN
        v_report_count := CASE WHEN random() < 0.12 THEN 2 ELSE 1 END;

        FOR v_report_idx IN 1..v_report_count LOOP
          v_reason := CASE
            WHEN v_city_code = 'BER' AND random() < 0.25 THEN 'HARASSMENT'
            WHEN v_city_code = 'NYC' AND random() < 0.20 THEN 'CONTACT'
            WHEN v_city_code = 'SAO' AND random() < 0.18 THEN 'SPAM'
            WHEN random() < 0.08 THEN 'THREATS'
            WHEN random() < 0.14 THEN 'SELF_HARM'
            WHEN random() < 0.20 THEN 'HATE'
            WHEN random() < 0.36 THEN 'HARASSMENT'
            WHEN random() < 0.50 THEN 'CONTACT'
            WHEN random() < 0.66 THEN 'SPAM'
            ELSE 'OTHER'
          END;

          INSERT INTO public.confession_reports (
            confession_id, reason, details, city_code, created_at, handled, action_taken
          ) VALUES (
            v_confession_id,
            v_reason,
            '[seed_insights] Synthetic moderation case',
            v_city_code,
            v_created_at + ((random() * 120)::int || ' minutes')::interval,
            false,
            NULL
          )
          RETURNING id INTO v_report_id;

          IF random() < 0.62 THEN
            v_action := CASE
              WHEN v_reason IN ('THREATS','SELF_HARM','HATE') THEN 'ESCALATE'
              WHEN v_reason IN ('HARASSMENT','CONTACT') THEN 'HIDE_CONFESSION'
              WHEN v_reason = 'SPAM' THEN 'DISMISS_REPORT'
              ELSE 'MARK_HANDLED'
            END;

            INSERT INTO public.moderation_actions (
              report_id,
              confession_id,
              action_type,
              reason,
              notes,
              context
            ) VALUES (
              v_report_id,
              v_confession_id,
              v_action,
              v_reason,
              'seeded moderation action',
              jsonb_build_object(
                'source', 'seed_insights',
                'region', v_region,
                'cityCode', v_city_code
              )
            );

            UPDATE public.confession_reports
            SET handled = true,
                handled_at = v_created_at + ((random() * 240 + 30)::int || ' minutes')::interval,
                handled_by = '00000000-0000-0000-0000-000000000001'::uuid,
                action_taken = v_action
            WHERE id = v_report_id;

            IF v_action = 'HIDE_CONFESSION' THEN
              UPDATE public.confessions
              SET is_hidden = true
              WHERE id = v_confession_id;
            END IF;
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
