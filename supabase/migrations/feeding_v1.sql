-- =============================================================================
-- feeding_v1.sql
-- =============================================================================
-- Initial schema for aquaculture feeding operations.
-- Core unit: one cage + one day = one feeding_session.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. feeding_facilities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feeding_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

-- ---------------------------------------------------------------------------
-- 2. feeding_cages
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feeding_cages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id uuid NOT NULL REFERENCES public.feeding_facilities(id) ON DELETE CASCADE,
  label text NOT NULL,

  -- Biological state
  number_of_fish numeric,
  avg_weight_kg numeric,
  biomass_kg numeric
);

-- ---------------------------------------------------------------------------
-- 3. feeding_targets
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feeding_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cage_id uuid NOT NULL REFERENCES public.feeding_cages(id) ON DELETE CASCADE,

  target_weight_kg numeric,
  target_date date,
  expected_fcr numeric,
  waste_factor numeric
);

-- ---------------------------------------------------------------------------
-- 4. feeding_operators
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feeding_operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

-- ---------------------------------------------------------------------------
-- 5. feeding_sessions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feeding_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  cage_id uuid NOT NULL REFERENCES public.feeding_cages(id) ON DELETE CASCADE,
  operator_id uuid NOT NULL REFERENCES public.feeding_operators(id) ON DELETE CASCADE,

  -- Strategy (planned)
  start_first_meal_time numeric,
  meal_pause_minutes numeric,
  max_feed_rate numeric,
  end_feed_rate numeric,
  stop_last_meal_time numeric,
  camera_depth_meters numeric,

  -- Actual execution
  actual_start_first_meal_time numeric,
  actual_meal_pause_minutes numeric,
  actual_max_feed_rate numeric,
  actual_end_feed_rate numeric,
  actual_stop_last_meal_time numeric,
  actual_camera_depth_meters numeric,

  feed_delivered_kg numeric,

  -- Signals
  appetite_score numeric,
  reaction_time_seconds numeric,
  camera_quality_score numeric,

  -- Outcomes
  estimated_fcr numeric,
  waste_estimate_kg numeric,

  -- Evaluation
  strategy_compliance_score numeric
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_feeding_sessions_date
  ON public.feeding_sessions(date);

CREATE INDEX IF NOT EXISTS idx_feeding_sessions_cage_id
  ON public.feeding_sessions(cage_id);

CREATE INDEX IF NOT EXISTS idx_feeding_sessions_operator_id
  ON public.feeding_sessions(operator_id);

COMMIT;
