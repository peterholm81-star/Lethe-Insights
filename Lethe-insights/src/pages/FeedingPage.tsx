import { useState, useMemo, useEffect } from 'react';
import {
  getFeedingOverviewMetrics,
  getCageComparison,
  getFeedingTrend,
  getRiskSignals,
  OPERATORS,
  CAGES,
  SESSIONS,
  STRAT_LABELS,
  evalCageDay,
  cageDayScore,
  cageDayRuleRates,
  cageDayCompliance,
  deriveStrategi,
  statusOf,
  fmtKl,
  type FeedingSession,
  type FeedingTrendPoint,
  type RiskSignal,
  type CageComparisonRow,
  type StratPoint,
} from '../engine/feeding';
import { explainSession } from '../engine/feeding/strategyExplain';
import { getDailyGuidance } from '../engine/feeding/dailyGuidance';
import { mapSessionToStrategyInput } from '../engine/feeding/dbStrategy';
import { supabase } from '../lib/supabase';

// =============================================================================
// PALETTE
// =============================================================================

const P = {
  green: 'rgba(100,210,160,0.9)', amber: 'rgba(255,200,100,0.85)', red: 'rgba(220,120,100,0.9)',
  blue: 'rgba(100,180,255,0.85)', orange: 'rgba(255,180,100,0.85)',
  t1: 'rgba(255,255,255,0.88)', t2: 'rgba(255,255,255,0.6)', t3: 'rgba(255,255,255,0.32)', t4: 'rgba(255,255,255,0.18)',
  border: 'rgba(255,255,255,0.06)', bg: 'rgba(255,255,255,0.025)',
};

function fcrC(v: number) { return v < 1.15 ? P.green : v <= 1.25 ? P.amber : P.red; }
function scoreC(v: number) { return v >= 80 ? P.green : v >= 60 ? P.amber : P.red; }
function sevC(s: string) { return s === 'high' ? P.red : s === 'medium' ? P.amber : P.blue; }
function sevBg(s: string) { return s === 'high' ? 'rgba(220,90,80,0.1)' : s === 'medium' ? 'rgba(240,180,70,0.08)' : 'rgba(100,180,255,0.07)'; }
function heatBg(fcr: number) { return fcr < 1.16 ? 'rgba(70,200,130,0.18)' : fcr < 1.19 ? 'rgba(140,200,90,0.13)' : fcr < 1.21 ? 'rgba(210,190,60,0.12)' : 'rgba(210,120,60,0.14)'; }

function fmtKr(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (v >= 10_000) return `${Math.round(v / 1_000)}K`;
  return v >= 1_000 ? `${(v / 1_000).toFixed(1).replace('.', ',')}K` : String(Math.round(v));
}
function fmtTonn(kg: number) { return `${(kg / 1_000).toFixed(1).replace('.', ',')} tonn`; }
function avg(v: number[]) { return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
function r2(v: number) { return Math.round(v * 100) / 100; }
function merdNavn(l: string) { return l.replace('Cage', 'Merd'); }

const PROFIL: Record<string, string> = { 'Top Performer': 'Toppfører', 'Aggressive Feeder': 'Aggressiv', 'Cautious Feeder': 'Forsiktig', 'Inconsistent': 'Inkonsekvent', 'Balanced': 'Balansert' };

function noSig(sig: RiskSignal): RiskSignal {
  const t = sig.title.replace('has elevated risk', 'har forhøyet risiko').replace('has slow reaction time', 'har treg reaksjonstid').replace('deviates from feeding strategy', 'avviker fra fôringsstrategi').replace('has high estimated FCR', 'har høy fôrfaktor').replace('shows inconsistent performance', 'viser inkonsekvent ytelse').replace(/Cage /g, 'Merd ');
  const d = sig.detail.replace('Average risk score', 'Gj.snitt risiko').replace('difficulty', 'vanskelighetsgrad').replace('Average', 'Gj.snitt').replace('well above site target of', 'over anleggsmål på').replace('Adherence', 'Etterlevelse').replace('review recommended', 'anbefalt gjennomgang').replace('operators', 'førere').replace('operator', 'fører').replace('above', 'over').replace('threshold', 'terskel').replace('Consistency', 'Konsistens').replace('high day-to-day variance', 'høy dag-til-dag variasjon').replace(/Cage /g, 'Merd ').replace('FCR', 'fôrfaktor');
  return { ...sig, title: t, detail: d };
}

// =============================================================================
// ANLEGG & ECONOMICS
// =============================================================================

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

// Strategy scoring is imported from engine/feeding/strategy.
// All functions (evalCageDay, cageDayScore, cageDayRuleRates,
// cageDayCompliance, deriveStrategi, statusOf, fmtKl) and types
// (StratPoint, STRAT_LABELS) are defined in the shared engine module.

// =============================================================================
// RADAR CHART — 6 axes (hexagon)
// =============================================================================

function RadarChart({ a, b, size, labels }: { a: number[]; b?: number[]; size: number; labels?: string[] }) {
  const cx = size / 2, cy = size / 2, R = size / 2 - 22;
  const dims = labels ?? STRAT_LABELS;
  const n = dims.length;
  const deg = 360 / n;
  function pt(i: number, pct: number): [number, number] {
    const rad = (-90 + i * deg) * Math.PI / 180;
    return [cx + R * (pct / 100) * Math.cos(rad), cy + R * (pct / 100) * Math.sin(rad)];
  }
  function poly(vals: number[]) { return vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' '); }
  const lr = R + 15;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[25, 50, 75, 100].map(p => <polygon key={p} points={poly(Array(n).fill(p))} fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth={0.5} />)}
      {Array.from({ length: n }, (_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.035)" strokeWidth={0.5} />; })}
      <polygon points={poly(Array(n).fill(80))} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={0.5} strokeDasharray="3 3" />
      <polygon points={poly(a)} fill="rgba(100,180,255,0.1)" stroke={P.blue} strokeWidth={1.2} strokeLinejoin="round" />
      {a.map((v, i) => { const [x, y] = pt(i, v); return <circle key={i} cx={x} cy={y} r={2} fill={P.blue} />; })}
      {b && <polygon points={poly(b)} fill="rgba(255,180,100,0.08)" stroke={P.orange} strokeWidth={1.2} strokeLinejoin="round" />}
      {b && b.map((v, i) => { const [x, y] = pt(i, v); return <circle key={`b${i}`} cx={x} cy={y} r={2} fill={P.orange} />; })}
      {dims.map((label, i) => {
        const rad = (-90 + i * deg) * Math.PI / 180;
        const lx = cx + lr * Math.cos(rad), ly = cy + lr * Math.sin(rad);
        const words = label.split(' ');
        if (words.length > 2) {
          const mid = Math.ceil(words.length / 2);
          return (
            <text key={i} x={lx} y={ly} textAnchor="middle" fontSize={5} fill={P.t3} style={{ pointerEvents: 'none' }}>
              <tspan x={lx} dy={-3.5}>{words.slice(0, mid).join(' ')}</tspan>
              <tspan x={lx} dy={7}>{words.slice(mid).join(' ')}</tspan>
            </text>
          );
        }
        return <text key={i} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={5.5} fill={P.t3} style={{ pointerEvents: 'none' }}>{label}</text>;
      })}
    </svg>
  );
}

// =============================================================================
// STRATEGY DETAIL PANEL
// =============================================================================

function StratDetail({ points }: { points: StratPoint[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' as const, gap: 1, marginTop: 6 }}>
      <div style={{ display: 'flex', gap: 4, paddingBottom: 3, borderBottom: `1px solid ${P.border}`, marginBottom: 1 }}>
        <span style={{ flex: 2, fontSize: 7, fontWeight: 600, color: P.t4, textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>Regel</span>
        <span style={{ flex: 1.2, fontSize: 7, fontWeight: 600, color: P.t4, textTransform: 'uppercase' as const, textAlign: 'right' as const }}>Mål</span>
        <span style={{ flex: 1, fontSize: 7, fontWeight: 600, color: P.t4, textTransform: 'uppercase' as const, textAlign: 'right' as const }}>Faktisk</span>
        <span style={{ width: 28, fontSize: 7, fontWeight: 600, color: P.t4, textTransform: 'uppercase' as const, textAlign: 'right' as const }}>Bestått</span>
      </div>
      {points.map(p => (
        <div key={p.label} style={st.stratRow}>
          <span style={{ ...st.stratDot, background: scoreC(p.score) }} />
          <span style={st.stratLabel}>{p.label}</span>
          <span style={st.stratMaal}>{p.maal}</span>
          <span style={st.stratActual}>{p.faktisk}</span>
          <span style={{ ...st.stratScore, color: scoreC(p.score) }}>{p.score.toFixed(0)}%</span>
        </div>
      ))}
    </div>
  );
}

// =============================================================================
// COMPARISON
// =============================================================================

type CmpKind = 'forer' | 'anlegg' | 'merd';

function filterSessions(ss: FeedingSession[], k: CmpKind, id: string): FeedingSession[] {
  if (k === 'forer') return ss.filter(x => x.operatorId === id);
  if (k === 'anlegg') { const a = ANLEGG.find(x => x.id === id); return a ? ss.filter(x => a.cages.includes(x.cageId)) : []; }
  return ss.filter(x => x.cageId === id);
}

function cmpOpts(k: CmpKind): { v: string; l: string }[] {
  if (k === 'forer') return OPERATORS.map(o => ({ v: o.id, l: o.name }));
  if (k === 'anlegg') return ANLEGG.map(a => ({ v: a.id, l: a.label }));
  return CAGES.map(c => ({ v: c.id, l: merdNavn(c.label) }));
}
function cmpDef(k: CmpKind): [string, string] {
  if (k === 'forer') return ['op-1', 'op-2'];
  if (k === 'anlegg') return ['a', 'b'];
  return ['cage-01', 'cage-03'];
}

function Sammenlign({ sessions }: { sessions: FeedingSession[] }) {
  const [kind, setKind] = useState<CmpKind>('forer');
  const [idA, setIdA] = useState('op-1');
  const [idB, setIdB] = useState('op-2');

  const opts = useMemo(() => cmpOpts(kind), [kind]);
  function sw(k: CmpKind) { const [a, b] = cmpDef(k); setKind(k); setIdA(a); setIdB(b); }

  const fA = useMemo(() => filterSessions(sessions, kind, idA), [sessions, kind, idA]);
  const fB = useMemo(() => filterSessions(sessions, kind, idB), [sessions, kind, idB]);

  const lA = opts.find(o => o.v === idA)?.l ?? '—';
  const lB = opts.find(o => o.v === idB)?.l ?? '—';

  const kinds: { k: CmpKind; l: string }[] = [{ k: 'forer', l: 'Fører' }, { k: 'anlegg', l: 'Anlegg' }, { k: 'merd', l: 'Merd' }];

  const isOp = kind === 'forer';
  const stratA = useMemo(() => deriveStrategi(fA), [fA]);
  const stratB = useMemo(() => deriveStrategi(fB), [fB]);
  const scA = useMemo(() => stratA.map(p => p.score), [stratA]);
  const scB = useMemo(() => stratB.map(p => p.score), [stratB]);
  const totA = cageDayCompliance(fA);
  const totB = cageDayCompliance(fB);
  const GOAL = 80;

  const fcrA = fA.length ? r2(avg(fA.map(x => x.estimatedFCR))) : 0;
  const fcrB = fB.length ? r2(avg(fB.map(x => x.estimatedFCR))) : 0;

  const hasData = fA.length > 0 && fB.length > 0;

  return (
    <div>
      <div style={st.cmpToggle}>
        {kinds.map(({ k, l }) => <button key={k} onClick={() => sw(k)} style={{ ...st.togBtn, ...(kind === k ? st.togAct : {}) }}>{l}</button>)}
      </div>
      <div style={st.cmpSels}>
        <div style={st.cmpSelCol}><span style={{ ...st.cmpLbl, color: P.blue }}>A</span><select value={idA} onChange={e => setIdA(e.target.value)} style={st.sel}>{opts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select></div>
        <div style={st.cmpSelCol}><span style={{ ...st.cmpLbl, color: P.orange }}>B</span><select value={idB} onChange={e => setIdB(e.target.value)} style={st.sel}>{opts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select></div>
      </div>

      {hasData && (
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Total compliance summary */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 8, color: P.blue, fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>{lA}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: scoreC(totA), fontVariantNumeric: 'tabular-nums' as const }}>{totA.toFixed(1)}%</div>
                <div style={{ fontSize: 7.5, color: totA >= GOAL ? P.green : P.red }}>{totA >= GOAL ? `Over mål (${GOAL}%)` : `Under mål (${GOAL}%)`}</div>
              </div>
              <div>
                <div style={{ fontSize: 8, color: P.orange, fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>{lB}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: scoreC(totB), fontVariantNumeric: 'tabular-nums' as const }}>{totB.toFixed(1)}%</div>
                <div style={{ fontSize: 7.5, color: totB >= GOAL ? P.green : P.red }}>{totB >= GOAL ? `Over mål (${GOAL}%)` : `Under mål (${GOAL}%)`}</div>
              </div>
            </div>

            {/* Strategy point rows */}
            <div style={{ borderTop: `1px solid ${P.border}`, paddingTop: 4 }}>
              <div style={{ display: 'flex', gap: 4, padding: '2px 0 4px', fontSize: 7.5, color: P.t4, fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>
                <span style={{ flex: 2 }}>Strategipunkt</span>
                <span style={{ flex: 1, textAlign: 'right' as const, color: P.blue }}>{lA.split(' ')[0]}</span>
                <span style={{ flex: 1, textAlign: 'right' as const, color: P.orange }}>{lB.split(' ')[0]}</span>
              </div>
              {stratA.map((p, i) => {
                const sB = stratB[i];
                const aWin = isOp ? p.score >= sB.score : p.score >= sB.score;
                return (
                  <div key={p.label} style={{ display: 'flex', gap: 4, padding: '3px 0', borderBottom: '1px solid rgba(255,255,255,0.02)', fontSize: 10 }}>
                    <span style={{ flex: 2, color: P.t3 }}>{p.label}</span>
                    <span style={{ flex: 1, textAlign: 'right' as const, fontWeight: aWin ? 700 : 500, color: scoreC(p.score), opacity: aWin ? 1 : 0.55, fontVariantNumeric: 'tabular-nums' as const }}>{p.score.toFixed(0)}</span>
                    <span style={{ flex: 1, textAlign: 'right' as const, fontWeight: !aWin ? 700 : 500, color: scoreC(sB.score), opacity: !aWin ? 1 : 0.55, fontVariantNumeric: 'tabular-nums' as const }}>{sB.score.toFixed(0)}</span>
                  </div>
                );
              })}
            </div>

            {/* FCR note for cage/anlegg comparisons */}
            {!isOp && (
              <div style={{ display: 'flex', gap: 12, marginTop: 8, padding: '6px 0', borderTop: `1px solid ${P.border}` }}>
                <div style={{ fontSize: 8, color: P.t4 }}>Fôrfaktor (merdnivå)</div>
                <span style={{ fontSize: 11, fontWeight: 700, color: fcrC(fcrA), fontVariantNumeric: 'tabular-nums' as const }}>{fcrA.toFixed(2)}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: fcrC(fcrB), fontVariantNumeric: 'tabular-nums' as const }}>{fcrB.toFixed(2)}</span>
              </div>
            )}

            <div style={{ fontSize: 7.5, color: P.t4, marginTop: 6 }}>
              Basert på {fA.length} vs {fB.length} fôringsøkter · Mål: {GOAL}%
            </div>
          </div>
          <div style={{ flexShrink: 0 }}>
            <RadarChart a={scA} b={scB} size={156} />
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// KPI CARD
// =============================================================================

function KPI({ label, val, hint, color }: { label: string; val: string; hint: string; color: string }) {
  return (
    <div style={st.kpiCard}>
      <div style={st.kpiLabel}>{label}</div>
      <div style={{ ...st.kpiVal, color }}>{val}</div>
      <div style={st.kpiHint}>{hint}</div>
    </div>
  );
}

// =============================================================================
// TREND PANEL
// =============================================================================

function TrendPanel({ data }: { data: FeedingTrendPoint[] }) {
  const [range, setRange] = useState<'30d' | '90d' | 'sesong'>('30d');
  if (data.length < 2) return null;
  const VW = 500, VH = 96, PL = 4, PR = 4, PT = 6, PB = 14;
  const pW = VW - PL - PR, pH = VH - PT - PB;
  const vals = data.map(d => d.avgEstimatedFCR);
  const mn = Math.min(...vals) - 0.02, mx = Math.max(...vals) + 0.02, rng = mx - mn || 1;
  const xp = (i: number) => PL + (i / (vals.length - 1)) * pW;
  const yp = (v: number) => PT + pH - ((v - mn) / rng) * pH;
  const line = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xp(i).toFixed(1)},${yp(v).toFixed(1)}`).join(' ');
  const area = line + ` L${xp(vals.length - 1).toFixed(1)},${(VH - PB).toFixed(1)} L${xp(0).toFixed(1)},${(VH - PB).toFixed(1)} Z`;
  const fD = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()}.${d.getUTCMonth() + 1}`; };
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {(['30d', '90d', 'sesong'] as const).map(r => (
          <button key={r} onClick={() => setRange(r)} style={{ ...st.togBtn, ...(range === r ? st.togAct : {}) }}>
            {r === '30d' ? '30 dager' : r === '90d' ? '90 dager' : 'Sesong'}
          </button>
        ))}
      </div>
      <svg width="100%" viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid meet" style={{ display: 'block' }}>
        <defs><linearGradient id="af" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgba(100,180,255,0.16)" /><stop offset="100%" stopColor="rgba(100,180,255,0.01)" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1={PL} y1={PT + pH * (1 - f)} x2={VW - PR} y2={PT + pH * (1 - f)} stroke="rgba(255,255,255,0.02)" strokeWidth={0.5} />)}
        <path d={area} fill="url(#af)" />
        <path d={line} fill="none" stroke={P.blue} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
        {data.map((d, i) => { if (i % 7 !== 0 && i !== data.length - 1) return null; return <text key={d.day} x={xp(i)} y={VH - 1} textAnchor="middle" fontSize={5.5} fill={P.t4} style={{ pointerEvents: 'none' }}>{fD(d.day)}</text>; })}
      </svg>
    </div>
  );
}

// =============================================================================
// SVINN
// =============================================================================

function SvinnKort({ verdi, pct, onChange }: { verdi: number; pct: number; onChange: (v: number) => void }) {
  const svinn = verdi * (pct / 100);
  return (
    <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: 6, paddingTop: 6 }}>
      <div style={{ fontSize: 20, fontWeight: 800, color: svinn > 40_000 ? P.red : P.amber, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{fmtKr(svinn)}</div>
      <div style={{ fontSize: 8, color: P.t4 }}>kr estimert svinn</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
        <button onClick={() => onChange(Math.max(0, pct - 0.5))} style={st.stepBtn}>−</button>
        <span style={{ fontSize: 12, fontWeight: 700, color: P.t1, fontVariantNumeric: 'tabular-nums', minWidth: 36, textAlign: 'center' as const }}>{pct.toFixed(1)}%</span>
        <button onClick={() => onChange(Math.min(10, pct + 0.5))} style={st.stepBtn}>+</button>
      </div>
      <div style={{ fontSize: 8, color: P.t4 }}>Svinnandel av {fmtKr(verdi)} kr</div>
    </div>
  );
}

// =============================================================================
// VARSLER
// =============================================================================

function Varsler({ signals }: { signals: RiskSignal[] }) {
  if (!signals.length) return <div style={st.empty}>Ingen aktive varsler</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column' as const, gap: 5 }}>
      {signals.map(sig => { const ns = noSig(sig); return (
        <div key={sig.id} style={st.alert}>
          <span style={{ ...st.sevBadge, color: sevC(sig.severity), background: sevBg(sig.severity) }}>{sig.severity === 'high' ? 'Høy' : sig.severity === 'medium' ? 'Middels' : 'Lav'}</span>
          <div style={{ flex: 1, minWidth: 0 }}><div style={st.alertT}>{ns.title}</div><div style={st.alertD}>{ns.detail}</div></div>
        </div>
      ); })}
    </div>
  );
}

// =============================================================================
// MERDMATRISE — circular, FCR on cage level, strategy compliance per cage
// =============================================================================

function MerdCircle({ fcr, compliance, label }: { fcr: number; compliance: number; label: string }) {
  const col = fcrC(fcr);
  return (
    <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: 2, flexShrink: 0 }}>
      <div style={{
        width: 46, height: 46, borderRadius: '50%', background: heatBg(fcr),
        borderWidth: 2, borderStyle: 'solid', borderColor: col.replace('0.9', '0.25').replace('0.85', '0.2'),
        display: 'flex', flexDirection: 'column' as const, alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: col, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{fcr.toFixed(2)}</div>
        <div style={{ fontSize: 7.5, color: scoreC(compliance), fontVariantNumeric: 'tabular-nums' }}>{compliance.toFixed(0)}%</div>
      </div>
      <div style={{ fontSize: 7, color: P.t3, fontWeight: 500 }}>{label}</div>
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
    <div>
      {ANLEGG.map(anl => (
        <div key={anl.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <div style={{ width: 58, fontSize: 9, fontWeight: 600, color: P.t2, flexShrink: 0 }}>
            {anl.label}
            <div style={{ fontSize: 7.5, color: P.t4, fontWeight: 400 }}>{anl.cages.length}/{MERD_SLOTS}</div>
          </div>
          <div style={{ display: 'flex', gap: 5, overflowX: 'auto' as const, paddingBottom: 2 }}>
            {Array.from({ length: MERD_SLOTS }, (_, i) => {
              const cid = anl.cages[i];
              if (!cid) return <div key={i} style={{ width: 46, height: 46, borderRadius: '50%', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.04)', flexShrink: 0, marginBottom: 12 }} />;
              const cage = cm.get(cid);
              if (!cage) return <div key={i} style={{ width: 46, height: 46, borderRadius: '50%', flexShrink: 0, marginBottom: 12 }} />;
              return <MerdCircle key={i} fcr={cage.avgEstimatedFCR} compliance={cageStrat.get(cid) ?? 0} label={merdNavn(cage.label).split(' ')[1]} />;
            })}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 14, marginTop: 4, alignItems: 'center' }}>
        <span style={st.matLI}><span style={{ ...st.matSw, background: 'rgba(70,200,130,0.3)', borderRadius: '50%' }} />God</span>
        <span style={st.matLI}><span style={{ ...st.matSw, background: 'rgba(210,190,60,0.25)', borderRadius: '50%' }} />Middels</span>
        <span style={st.matLI}><span style={{ ...st.matSw, background: 'rgba(210,120,60,0.25)', borderRadius: '50%' }} />Svak</span>
        <span style={{ marginLeft: 'auto', fontSize: 8, color: P.t4 }}>Sirkel: Fôrfaktor (merdnivå) · Tall: Strategi-etterlevelse</span>
      </div>
    </div>
  );
}

// =============================================================================
// PAGE
// =============================================================================

export function FeedingPage() {
  const overview = useMemo(() => getFeedingOverviewMetrics(), []);
  const cages = useMemo(() => getCageComparison(), []);
  const trend = useMemo(() => getFeedingTrend(), []);
  const risks = useMemo(() => getRiskSignals(), []);
  const [debugSessions, setDebugSessions] = useState<any[]>([]);
  const [debugLoading, setDebugLoading] = useState(true);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [operatorNames, setOperatorNames] = useState<Record<string, string>>({});
  const [showSessionDetails, setShowSessionDetails] = useState(false);

  const siteStrat = useMemo(() => deriveStrategi(SESSIONS), []);
  const siteScores = useMemo(() => cageDayRuleRates(SESSIONS), []);
  const siteTotal = useMemo(() => cageDayCompliance(SESSIONS), []);

  const totalKg = useMemo(() => SESSIONS.reduce((s, x) => s + x.actualFeedRate * (FISH_PER_CAGE / 1000), 0), []);
  const verdi = totalKg * FEED_PRICE;
  const [svinnPct, setSvinnPct] = useState(3);
  const guidance = useMemo(() => getDailyGuidance(debugSessions), [debugSessions]);
  const focusLines = useMemo(
    () => guidance
      .flatMap((item) => item.guidance.map((line) => `${item.cageId}: ${line}`))
      .slice(0, 3),
    [guidance],
  );
  const selectedOperatorId = debugSessions[0]?.operator_id ?? null;
  const selectedOperatorSessions = useMemo(
    () => selectedOperatorId
      ? debugSessions.filter((session) => session.operator_id === selectedOperatorId)
      : [],
    [debugSessions, selectedOperatorId],
  );
  const selectedOperatorMappedSessions = useMemo(
    () => selectedOperatorSessions.map(mapSessionToStrategyInput),
    [selectedOperatorSessions],
  );
  const operatorFocusName = selectedOperatorId
    ? (operatorNames[selectedOperatorId] ?? selectedOperatorId)
    : 'No operator';
  const operatorFocusScore = useMemo(
    () => cageDayCompliance(selectedOperatorMappedSessions),
    [selectedOperatorMappedSessions],
  );
  const operatorFocusRadar = useMemo(
    () => cageDayRuleRates(selectedOperatorMappedSessions),
    [selectedOperatorMappedSessions],
  );
  const operatorFocusLines = useMemo(
    () => getDailyGuidance(selectedOperatorSessions)
      .flatMap((item) => item.guidance)
      .slice(0, 3),
    [selectedOperatorSessions],
  );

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
            for (const operator of operatorsData) {
              nextNames[operator.id] = operator.name;
            }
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

  return (
    <div style={st.page}>
      <div style={st.headerBar}>
        <h1 style={st.title}>Fôringsinnsikt</h1>
        <span style={st.sub}>5 førere · 5 anlegg · 10 merder · 30 dager</span>
      </div>
      <div style={st.grid}>
        {/* KPI row */}
        <div style={{ gridArea: 'kpi', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          <KPI label="Fôrfaktor" val={overview.avgEstimatedFcr.toFixed(2)} hint="Merdnivå gjennomsnitt" color={fcrC(overview.avgEstimatedFcr)} />
          <KPI label="Strategi-etterlevelse" val={`${siteTotal.toFixed(1)}%`} hint="Merd-dag gjennomsnitt" color={scoreC(siteTotal)} />
          <KPI label="Verdi sendt ut" val={`${fmtKr(verdi)} kr`} hint={`${fmtTonn(totalKg)} × ${FEED_PRICE} kr/kg`} color={P.blue} />
          <KPI label="Estimert svinn" val={`${fmtKr(verdi * svinnPct / 100)} kr`} hint={`${svinnPct.toFixed(1)} % svinnandel`} color={P.amber} />
        </div>

        {/* Trend */}
        <div style={{ ...st.card, gridArea: 'trnd' }}>
          <div style={st.cardL}>Fôringsutvikling</div>
          <TrendPanel data={trend} />
        </div>

        {/* Strategy radar + detail */}
        <div style={{ ...st.card, gridArea: 'whl', display: 'flex', flexDirection: 'column' as const, alignItems: 'center' }}>
          <div style={{ ...st.cardL, alignSelf: 'stretch' }}>Strategiradar</div>
          <RadarChart a={siteScores} size={166} />
          <div style={{ alignSelf: 'stretch' }}>
            <StratDetail points={siteStrat} />
          </div>
        </div>

        {/* Svinn */}
        <div style={{ ...st.card, gridArea: 'svn' }}>
          <div style={st.cardL}>Svinnkontroll</div>
          <SvinnKort verdi={verdi} pct={svinnPct} onChange={setSvinnPct} />
        </div>

        {/* Sammenlign */}
        <div style={{ ...st.card, gridArea: 'cmp' }}>
          <div style={st.cardL}>Sammenlign strategietterlevelse</div>
          <Sammenlign sessions={SESSIONS} />
        </div>

        {/* Varsler */}
        <div style={{ ...st.card, gridArea: 'var' }}>
          <div style={st.cardL}>Varsler</div>
          <Varsler signals={risks} />
        </div>

        {/* Merdmatrise */}
        <div style={{ ...st.card, gridArea: 'mat' }}>
          <div style={st.cardL}>Merdmatrise</div>
          <Merdmatrise cageData={cages} sessions={SESSIONS} />
        </div>

        {/* Compact daily focus */}
        <div style={{ ...st.card, gridArea: 'foc' }}>
          <div style={st.cardL}>Today's Focus</div>
          {focusLines.length === 0 ? (
            <div style={{ fontSize: 11, color: P.t2 }}>Execution is stable — continue current feeding strategy</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, color: P.t2, display: 'grid', gap: 3 }}>
              {focusLines.map((line, i) => (
                <li key={i} style={{ fontSize: 11 }}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Operator Focus */}
        <div style={{ ...st.card, gridArea: 'opf' }}>
          <div style={st.cardL}>Operator Focus</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: P.t1, marginBottom: 4 }}>
            {operatorFocusName}
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: scoreC(operatorFocusScore), fontVariantNumeric: 'tabular-nums', lineHeight: 1, marginBottom: 10 }}>
            {operatorFocusScore.toFixed(1)}%
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
            <RadarChart a={operatorFocusRadar} size={150} />
          </div>
          {operatorFocusLines.length === 0 ? (
            <div style={{ fontSize: 11, color: P.t2 }}>Execution is stable — continue current feeding strategy</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, color: P.t2, display: 'grid', gap: 3 }}>
              {operatorFocusLines.map((line, i) => (
                <li key={i} style={{ fontSize: 11 }}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div style={{ ...st.card, marginTop: 10, maxWidth: 1080 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: showSessionDetails ? 10 : 0 }}>
          <div style={st.cardL}>Detaljerte øktvurderinger</div>
          <button
            onClick={() => setShowSessionDetails(prev => !prev)}
            style={st.togBtn}
          >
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

// =============================================================================
// STYLES
// =============================================================================

const st: Record<string, React.CSSProperties> = {
  page: { padding: '22px 26px 44px', minHeight: '100vh', background: 'linear-gradient(180deg, rgba(12,12,18,0.95) 0%, rgba(8,8,12,1) 100%)' },
  headerBar: { display: 'flex', alignItems: 'baseline', gap: 12, maxWidth: 1080, marginBottom: 14 },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 2.1fr) minmax(260px, 1fr) minmax(240px, 1fr)',
    gridTemplateAreas: [
      '"kpi kpi kpi"',
      '"trnd whl svn"',
      '"cmp cmp var"',
      '"mat mat mat"',
      '"foc foc opf"',
    ].join(' '),
    gap: 14,
    maxWidth: 1080,
    alignItems: 'start',
  },

  title: { margin: 0, fontSize: 17, fontWeight: 700, color: P.t1, letterSpacing: '-0.02em' },
  sub: { fontSize: 11, color: P.t3 },

  card: { padding: '14px 16px', background: P.bg, borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 8 },
  cardL: { fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: P.t3, marginBottom: 4 },
  cardS: { fontSize: 8, color: P.t4, marginBottom: 4 },

  kpiCard: { padding: '14px 16px 13px', background: P.bg, borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 8 },
  kpiLabel: { fontSize: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: P.t3, marginBottom: 3 },
  kpiVal: { fontSize: 21, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1, marginBottom: 4 },
  kpiHint: { fontSize: 8, color: P.t4 },

  togBtn: { padding: '3px 9px', fontSize: 8.5, fontWeight: 600, color: P.t3, background: 'rgba(255,255,255,0.03)', borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 4, cursor: 'pointer' },
  togAct: { color: P.t1, background: 'rgba(255,255,255,0.07)', borderColor: 'rgba(255,255,255,0.12)' },
  stepBtn: { width: 24, height: 24, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600, color: P.t2, background: 'rgba(255,255,255,0.04)', borderWidth: 1, borderStyle: 'solid', borderColor: P.border, cursor: 'pointer' },

  cmpToggle: { display: 'flex', gap: 4, marginBottom: 10 },
  cmpSels: { display: 'flex', gap: 10, marginBottom: 10 },
  cmpSelCol: { flex: 1, display: 'flex', alignItems: 'center', gap: 6 },
  cmpLbl: { fontSize: 10, fontWeight: 700, minWidth: 12 },
  sel: { flex: 1, padding: '4px 8px', fontSize: 10, fontWeight: 500, color: P.t1, background: 'rgba(255,255,255,0.04)', borderWidth: 1, borderStyle: 'solid', borderColor: P.border, borderRadius: 5, cursor: 'pointer' },

  alert: { display: 'flex', gap: 8, padding: '7px 10px', background: 'rgba(255,255,255,0.012)', borderWidth: 1, borderStyle: 'solid', borderColor: 'rgba(255,255,255,0.035)', borderRadius: 6, alignItems: 'flex-start' },
  sevBadge: { fontSize: 7, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', padding: '2px 5px', borderRadius: 3, flexShrink: 0, marginTop: 1 },
  alertT: { fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.68)', lineHeight: 1.25, marginBottom: 1 },
  alertD: { fontSize: 8, color: P.t3, lineHeight: 1.3 },

  stratRow: { display: 'flex', alignItems: 'center', gap: 3, padding: '2px 0', borderBottom: '1px solid rgba(255,255,255,0.015)' },
  stratDot: { width: 5, height: 5, borderRadius: '50%', flexShrink: 0 },
  stratLabel: { flex: 2, fontSize: 7.5, color: P.t3, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  stratMaal: { flex: 1.2, fontSize: 7.5, color: P.t4, fontVariantNumeric: 'tabular-nums', textAlign: 'right' },
  stratActual: { flex: 1, fontSize: 7.5, color: P.t2, fontVariantNumeric: 'tabular-nums', textAlign: 'right' },
  stratScore: { width: 28, fontSize: 8, fontWeight: 700, fontVariantNumeric: 'tabular-nums', textAlign: 'right' },

  matLI: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 8.5, color: P.t3 },
  matSw: { width: 10, height: 10, display: 'inline-block' },

  empty: { fontSize: 10, color: P.t3, padding: '12px 0', textAlign: 'center' },
};
