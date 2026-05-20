import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getDailyGuidance } from '../engine/feeding/dailyGuidance';
import {
  cageDayCompliance,
  cageDayRuleRates,
  STRAT_LABELS,
} from '../engine/feeding/strategy';
import { mapSessionToStrategyInput } from '../engine/feeding/dbStrategy';

interface FeedingSessionRow {
  id: string;
  date: string;
  cage_id: string;
  operator_id: string;
  start_first_meal_time: number | null;
  meal_pause_minutes: number | null;
  max_feed_rate: number | null;
  end_feed_rate: number | null;
  stop_last_meal_time: number | null;
  camera_depth_meters: number | null;
  actual_start_first_meal_time: number | null;
  actual_meal_pause_minutes: number | null;
  actual_max_feed_rate: number | null;
  actual_end_feed_rate: number | null;
  actual_stop_last_meal_time: number | null;
  actual_camera_depth_meters: number | null;
  estimated_fcr: number | null;
  strategy_compliance_score: number | null;
}

function RadarChart({ values }: { values: number[] }) {
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 34;
  const axes = STRAT_LABELS.length;
  const deg = 360 / axes;

  function pt(i: number, pct: number): [number, number] {
    const rad = (-90 + i * deg) * Math.PI / 180;
    return [
      cx + radius * (pct / 100) * Math.cos(rad),
      cy + radius * (pct / 100) * Math.sin(rad),
    ];
  }

  function poly(vals: number[]) {
    return vals.map((v, i) => pt(i, v).map(n => n.toFixed(1)).join(',')).join(' ');
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[25, 50, 75, 100].map((p) => (
        <polygon
          key={p}
          points={poly(Array(axes).fill(p))}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={0.6}
        />
      ))}
      {Array.from({ length: axes }, (_, i) => {
        const [x, y] = pt(i, 100);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={0.6}
          />
        );
      })}
      <polygon
        points={poly(values)}
        fill="rgba(100,180,255,0.12)"
        stroke="rgba(100,180,255,0.9)"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      {values.map((v, i) => {
        const [x, y] = pt(i, v);
        return <circle key={i} cx={x} cy={y} r={2.5} fill="rgba(100,180,255,0.95)" />;
      })}
      {STRAT_LABELS.map((label, i) => {
        const rad = (-90 + i * deg) * Math.PI / 180;
        const lx = cx + (radius + 18) * Math.cos(rad);
        const ly = cy + (radius + 18) * Math.sin(rad);
        return (
          <text
            key={label}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={8}
            fill="rgba(255,255,255,0.55)"
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}

export function OperatorPage() {
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [operatorName, setOperatorName] = useState<string>('Unknown operator');
  const [sessions, setSessions] = useState<FeedingSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);

      const { data: firstSession, error: firstError } = await supabase
        .from('feeding_sessions')
        .select('operator_id')
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (cancelled) return;
      if (firstError) {
        setError(firstError.message);
        setLoading(false);
        return;
      }

      const nextOperatorId = firstSession?.operator_id ?? null;
      setOperatorId(nextOperatorId);

      if (!nextOperatorId) {
        setSessions([]);
        setLoading(false);
        return;
      }

      const [{ data: operatorRow, error: operatorError }, { data: sessionRows, error: sessionError }] = await Promise.all([
        supabase
          .from('feeding_operators')
          .select('name')
          .eq('id', nextOperatorId)
          .maybeSingle(),
        supabase
          .from('feeding_sessions')
          .select('id, date, cage_id, operator_id, start_first_meal_time, meal_pause_minutes, max_feed_rate, end_feed_rate, stop_last_meal_time, camera_depth_meters, actual_start_first_meal_time, actual_meal_pause_minutes, actual_max_feed_rate, actual_end_feed_rate, actual_stop_last_meal_time, actual_camera_depth_meters, estimated_fcr, strategy_compliance_score')
          .eq('operator_id', nextOperatorId)
          .order('date', { ascending: false }),
      ]);

      if (cancelled) return;

      if (operatorError) {
        setError(operatorError.message);
        setLoading(false);
        return;
      }

      if (sessionError) {
        setError(sessionError.message);
        setLoading(false);
        return;
      }

      setOperatorName(operatorRow?.name ?? 'Unknown operator');
      setSessions((sessionRows ?? []) as FeedingSessionRow[]);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const mappedSessions = useMemo(
    () => sessions.map(mapSessionToStrategyInput),
    [sessions],
  );

  const compliance = useMemo(
    () => cageDayCompliance(mappedSessions),
    [mappedSessions],
  );

  const radarValues = useMemo(
    () => cageDayRuleRates(mappedSessions),
    [mappedSessions],
  );

  const focusLines = useMemo(
    () => getDailyGuidance(sessions)
      .flatMap((item) => item.guidance)
      .slice(0, 3),
    [sessions],
  );

  if (loading) {
    return <div style={{ padding: 24 }}>Loading operator...</div>;
  }

  if (error) {
    return <div style={{ padding: 24 }}>{error}</div>;
  }

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 style={{ margin: 0 }}>{operatorName}</h1>
        <div>Operator ID: {operatorId ?? '—'}</div>
      </div>

      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>Strategy compliance</div>
          <div style={{ fontSize: 36, fontWeight: 700 }}>{compliance.toFixed(1)}%</div>
        </div>
        <div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>Trend</div>
          <div style={{ fontSize: 14 }}>Placeholder</div>
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 8 }}>Strategy radar</div>
        <RadarChart values={radarValues} />
      </div>

      <div>
        <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 8 }}>Focus</div>
        {focusLines.length === 0 ? (
          <div>Execution is stable — continue current feeding strategy</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {focusLines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
