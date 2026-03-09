/**
 * SignalHeader — Generic 4-card mission-control header.
 *
 * Renders an array of SignalCardData as compact, scannable cards.
 * Product-agnostic: the same component can be reused in any analytics
 * dashboard that produces SignalCardData (Lethe, aquaculture, etc.).
 */

import type { SignalCardData } from '../../engine/trends/signals';

// =============================================================================
// SENTIMENT STYLING
// =============================================================================

const SENTIMENT_COLORS: Record<SignalCardData['sentiment'], {
  value: string;
  border: string;
  glow: string;
  icon: string;
}> = {
  positive: {
    value: 'rgba(100, 210, 160, 0.95)',
    border: 'rgba(100, 210, 160, 0.15)',
    glow: 'rgba(100, 210, 160, 0.06)',
    icon: '▲',
  },
  negative: {
    value: 'rgba(220, 120, 120, 0.95)',
    border: 'rgba(220, 120, 120, 0.15)',
    glow: 'rgba(220, 120, 120, 0.06)',
    icon: '▼',
  },
  neutral: {
    value: 'rgba(255, 255, 255, 0.6)',
    border: 'rgba(255, 255, 255, 0.08)',
    glow: 'transparent',
    icon: '—',
  },
};

// =============================================================================
// PROPS
// =============================================================================

export interface SignalHeaderProps {
  cards: SignalCardData[];
  loading?: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function SignalHeader({ cards, loading }: SignalHeaderProps) {
  if (loading) {
    return (
      <div style={st.grid}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={st.card}>
            <div style={st.skeleton} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={st.grid}>
      {cards.map((c, i) => {
        const palette = SENTIMENT_COLORS[c.sentiment];
        return (
          <div
            key={i}
            style={{
              ...st.card,
              borderColor: palette.border,
              background: `linear-gradient(135deg, rgba(20,20,30,0.92) 0%, rgba(15,15,22,0.96) 100%), ${palette.glow}`,
            }}
          >
            <div style={st.label}>{c.label}</div>
            <div style={{ ...st.value, color: palette.value }}>
              {c.value !== '—' && c.sentiment !== 'neutral' && (
                <span style={st.icon}>{palette.icon}</span>
              )}
              {c.value}
            </div>
            <div style={st.detail}>{c.detail}</div>
          </div>
        );
      })}
    </div>
  );
}

// =============================================================================
// STYLES
// =============================================================================

const st: Record<string, React.CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: 12,
    marginBottom: 16,
  },
  card: {
    padding: '14px 16px',
    background: 'linear-gradient(135deg, rgba(20,20,30,0.92) 0%, rgba(15,15,22,0.96) 100%)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    boxShadow: '0 2px 12px rgba(0,0,0,0.2)',
    minWidth: 0,
  },
  label: {
    fontSize: 9,
    fontWeight: 600,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.4)',
    marginBottom: 6,
  },
  value: {
    fontSize: 20,
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    lineHeight: 1.1,
    marginBottom: 4,
    display: 'flex',
    alignItems: 'baseline',
    gap: 4,
  },
  icon: {
    fontSize: 11,
    lineHeight: 1,
  },
  detail: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.35)',
    lineHeight: 1.3,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  skeleton: {
    height: 48,
    borderRadius: 6,
    background: 'rgba(255,255,255,0.03)',
    animation: 'pulse 1.5s ease-in-out infinite',
  },
};
