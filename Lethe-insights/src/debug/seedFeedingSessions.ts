import { createClient } from '@supabase/supabase-js';
import { computeStrategyCompliance, type FeedingSessionRow } from '../engine/feeding/dbStrategy';

declare const process: { env: Record<string, string | undefined> };

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || '',
  process.env.VITE_SUPABASE_ANON_KEY || '',
);

interface SeedFacility {
  name: string;
}

interface SeedCage {
  facilityName: string;
  label: string;
  numberOfFish: number;
  avgWeightKg: number;
  biomassKg: number;
}

interface SeedOperator {
  name: string;
}

interface SeedSessionInput {
  date: string;
  cageLabel: string;
  operatorName: string;
  start_first_meal_time: number;
  meal_pause_minutes: number | null;
  max_feed_rate: number;
  end_feed_rate: number;
  stop_last_meal_time: number;
  camera_depth_meters: number;
  actual_start_first_meal_time: number;
  actual_meal_pause_minutes: number | null;
  actual_max_feed_rate: number;
  actual_end_feed_rate: number;
  actual_stop_last_meal_time: number;
  actual_camera_depth_meters: number;
  feed_delivered_kg: number;
  estimated_fcr: number;
  waste_estimate_kg: number;
  camera_quality_score: number | null;
}

const FACILITIES: SeedFacility[] = [
  { name: 'Anlegg A' },
  { name: 'Anlegg B' },
  { name: 'Anlegg C' },
];

const CAGES: SeedCage[] = [
  { facilityName: 'Anlegg A', label: 'Merd A1', numberOfFish: 210000, avgWeightKg: 0.18, biomassKg: 37800 },
  { facilityName: 'Anlegg A', label: 'Merd A2', numberOfFish: 195000, avgWeightKg: 0.24, biomassKg: 46800 },
  { facilityName: 'Anlegg B', label: 'Merd B1', numberOfFish: 165000, avgWeightKg: 2.8, biomassKg: 462000 },
  { facilityName: 'Anlegg B', label: 'Merd B2', numberOfFish: 152000, avgWeightKg: 4.2, biomassKg: 638400 },
  { facilityName: 'Anlegg C', label: 'Merd C1', numberOfFish: 178000, avgWeightKg: 1.4, biomassKg: 249200 },
];

const OPERATORS: SeedOperator[] = [
  { name: 'Erik Haugen' },
  { name: 'Lars Berntsen' },
  { name: 'Ingrid Dahl' },
  { name: 'Knut Ødegård' },
  { name: 'Silje Arnesen' },
];

function toIsoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const SESSIONS: SeedSessionInput[] = [
  // Small fish, two-meal pattern
  {
    date: toIsoDate(-4),
    cageLabel: 'Merd A1',
    operatorName: 'Erik Haugen',
    start_first_meal_time: 390,
    meal_pause_minutes: 150,
    max_feed_rate: 5.0,
    end_feed_rate: 2.0,
    stop_last_meal_time: 915,
    camera_depth_meters: 12.0,
    actual_start_first_meal_time: 394,
    actual_meal_pause_minutes: 146,
    actual_max_feed_rate: 4.9,
    actual_end_feed_rate: 2.0,
    actual_stop_last_meal_time: 918,
    actual_camera_depth_meters: 11.8,
    feed_delivered_kg: 92,
    estimated_fcr: 1.08,
    waste_estimate_kg: 2.8,
    camera_quality_score: 0.88,
  },
  // Small/medium fish, two-meal pattern with small deviation
  {
    date: toIsoDate(-3),
    cageLabel: 'Merd A2',
    operatorName: 'Silje Arnesen',
    start_first_meal_time: 400,
    meal_pause_minutes: 135,
    max_feed_rate: 6.5,
    end_feed_rate: 2.4,
    stop_last_meal_time: 930,
    camera_depth_meters: 13.5,
    actual_start_first_meal_time: 409,
    actual_meal_pause_minutes: 140,
    actual_max_feed_rate: 6.7,
    actual_end_feed_rate: 2.5,
    actual_stop_last_meal_time: 939,
    actual_camera_depth_meters: 13.7,
    feed_delivered_kg: 118,
    estimated_fcr: 1.14,
    waste_estimate_kg: 4.6,
    camera_quality_score: 0.84,
  },
  // Medium fish, two-meal pattern, slightly weaker execution
  {
    date: toIsoDate(-2),
    cageLabel: 'Merd C1',
    operatorName: 'Ingrid Dahl',
    start_first_meal_time: 405,
    meal_pause_minutes: 165,
    max_feed_rate: 14.0,
    end_feed_rate: 4.5,
    stop_last_meal_time: 945,
    camera_depth_meters: 15.0,
    actual_start_first_meal_time: 419,
    actual_meal_pause_minutes: 173,
    actual_max_feed_rate: 13.2,
    actual_end_feed_rate: 4.1,
    actual_stop_last_meal_time: 956,
    actual_camera_depth_meters: 16.4,
    feed_delivered_kg: 245,
    estimated_fcr: 1.18,
    waste_estimate_kg: 9.5,
    camera_quality_score: 0.79,
  },
  // Large fish, one-meal pattern
  {
    date: toIsoDate(-1),
    cageLabel: 'Merd B1',
    operatorName: 'Lars Berntsen',
    start_first_meal_time: 420,
    meal_pause_minutes: 0,
    max_feed_rate: 28.0,
    end_feed_rate: 8.0,
    stop_last_meal_time: 780,
    camera_depth_meters: 18.0,
    actual_start_first_meal_time: 426,
    actual_meal_pause_minutes: 0,
    actual_max_feed_rate: 29.1,
    actual_end_feed_rate: 8.2,
    actual_stop_last_meal_time: 788,
    actual_camera_depth_meters: 18.4,
    feed_delivered_kg: 505,
    estimated_fcr: 1.24,
    waste_estimate_kg: 22,
    camera_quality_score: 0.81,
  },
  // Near harvest, one-meal pattern, high but realistic dose
  {
    date: toIsoDate(0),
    cageLabel: 'Merd B2',
    operatorName: 'Knut Ødegård',
    start_first_meal_time: 435,
    meal_pause_minutes: 0,
    max_feed_rate: 35.0,
    end_feed_rate: 10.0,
    stop_last_meal_time: 810,
    camera_depth_meters: 20.0,
    actual_start_first_meal_time: 447,
    actual_meal_pause_minutes: 0,
    actual_max_feed_rate: 33.3,
    actual_end_feed_rate: 9.2,
    actual_stop_last_meal_time: 824,
    actual_camera_depth_meters: 22.5,
    feed_delivered_kg: 640,
    estimated_fcr: 1.31,
    waste_estimate_kg: 31,
    camera_quality_score: 0.74,
  },
];

async function ensureFacilities() {
  const byName = new Map<string, string>();

  for (const facility of FACILITIES) {
    const { data: existing, error: selectError } = await supabase
      .from('feeding_facilities')
      .select('id, name')
      .eq('name', facility.name)
      .maybeSingle();

    if (selectError) throw selectError;

    if (existing?.id) {
      byName.set(facility.name, existing.id);
      continue;
    }

    const { data: inserted, error: insertError } = await supabase
      .from('feeding_facilities')
      .insert({ name: facility.name })
      .select('id, name')
      .single();

    if (insertError) throw insertError;
    byName.set(facility.name, inserted.id);
  }

  return byName;
}

async function ensureCages(facilityIds: Map<string, string>) {
  const byLabel = new Map<string, string>();

  for (const cage of CAGES) {
    const facilityId = facilityIds.get(cage.facilityName);
    if (!facilityId) throw new Error(`Missing facility id for ${cage.facilityName}`);

    const { data: existing, error: selectError } = await supabase
      .from('feeding_cages')
      .select('id, label')
      .eq('label', cage.label)
      .maybeSingle();

    if (selectError) throw selectError;

    if (existing?.id) {
      byLabel.set(cage.label, existing.id);
      continue;
    }

    const { data: inserted, error: insertError } = await supabase
      .from('feeding_cages')
      .insert({
        facility_id: facilityId,
        label: cage.label,
        number_of_fish: cage.numberOfFish,
        avg_weight_kg: cage.avgWeightKg,
        biomass_kg: cage.biomassKg,
      })
      .select('id, label')
      .single();

    if (insertError) throw insertError;
    byLabel.set(cage.label, inserted.id);
  }

  return byLabel;
}

async function ensureOperators() {
  const byName = new Map<string, string>();

  for (const operator of OPERATORS) {
    const { data: existing, error: selectError } = await supabase
      .from('feeding_operators')
      .select('id, name')
      .eq('name', operator.name)
      .maybeSingle();

    if (selectError) throw selectError;

    if (existing?.id) {
      byName.set(operator.name, existing.id);
      continue;
    }

    const { data: inserted, error: insertError } = await supabase
      .from('feeding_operators')
      .insert({ name: operator.name })
      .select('id, name')
      .single();

    if (insertError) throw insertError;
    byName.set(operator.name, inserted.id);
  }

  return byName;
}

async function seedFeedingSessions() {
  const facilityIds = await ensureFacilities();
  const cageIds = await ensureCages(facilityIds);
  const operatorIds = await ensureOperators();

  for (const session of SESSIONS) {
    const cageId = cageIds.get(session.cageLabel);
    const operatorId = operatorIds.get(session.operatorName);

    if (!cageId) throw new Error(`Missing cage id for ${session.cageLabel}`);
    if (!operatorId) throw new Error(`Missing operator id for ${session.operatorName}`);

    const dbRow: FeedingSessionRow = {
      id: '',
      date: session.date,
      cage_id: cageId,
      operator_id: operatorId,
      start_first_meal_time: session.start_first_meal_time,
      meal_pause_minutes: session.meal_pause_minutes,
      max_feed_rate: session.max_feed_rate,
      end_feed_rate: session.end_feed_rate,
      stop_last_meal_time: session.stop_last_meal_time,
      camera_depth_meters: session.camera_depth_meters,
      actual_start_first_meal_time: session.actual_start_first_meal_time,
      actual_meal_pause_minutes: session.actual_meal_pause_minutes,
      actual_max_feed_rate: session.actual_max_feed_rate,
      actual_end_feed_rate: session.actual_end_feed_rate,
      actual_stop_last_meal_time: session.actual_stop_last_meal_time,
      actual_camera_depth_meters: session.actual_camera_depth_meters,
      feed_delivered_kg: session.feed_delivered_kg,
      estimated_fcr: session.estimated_fcr,
      strategy_compliance_score: null,
    };

    const strategyCompliance = computeStrategyCompliance(dbRow);

    const { error } = await supabase
      .from('feeding_sessions')
      .insert({
        date: session.date,
        cage_id: cageId,
        operator_id: operatorId,
        start_first_meal_time: session.start_first_meal_time,
        meal_pause_minutes: session.meal_pause_minutes,
        max_feed_rate: session.max_feed_rate,
        end_feed_rate: session.end_feed_rate,
        stop_last_meal_time: session.stop_last_meal_time,
        camera_depth_meters: session.camera_depth_meters,
        actual_start_first_meal_time: session.actual_start_first_meal_time,
        actual_meal_pause_minutes: session.actual_meal_pause_minutes,
        actual_max_feed_rate: session.actual_max_feed_rate,
        actual_end_feed_rate: session.actual_end_feed_rate,
        actual_stop_last_meal_time: session.actual_stop_last_meal_time,
        actual_camera_depth_meters: session.actual_camera_depth_meters,
        feed_delivered_kg: session.feed_delivered_kg,
        camera_quality_score: session.camera_quality_score,
        estimated_fcr: session.estimated_fcr,
        waste_estimate_kg: session.waste_estimate_kg,
        strategy_compliance_score: strategyCompliance,
      });

    if (error) throw error;
  }

  console.log(`Seeded ${SESSIONS.length} feeding_sessions`);
}

seedFeedingSessions().catch((err) => {
  console.error('Error seeding feeding_sessions:', err);
});
