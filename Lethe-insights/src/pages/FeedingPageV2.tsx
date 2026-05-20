import { useEffect, useMemo, useState } from 'react';
import {
  getFeedingOverviewMetrics,
  getCageComparison,
  getFeedingTrend,
  getRiskSignals,
  CAGES,
  SESSIONS,
  cageDayCompliance,
  cageDayRuleRates,
  type FeedingTrendPoint,
  type RiskSignal,
  type CageComparisonRow,
  type FeedingSession,
} from '../engine/feeding';
import { getDailyGuidance } from '../engine/feeding/dailyGuidance';
import { explainSession } from '../engine/feeding/strategyExplain';
import { mapSessionToStrategyInput } from '../engine/feeding/dbStrategy';
import { supabase } from '../lib/supabase';

const P = {
  green: 'rgba(100,210,160,0.9)',
  amber: 'rgba(255,200,100,0.85)',
  red: 'rgba(220,120,100,0.9)',
  blue: 'rgba(100,180,255,0.88)',
  orange: 'rgba(255,180,100,0.88)',
  t1: 'rgba(255,255,255,0.9)',
  t2: 'rgba(255,255,255,0.62)',
  t3: 'rgba(255,255,255,0.34)',
  t4: 'rgba(255,255,255,0.18)',
  bg: 'rgba(255,255,255,0.025)',
  border: 'rgba(255,255,255,0.06)',
};

function fcrC(v: number) { return v < 1.15 ? P.green : v <= 1.25 ? P.amber : P.red; }
function scoreC(v: number) { return v >= 80 ? P.green : v >= 60 ? P.amber : P.red; }
function sevC(s: string) { return s === 'high' ? P.red : s === 'medium' ? P.amber : P.blue; }
function sevBg(s: string) { return s === 'high' ? 'rgba(220,90,80,0.1)' : s === 'medium' ? 'rgba(240,180,70,0.08)' : 'rgba(100,180,255,0.07)'; }
function heatBg(fcr: number) { return fcr < 1.16 ? 'rgba(70,200,130,0.18)' : fcr < 1.19 ? 'rgba(140,200,90,0.13)' : fcr < 1.21 ? 'rgba(210,190,60,0.12)' : 'rgba(210,120,60,0.14)'; }
function fmtKr(v: number): string { return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}K` : String(Math.round(v)); }
function merdNavn(l: string) { return l.replace('Cage', 'Merd'); }

const ANLEGG = [
  { id: 'a', label: 'Anlegg A', cages: CAGES.filter(c => c.label.startsWith('Cage A')).map(c => c.id) },
  { id: 'b', label: 'Anlegg B', cages: CAGES.filter(c => c.label.startsWith('Cage B')).map(c => c.id) },
  { id: 'c', label: 'Anlegg C', cages: CAGES.filter(c => c.label.startsWith('Cage C')).map(c => c.id) },
  { id: 'd', label: 'Anlegg D', cages: CAGES.filter(c => c.label.startsWith('Cage D')).map(c => c.id) },
  { id: 'e', label: 'Anlegg E', cages: CAGES.filter(c => c.label.startsWith('Cage E')).map(c => c.id) },
];
const FEED_PRICE = 21;
const FISH_PER_CAGE = 10_000;
const MERD_SLOTS = 10;

function KPI({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={st.kpiCard}>
      <div style={st.kpiLabel}>{label}</div>
      <div style={{ ...st.kpiValue, color }}>{value}</div>
    </div>
  );
}

function TrendChart({ data }: { data: FeedingTrendPoint[] }) {
  if (data.length < 2) return null;
  const VW = 520, VH = 120, PL = 4, PR = 4, PT = 6, PB = 16;
  const pW = VW - PL - PR, pH = VH - PT - PB;
  const vals = data.map(d => d.avgEstimatedFCR);
  const mn = Math.min(...vals) - 0.02, mx = Math.max(...vals) + 0.02, rng = mx - mn || 1;
  const xp = (i: number) => PL + (i / (vals.length - 1)) * pW;
  const yp = (v: number) => PT + pH - ((v - mn) / rng) * pH;
  const line = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xp(i).toFixed(1)},${yp(v).toFixed(1)}`).join(' ');
  const area = `${line} L${xp(vals.length - 1).toFixed(1)},${(VH - PB).toFixed(1)} L${xp(0).toFixed(1)},${(VH - PB).toFixed(1)} Z`;
  return (
    <svg width="100%" viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid meet" style={{ display: 'block' }}>
      <defs><linearGradient id="feedingV2Area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgba(100,180,255,0.18)" /><stop offset="100%" stopColor="rgba(100,180,255,0.01)" /></linearGradient></defs>
      {[0.25, 0.5, 0.75].map(f => <line key={f} x1={PL} y1={PT + pH * (1 - f)} x2={VW - PR} y2={PT + pH * (1 - f)} stroke="rgba(255,255,255,0.025)" strokeWidth={0.5} />)}
      <path d={area} fill="url(#feedingV2Area)" />
      <path d={line} fill="none" stroke={P.blue} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RadarCard({ values }: { values: number[] }) {
  const size = 188;
  const cx = size / 2, cy = size / 2, r = size / 2 - 24;
  const axes = values.length;
  const deg = 360 / axes;
  function pt(i: number, pct: number): [number, number] {
    const rad = (-90 + i * deg) * Math.PI / 180;
    return [cx + r * (pct / 100) * Math.cos(rad), cy + r * (pct / 100) * Math.sin(rad)];
  }
  function poly(vals: number[]) { return vals.map((v, i) => pt(i, v).map(n => n.toFixed(1)).join(',')).join(' '); }
  return (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {[25, 50, 75, 100].map(p => <polygon key={p} points={poly(Array(axes).fill(p))} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth={0.5} />)}
        {Array.from({ length: axes }, (_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.04)" strokeWidth={0.5} />; })}
        <polygon points={poly(values)} fill="rgba(100,180,255,0.1)" stroke={P.blue} strokeWidth={1.3} strokeLinejoin="round" />
        {values.map((v, i) => { const [x, y] = pt(i, v); return <circle key={i} cx={x} cy={y} r={2.2} fill={P.blue} />; })}
      </svg>
    </div>
  );
}

function SvinnCard({ verdi, pct, onChange }: { verdi: number; pct: number; onChange: (v: number) => void }) {
  const svinn = verdi * (pct / 100);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 24, fontWeight: 800, color: svinn > 40000 ? P.red : P.amber, lineHeight: 1 }}>
        {fmtKr(svinn)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button onClick={() => onChange(Math.max(0, pct - 0.5))} style={st.togBtn}>−</button>
        <span style={{ fontSize: 12, fontWeight: 700, color: P.t1, minWidth: 36, textAlign: 'center' }}>{pct.toFixed(1)}%</span>
        <button onClick={() => onChange(Math.min(10, pct + 0.5))} style={st.togBtn}>+</button>
      </div>
    </div>
  );
}

function VarslerCard({ signals }: { signals: RiskSignal[] }) {
  if (!signals.length) return <div style={st.empty}>Ingen varsler</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {signals.slice(0, 4).map((sig) => (
        <div key={sig.id} style={st.alertRow}>
          <span style={{ ...st.alertBadge, color: sevC(sig.severity), background: sevBg(sig.severity) }}>
            {sig.severity === 'high' ? 'Høy' : sig.severity === 'medium' ? 'Middels' : 'Lav'}
          </span>
          <div style={st.alertText}>{sig.title}</div>
        </div>
      ))}
    </div>
  );
}

function Sammenlign({ sessions }: { sessions: FeedingSession[] }) {
  const compliance = cageDayCompliance(sessions);
  return (
    <div>
      <div style={{ fontSize: 24, fontWeight: 800, color: scoreC(compliance), lineHeight: 1, marginBottom: 8 }}>
        {compliance.toFixed(1)}%
      </div>
      <div style={{ fontSize: 10, color: P.t3 }}>
        Samlet strategi-etterlevelse
      </div>
    </div>
  );
}

function Merdmatrise({ cageData, sessions }: { cageData: CageComparisonRow[]; sessions: FeedingSession[] }) {
  const cm = useMemo(() => new Map(cageData.map(c => [c.cageId, c])), [cageData]);
  const cageStrat = useMemo(() => {
    const map = new Map<string, number>();
    for (const cage of CAGES) {
      const cs = sessions.filter(s => s.cageId === cage.id);
      map.set(cage.id, cageDayCompliance(cs));
    }
    return map;
  }, [sessions]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {ANLEGG.map((anl) => (
        <div key={anl.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 64, flexShrink: 0, fontSize: 9, fontWeight: 600, color: P.t2 }}>{anl.label}</div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {Array.from({ length: MERD_SLOTS }, (_, i) => {
              const cid = anl.cages[i];
              if (!cid) return <div key={i} style={{ width: 48, height: 48, borderRadius: '50%', border: '1px dashed rgba(255,255,255,0.05)', flexShrink: 0 }} />;
              const cage = cm.get(cid);
              if (!cage) return <div key={i} style={{ width: 48, height: 48, borderRadius: '50%', flexShrink: 0 }} />;
              const compliance = cageStrat.get(cid) ?? 0;
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                  <div style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background: heatBg(cage.avgEstimatedFCR),
                    border: `2px solid ${fcrC(cage.avgEstimatedFCR).replace('0.9', '0.25').replace('0.85', '0.2')}`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: fcrC(cage.avgEstimatedFCR), lineHeight: 1.1 }}>{cage.avgEstimatedFCR.toFixed(2)}</div>
                    <div style={{ fontSize: 7, color: scoreC(compliance) }}>{compliance.toFixed(0)}%</div>
                  </div>
                  <div style={{ fontSize: 7, color: P.t3 }}>{merdNavn(cage.label).split(' ')[1]}</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function FeedingPageV2() {
  const overview = useMemo(() => getFeedingOverviewMetrics(), []);
  const cages = useMemo(() => getCageComparison(), []);
  const trend = useMemo(() => getFeedingTrend(), []);
  const risks = useMemo(() => getRiskSignals(), []);
  const [debugSessions, setDebugSessions] = useState<any[]>([]);
  const [debugLoading, setDebugLoading] = useState(true);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [showSessionDetails, setShowSessionDetails] = useState(false);
  const [operatorNames, setOperatorNames] = useState<Record<string, string>>({});

  const siteScores = useMemo(() => cageDayRuleRates(SESSIONS), []);
  const siteTotal = useMemo(() => cageDayCompliance(SESSIONS), []);

  const totalKg = useMemo(() => SESSIONS.reduce((s, x) => s + x.actualFeedRate * (FISH_PER_CAGE / 1000), 0), []);
  const verdi = totalKg * FEED_PRICE;
  const [svinnPct, setSvinnPct] = useState(3);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setDebugLoading(true);
      setDebugError(null);
      const { data, error } = await supabase
        .from('feeding_sessions')
        .select('date, cage_id, operator_id, strategy_compliance_score, start_first_meal_time, actual_start_first_meal_time, meal_pause_minutes, actual_meal_pause_minutes, max_feed_rate, actual_max_feed_rate, end_feed_rate, actual_end_feed_rate, stop_last_meal_time, actual_stop_last_meal_time, camera_depth_meters, actual_camera_depth_meters')
        .order('date', { ascending: false })
        .limit(5);

      if (cancelled) return;

      if (error) {
        setDebugError(error.message);
        setDebugSessions([]);
      } else {
        const sessions = data ?? [];
        setDebugSessions(sessions);

        const operatorIds = [...new Set(sessions.map((s: any) => s.operator_id).filter(Boolean))];
        if (operatorIds.length > 0) {
          const { data: operatorsData } = await supabase
            .from('feeding_operators')
            .select('id, name')
            .in('id', operatorIds);

          if (!cancelled && operatorsData) {
            const nextNames: Record<string, string> = {};
            for (const operator of operatorsData) nextNames[operator.id] = operator.name;
            setOperatorNames(nextNames);
          }
        }
      }

      setDebugLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const guidance = useMemo(() => getDailyGuidance(debugSessions), [debugSessions]);
  const focusLines = useMemo(
    () => guidance.flatMap((item) => item.guidance.map((line) => `${item.cageId}: ${line}`)).slice(0, 3),
    [guidance],
  );

  const selectedOperatorId = debugSessions[0]?.operator_id ?? null;
  const selectedOperatorSessions = useMemo(
    () => selectedOperatorId ? debugSessions.filter((session) => session.operator_id === selectedOperatorId) : [],
    [debugSessions, selectedOperatorId],
  );
  const selectedOperatorMappedSessions = useMemo(
    () => selectedOperatorSessions.map(mapSessionToStrategyInput),
    [selectedOperatorSessions],
  );
  const operatorFocusName = selectedOperatorId ? (operatorNames[selectedOperatorId] ?? selectedOperatorId) : 'No operator';
  const operatorFocusScore = useMemo(() => cageDayCompliance(selectedOperatorMappedSessions), [selectedOperatorMappedSessions]);
  const operatorFocusRadar = useMemo(() => cageDayRuleRates(selectedOperatorMappedSessions), [selectedOperatorMappedSessions]);
  const operatorFocusLines = useMemo(
    () => getDailyGuidance(selectedOperatorSessions).flatMap((item) => item.guidance).slice(0, 3),
    [selectedOperatorSessions],
  );

  return (
    <div style={st.page}>
      <div style={st.headerBar}>
        <h1 style={st.title}>Fôringsinnsikt</h1>
        <span style={st.sub}>5 førere · 5 anlegg · 10 merder · 30 dager</span>
      </div>

      <div style={st.v2Grid}>
        {/* Row 1: KPI strip */}
        <div style={{ gridArea: 'kpi', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
          <KPI label="Fôrfaktor" value={overview.avgEstimatedFcr.toFixed(2)} color={fcrC(overview.avgEstimatedFcr)} />
          <KPI label="Etterlevelse" value={`${siteTotal.toFixed(1)}%`} color={scoreC(siteTotal)} />
          <KPI label="Fôrverdi" value={`${fmtKr(verdi)} kr`} color={P.blue} />
          <KPI label="Kostnad" value={`${fmtKr(verdi * svinnPct / 100)} kr`} color={P.amber} />
        </div>

        {/* Row 2 */}
        <div style={{ ...st.card, gridArea: 'trend' }}>
          <div style={st.cardL}>Fôringsutvikling</div>
          <TrendChart data={trend} />
        </div>
        <div style={{ ...st.card, gridArea: 'radar' }}>
          <div style={st.cardL}>Strategiradar</div>
          <RadarCard values={siteScores} />
        </div>
        <div style={{ ...st.card, gridArea: 'summary' }}>
          <div style={st.cardL}>Sammendrag</div>
          <SvinnCard verdi={verdi} pct={svinnPct} onChange={setSvinnPct} />
        </div>

        {/* Row 3 */}
        <div style={{ ...st.card, gridArea: 'compare' }}>
          <div style={st.cardL}>Sammenlign</div>
          <Sammenlign sessions={SESSIONS} />
        </div>
        <div style={{ ...st.card, gridArea: 'alerts' }}>
          <div style={st.cardL}>Varsler</div>
          <VarslerCard signals={risks} />
        </div>

        {/* Row 4 */}
        <div style={{ ...st.card, gridArea: 'matrix' }}>
          <div style={st.cardL}>Merdmatrise</div>
          <Merdmatrise cageData={cages} sessions={SESSIONS} />
        </div>

        {/* Row 5 */}
        <div style={{ ...st.card, gridArea: 'focus' }}>
          <div style={st.cardL}>Today's Focus</div>
          {focusLines.length === 0 ? (
            <div style={{ fontSize: 11, color: P.t2 }}>Execution is stable — continue current feeding strategy</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, color: P.t2, display: 'grid', gap: 3 }}>
              {focusLines.map((line, i) => <li key={i} style={{ fontSize: 11 }}>{line}</li>)}
            </ul>
          )}
        </div>
        <div style={{ ...st.card, gridArea: 'operator' }}>
          <div style={st.cardL}>Operator Focus</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: P.t1, marginBottom: 4 }}>{operatorFocusName}</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: scoreC(operatorFocusScore), lineHeight: 1, marginBottom: 10 }}>{operatorFocusScore.toFixed(1)}%</div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
            <RadarCard values={operatorFocusRadar} />
          </div>
          {operatorFocusLines.length === 0 ? (
            <div style={{ fontSize: 11, color: P.t2 }}>Execution is stable — continue current feeding strategy</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, color: P.t2, display: 'grid', gap: 3 }}>
              {operatorFocusLines.map((line, i) => <li key={i} style={{ fontSize: 11 }}>{line}</li>)}
            </ul>
          )}
        </div>
      </div>

      <div style={{ ...st.card, marginTop: 14, maxWidth: 1120 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: showSessionDetails ? 10 : 0 }}>
          <div style={st.cardL}>Detaljerte øktvurderinger</div>
          <button onClick={() => setShowSessionDetails(prev => !prev)} style={st.togBtn}>
            {showSessionDetails ? 'Hide session details' : 'Show session details'}
          </button>
        </div>
        {showSessionDetails && (
          debugLoading ? (
            <div style={st.empty}>Loading feeding_sessions...</div>
          ) : debugError ? (
            <div style={st.empty}>{debugError}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {debugSessions.map((session, index) => (
                <div key={`${session.date}-${session.cage_id}-${session.operator_id}-${index}`} style={{ borderTop: index === 0 ? 'none' : `1px solid ${P.border}`, paddingTop: index === 0 ? 0 : 10 }}>
                  <div style={{ fontSize: 11, color: P.t2, marginBottom: 4 }}>Session</div>
                  <div style={{ fontSize: 10, color: P.t3 }}>Date: {session.date}</div>
                  <div style={{ fontSize: 10, color: P.t3 }}>Cage: {session.cage_id}</div>
                  <div style={{ fontSize: 10, color: P.t3 }}>Operator: {session.operator_id}</div>
                  <div style={{ fontSize: 11, color: P.t1, marginTop: 4 }}>
                    Score: {typeof session.strategy_compliance_score === 'number'
                      ? session.strategy_compliance_score.toFixed(1)
                      : session.strategy_compliance_score ?? '—'}
                  </div>
                  <div style={{ fontSize: 10, color: P.t2, marginTop: 6, marginBottom: 2 }}>Issues:</div>
                  <ul style={{ margin: 0, paddingLeft: 18, color: P.t3 }}>
                    {explainSession(session).map((line, i) => (
                      <li key={i} style={{ marginBottom: 2, fontSize: 10 }}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}

const st: Record<string, React.CSSProperties> = {
  page: { padding: '22px 26px 44px', minHeight: '100vh', background: 'linear-gradient(180deg, rgba(12,12,18,0.95) 0%, rgba(8,8,12,1) 100%)' },
  headerBar: { display: 'flex', alignItems: 'baseline', gap: 12, maxWidth: 1120, marginBottom: 14 },
  v2Grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 2.1fr) minmax(260px, 1fr) minmax(240px, 1fr)',
    gridTemplateAreas: [
      '"kpi kpi kpi"',
      '"trend radar summary"',
      '"compare compare alerts"',
      '"matrix matrix matrix"',
      '"focus focus operator"',
    ].join(' '),
    gap: 14,
    maxWidth: 1120,
    alignItems: 'start',
  },
  title: { margin: 0, fontSize: 17, fontWeight: 700, color: P.t1, letterSpacing: '-0.02em' },
  sub: { fontSize: 11, color: P.t3 },
  card: { padding: '14px 16px', background: P.bg, borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 8 },
  cardL: { fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: P.t3, marginBottom: 4 },
  kpiCard: { padding: '14px 16px 13px', background: P.bg, borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 8 },
  kpiLabel: { fontSize: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: P.t3, marginBottom: 3 },
  kpiValue: { fontSize: 22, fontWeight: 800, lineHeight: 1 },
  togBtn: { padding: '3px 9px', fontSize: 8.5, fontWeight: 600, color: P.t3, background: 'rgba(255,255,255,0.03)', borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 4, cursor: 'pointer' },
  alertRow: { display: 'flex', gap: 8, padding: '8px 10px', background: 'rgba(255,255,255,0.012)', borderWidth: 1, borderStyle: 'solid', borderColor: 'rgba(255,255,255,0.035)', borderRadius: 6, alignItems: 'flex-start' },
  alertBadge: { fontSize: 7, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', padding: '2px 5px', borderRadius: 3, flexShrink: 0, marginTop: 1 },
  alertText: { fontSize: 10, color: P.t2, lineHeight: 1.25 },
  empty: { fontSize: 10, color: P.t3, padding: '12px 0', textAlign: 'center' },
};
