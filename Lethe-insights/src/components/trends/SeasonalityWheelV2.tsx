/**
 * SeasonalityWheelV3 — Multi-layer Year Wheel
 *
 * Three concentric ring encodings per month-segment:
 *   1. TRAFFIC  (outer) — radius scales with session volume
 *   2. ENGAGEMENT (mid) — band thickness scales with posts/session
 *   3. MOOD     (inner) — fill color encodes positive / negative mood balance
 *
 * Self-explanatory visual features:
 *   - Center hub displays peak and low months at a glance
 *   - Peak month: accent glow arc on outer ring + emphasised label
 *   - Low month: muted segment opacity
 *   - Wide contrast range makes the activity pattern visible instantly
 *   - Hover tooltip for full numeric detail
 *
 * Ring geometry is defined as a centralised config object so future
 * monthly or weekly wheel variants can reuse the same rendering core.
 *
 * DualSeasonalityWheels renders A / B side-by-side when Compare is on.
 */

import { useState, useMemo, useRef, useCallback } from 'react';
import type { YearWheelMonth } from '../../hooks/useYearWheelV1';
import { toCalendar, findMarkers, type MarkerSet } from '../../engine/trends/seasonality';

// =============================================================================
// RING GEOMETRY — centralised for future month / week wheel variants
// =============================================================================

const SIZE = 290;
const CX = SIZE / 2;
const CY = SIZE / 2;

const SEGMENTS = 12;
const SEG_DEG = 360 / SEGMENTS;
const GAP_DEG = 1.8;

const RING = {
  outer: { base: 100, amp: 30, band: 22 },
  mid:   { base: 100 - 22 - 4, thickMin: 8, thickAmp: 14 },
  inner: { outer: 100 - 22 - 4 - 8 - 14 - 4, band: 16 },
  hub:   { r: 26 },
} as const;

const LABEL_R = RING.outer.base + RING.outer.amp + 12;
const HOVER_GRACE_MS = 80;

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// =============================================================================
// POLAR MATH
// =============================================================================

function toRad(deg: number) { return (deg * Math.PI) / 180; }

function polarXY(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = toRad(deg - 90);
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(
  cx: number, cy: number,
  rOuter: number, rInner: number,
  startDeg: number, endDeg: number,
): string {
  const s = toRad(startDeg - 90);
  const e = toRad(endDeg - 90);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  const ox1 = cx + rOuter * Math.cos(s), oy1 = cy + rOuter * Math.sin(s);
  const ox2 = cx + rOuter * Math.cos(e), oy2 = cy + rOuter * Math.sin(e);
  const ix1 = cx + rInner * Math.cos(e), iy1 = cy + rInner * Math.sin(e);
  const ix2 = cx + rInner * Math.cos(s), iy2 = cy + rInner * Math.sin(s);
  return [
    `M${n(ox1)},${n(oy1)}`,
    `A${rOuter},${rOuter} 0 ${large} 1 ${n(ox2)},${n(oy2)}`,
    `L${n(ix1)},${n(iy1)}`,
    `A${rInner},${rInner} 0 ${large} 0 ${n(ix2)},${n(iy2)}`,
    'Z',
  ].join(' ');
}

function n(v: number) { return v.toFixed(2); }
function clamp01(v: number) { return Math.max(0, Math.min(1, v)); }
function lerp(a: number, b: number, t: number) { return a + (b - a) * clamp01(t); }

function fmtCompact(v: number) {
  if (v >= 10000) return `${(v / 1000).toFixed(0)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.round(v));
}

function fmtBal(b: number | null) {
  if (b == null) return '—';
  return (b >= 0 ? '+' : '') + b.toFixed(3);
}

// =============================================================================
// COLORS — wide contrast range so the pattern reads at a glance
// =============================================================================

function sessionsColor(t: number): string {
  return `rgba(70,155,255,${lerp(0.05, 0.85, t).toFixed(2)})`;
}

function ppsColor(t: number): string {
  return `rgba(155,95,220,${lerp(0.05, 0.75, t).toFixed(2)})`;
}

function moodFill(balance: number | null): string {
  if (balance == null) return 'rgba(255,255,255,0.04)';
  if (balance > 0.12) return `rgba(70,200,120,${lerp(0.2, 0.85, balance).toFixed(2)})`;
  if (balance < -0.12) return `rgba(220,80,80,${lerp(0.2, 0.85, Math.abs(balance)).toFixed(2)})`;
  return 'rgba(255,255,255,0.08)';
}

function moodGlow(balance: number | null): string {
  if (balance == null) return 'none';
  if (balance > 0.12) return `rgba(70,200,120,${lerp(0.08, 0.55, balance).toFixed(2)})`;
  if (balance < -0.12) return `rgba(220,80,80,${lerp(0.08, 0.55, Math.abs(balance)).toFixed(2)})`;
  return 'none';
}

const PEAK_ACCENT = 'rgba(100,190,255,0.5)';

// =============================================================================
// WHEEL
// =============================================================================

interface WheelProps {
  months: YearWheelMonth[];
  size?: number;
  compact?: boolean;
}

function Wheel({ months, size = SIZE, compact = false }: WheelProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enter = useCallback((i: number) => {
    if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
    setHovered(i);
  }, []);

  const leaveSegment = useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHovered(null), HOVER_GRACE_MS);
  }, []);

  const leaveSvg = useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setHovered(null);
  }, []);

  const maxSessions = useMemo(() => Math.max(...months.map(m => m.sessions), 1), [months]);
  const maxPps = useMemo(() => Math.max(...months.map(m => m.postsPerSession ?? 0), 0.01), [months]);
  const mk = useMemo(() => findMarkers(months), [months]);
  const allZero = useMemo(() => months.every(m => m.sessions === 0), [months]);

  if (allZero) return <div style={st.empty}>No seasonality data yet</div>;

  const scale = size / SIZE;
  const glowId = `glow_${size}`;
  const peakGlowId = `peakGlow_${size}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: compact ? 4 : 8 }}>
      <div style={st.wheelContainer}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          style={{ display: 'block' }}
          onPointerLeave={leaveSvg}
        >
          <defs>
            <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <filter id={peakGlowId} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" result="glow" />
              <feMerge><feMergeNode in="glow" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>

          {/* Subtle radial guide circles */}
          {[0.33, 0.66, 1.0].map(frac => (
            <circle
              key={frac}
              cx={CX} cy={CY} r={RING.outer.base + frac * RING.outer.amp}
              fill="none"
              stroke="rgba(255,255,255,0.04)"
              strokeWidth={0.5}
              strokeDasharray={frac < 1 ? '2 5' : 'none'}
              style={{ pointerEvents: 'none' }}
            />
          ))}

          {/* Month segments */}
          {months.map((m, i) => {
            const startDeg = i * SEG_DEG + GAP_DEG / 2;
            const endDeg = (i + 1) * SEG_DEG - GAP_DEG / 2;

            const sNorm = clamp01(m.sessions / maxSessions);
            const pNorm = clamp01((m.postsPerSession ?? 0) / maxPps);

            const outerR = RING.outer.base + sNorm * RING.outer.amp;
            const outerInnerR = outerR - RING.outer.band;

            const midOuter = RING.mid.base;
            const midThick = RING.mid.thickMin + pNorm * RING.mid.thickAmp;
            const midInner = midOuter - midThick;

            const innerOuter = RING.inner.outer;
            const innerInner = innerOuter - RING.inner.band;

            const isPeak = mk.peakSessions === i;
            const isLow = mk.lowSessions === i;
            const isHovered = hovered === i;
            const dimmed = hovered != null && !isHovered;
            const glow = moodGlow(m.moodBalance);

            const segOpacity = dimmed ? 0.3 : isLow ? 0.5 : 1;

            const hitOuterR = RING.outer.base + RING.outer.amp + 2;
            const hitInnerR = innerInner - 1;

            return (
              <g key={i} style={{ opacity: segOpacity, transition: 'opacity 0.15s ease' }}>
                {/* Hit area */}
                <path
                  d={arcPath(CX, CY, hitOuterR, hitInnerR, startDeg, endDeg)}
                  fill="transparent" stroke="none" style={{ cursor: 'default' }}
                  onPointerEnter={() => enter(i)} onPointerLeave={leaveSegment}
                />
                {/* Outer ring — traffic */}
                <path
                  d={arcPath(CX, CY, outerR, outerInnerR, startDeg, endDeg)}
                  fill={sessionsColor(sNorm)}
                  stroke={isHovered ? 'rgba(255,255,255,0.2)' : isPeak ? PEAK_ACCENT : 'rgba(255,255,255,0.03)'}
                  strokeWidth={isHovered ? 1 : isPeak ? 1.2 : 0.5}
                  style={{ pointerEvents: 'none' }}
                />
                {/* Mid ring — engagement */}
                <path
                  d={arcPath(CX, CY, midOuter, midInner, startDeg, endDeg)}
                  fill={ppsColor(pNorm)}
                  stroke="rgba(255,255,255,0.03)" strokeWidth={0.5}
                  style={{ pointerEvents: 'none' }}
                />
                {/* Inner ring — mood */}
                <path
                  d={arcPath(CX, CY, innerOuter, innerInner, startDeg, endDeg)}
                  fill={moodFill(m.moodBalance)}
                  stroke={glow !== 'none' ? glow : 'rgba(255,255,255,0.02)'}
                  strokeWidth={glow !== 'none' ? 2 : 0.5}
                  filter={glow !== 'none' ? `url(#${glowId})` : undefined}
                  style={{ pointerEvents: 'none' }}
                />
                {/* Peak accent glow — luminous halo on peak traffic month */}
                {isPeak && (
                  <path
                    d={arcPath(CX, CY, outerR + 3, outerR + 0.5, startDeg, endDeg)}
                    fill="rgba(100,190,255,0.22)"
                    stroke="none"
                    filter={`url(#${peakGlowId})`}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
              </g>
            );
          })}

          {/* Month labels */}
          {MONTH_LABELS.map((label, i) => {
            const midDeg = (i + 0.5) * SEG_DEG;
            const [lx, ly] = polarXY(CX, CY, LABEL_R, midDeg);
            const isPeak = mk.peakSessions === i;
            const isLow = mk.lowSessions === i;
            return (
              <text
                key={label}
                x={lx} y={ly}
                textAnchor="middle" dominantBaseline="middle"
                fontSize={7.5 / scale}
                fontWeight={hovered === i || isPeak ? 700 : isLow ? 400 : 500}
                fill={
                  hovered === i ? 'rgba(255,255,255,0.9)'
                  : isPeak ? 'rgba(100,180,255,0.9)'
                  : isLow ? 'rgba(255,255,255,0.28)'
                  : 'rgba(255,255,255,0.38)'
                }
                style={{ transition: 'fill 0.12s ease', letterSpacing: '0.03em', pointerEvents: 'none' }}
              >
                {label}
              </text>
            );
          })}

          {/* Inline value labels for peak and low traffic months */}
          {[mk.peakSessions, mk.lowSessions].map(idx => {
            if (idx == null) return null;
            const midDeg = (idx + 0.5) * SEG_DEG;
            const sNorm = clamp01(months[idx].sessions / maxSessions);
            const valR = RING.outer.base + sNorm * RING.outer.amp + 20;
            const [vx, vy] = polarXY(CX, CY, valR, midDeg);
            const isPeak = mk.peakSessions === idx;
            return (
              <text
                key={`val-${idx}`}
                x={vx} y={vy}
                textAnchor="middle" dominantBaseline="middle"
                fontSize={7} fontWeight={700}
                fill={isPeak ? 'rgba(100,180,255,0.85)' : 'rgba(255,255,255,0.4)'}
                style={{ pointerEvents: 'none', fontVariantNumeric: 'tabular-nums' }}
              >
                {fmtCompact(months[idx].sessions)}
              </text>
            );
          })}

          {/* Center hub — peak / low at a glance */}
          <circle
            cx={CX} cy={CY} r={RING.hub.r}
            fill="rgba(12,12,18,0.85)"
            stroke="rgba(255,255,255,0.04)" strokeWidth={0.5}
          />
          {mk.peakSessions != null && (
            <>
              <text
                x={CX} y={CY - 8}
                textAnchor="middle" dominantBaseline="middle"
                fontSize={5.5} fontWeight={600}
                fill="rgba(100,180,255,0.5)"
                style={{ letterSpacing: '0.14em', pointerEvents: 'none' }}
              >
                PEAK
              </text>
              <text
                x={CX} y={CY + 3}
                textAnchor="middle" dominantBaseline="middle"
                fontSize={11} fontWeight={700}
                fill="rgba(100,180,255,0.85)"
                style={{ pointerEvents: 'none' }}
              >
                {MONTH_LABELS[mk.peakSessions]}
              </text>
            </>
          )}
          {mk.lowSessions != null && (
            <text
              x={CX} y={CY + 15}
              textAnchor="middle" dominantBaseline="middle"
              fontSize={6} fontWeight={500}
              fill="rgba(255,255,255,0.25)"
              style={{ pointerEvents: 'none' }}
            >
              Low: {MONTH_LABELS[mk.lowSessions]}
            </text>
          )}
        </svg>

        {hovered != null && <WheelTooltip month={months[hovered]} index={hovered} />}
      </div>

      {!compact && <CompactSummary months={months} mk={mk} />}
    </div>
  );
}

// =============================================================================
// TOOLTIP
// =============================================================================

function WheelTooltip({ month: m, index }: { month: YearWheelMonth; index: number }) {
  return (
    <div style={st.tooltip}>
      <div style={st.tooltipTitle}>{MONTH_LABELS[index]}</div>
      <TRow dot="#469bff" label="Sessions" value={m.sessions.toLocaleString()} />
      <TRow dot="#9b5fdc" label="Posts / ses" value={m.postsPerSession?.toFixed(2) ?? '—'} />
      <TRow dot={moodFill(m.moodBalance)} label="Mood" value={fmtBal(m.moodBalance)} />
    </div>
  );
}

function TRow({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <div style={st.tooltipRow}>
      <span style={{ ...st.dot, background: dot }} />
      <span>{label}</span>
      <span style={st.tooltipVal}>{value}</span>
    </div>
  );
}

// =============================================================================
// COMPACT SUMMARY — secondary mood / engagement footnote
// =============================================================================

function CompactSummary({ months, mk }: { months: YearWheelMonth[]; mk: MarkerSet }) {
  const items: { label: string; color: string }[] = [];
  if (mk.peakPps != null) {
    items.push({
      label: `Engagement peaks in ${MONTH_LABELS[mk.peakPps]}`,
      color: 'rgba(155,95,220,0.6)',
    });
  }
  if (mk.bestMood != null) {
    items.push({
      label: `Positive mood peaks in ${MONTH_LABELS[mk.bestMood]}`,
      color: 'rgba(70,200,120,0.6)',
    });
  }
  if (mk.worstMood != null) {
    items.push({
      label: `Negative mood peaks in ${MONTH_LABELS[mk.worstMood]}`,
      color: 'rgba(220,80,80,0.6)',
    });
  }
  if (items.length === 0) return null;

  return (
    <div style={st.compactSummary}>
      {items.map((item, i) => (
        <span key={i} style={{ ...st.compactItem, color: item.color }}>{item.label}</span>
      ))}
    </div>
  );
}

// =============================================================================
// LEGEND
// =============================================================================

function Legend() {
  return (
    <div style={st.legend}>
      <LI color="#469bff" label="Traffic" />
      <LI color="#9b5fdc" label="Engagement" />
      <LI color="#46c878" label="Mood +" />
      <LI color="#dc5050" label="Mood −" />
    </div>
  );
}

function LI({ color, label }: { color: string; label: string }) {
  return (
    <div style={st.legendItem}>
      <div style={{ width: 7, height: 7, borderRadius: 2, flexShrink: 0, background: color }} />
      <span>{label}</span>
    </div>
  );
}

// =============================================================================
// DUAL COMPARE WRAPPER (exported)
// =============================================================================

export interface DualSeasonalityWheelsProps {
  aData: YearWheelMonth[];
  bData: YearWheelMonth[] | null;
  aLabel?: string;
  bLabel?: string;
  loading: boolean;
  error: string | null;
}

export function DualSeasonalityWheels({
  aData, bData, aLabel, bLabel, loading, error,
}: DualSeasonalityWheelsProps) {
  const aMonths = useMemo(() => toCalendar(aData), [aData]);
  const bMonths = useMemo(() => bData ? toCalendar(bData) : null, [bData]);

  if (loading) return <div style={st.empty}>Loading seasonality...</div>;
  if (error) return <div style={{ ...st.empty, color: 'rgba(220,120,120,0.8)' }}>{error}</div>;

  const dual = bMonths != null;

  return (
    <div>
      {dual ? (
        <div style={st.dualGrid}>
          <div style={st.wheelColumn}>
            {aLabel && <div style={st.scopeLabel}>{aLabel}</div>}
            <Wheel months={aMonths} size={240} compact />
          </div>
          <div style={st.wheelColumn}>
            {bLabel && <div style={{ ...st.scopeLabel, color: 'rgba(255,180,100,0.85)' }}>{bLabel}</div>}
            <Wheel months={bMonths} size={240} compact />
          </div>
        </div>
      ) : (
        <Wheel months={aMonths} size={SIZE} />
      )}
      <Legend />
    </div>
  );
}

// =============================================================================
// STYLES
// =============================================================================

const st = {
  empty: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    padding: '24px 0',
    textAlign: 'center' as const,
  },
  wheelContainer: {
    position: 'relative' as const,
    flexShrink: 0,
  },
  tooltip: {
    position: 'absolute' as const,
    top: 4,
    right: 4,
    background: 'rgba(10,10,16,0.94)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: '10px 14px',
    minWidth: 140,
    backdropFilter: 'blur(10px)',
    zIndex: 10,
    pointerEvents: 'none' as const,
  },
  tooltipTitle: {
    fontSize: 11,
    fontWeight: 700 as const,
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 6,
    letterSpacing: '0.04em',
  },
  tooltipRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 9,
    color: 'rgba(255,255,255,0.5)',
    padding: '1.5px 0',
  },
  tooltipVal: {
    marginLeft: 'auto' as const,
    fontWeight: 600 as const,
    color: 'rgba(255,255,255,0.8)',
    fontVariantNumeric: 'tabular-nums' as const,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: '50%' as const,
    flexShrink: 0,
  } as React.CSSProperties,
  legend: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    justifyContent: 'center',
    gap: '4px 12px',
    marginTop: 8,
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    fontSize: 8,
    color: 'rgba(255,255,255,0.32)',
  },
  dualGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 12,
    alignItems: 'start',
  },
  wheelColumn: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    gap: 6,
  },
  scopeLabel: {
    fontSize: 9,
    fontWeight: 700 as const,
    color: 'rgba(100,180,255,0.85)',
    letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
  },
  compactSummary: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    justifyContent: 'center',
    gap: '2px 14px',
    paddingTop: 2,
  },
  compactItem: {
    fontSize: 9,
    fontWeight: 500 as const,
  },
};
