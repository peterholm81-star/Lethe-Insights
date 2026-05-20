import { explainSession } from './strategyExplain';

const GUIDANCE_MAP: Array<{ match: string; guidance: string }> = [
  { match: 'Started first meal later than planned', guidance: 'Focus on starting feeding earlier today' },
  { match: 'Started first meal earlier than planned', guidance: 'Hold the planned start timing more consistently' },
  { match: 'Meal pause was shorter than planned', guidance: 'Allow more pause time between meals' },
  { match: 'Meal pause was longer than planned', guidance: 'Tighten meal pauses towards strategy target' },
  { match: 'Max feed rate was higher than planned', guidance: 'Avoid overshooting max dose today' },
  { match: 'Max feed rate was lower than planned', guidance: 'Ramp faster towards planned max dose' },
  { match: 'End feed rate was higher than planned', guidance: 'Reduce end feed rate towards target' },
  { match: 'End feed rate was lower than planned', guidance: 'Hold end feed rate closer to target' },
  { match: 'Stopped last meal later than planned', guidance: 'Stop the last meal closer to the planned cutoff' },
  { match: 'Stopped last meal earlier than planned', guidance: 'Avoid ending the last meal too early' },
  { match: 'Camera depth at meal end was deeper than planned', guidance: 'Bring camera depth up closer to the planned level' },
  { match: 'Camera depth at meal end was shallower than planned', guidance: 'Maintain proper camera depth at meal end' },
];

export interface CageDailyGuidance {
  cageId: string;
  guidance: string[];
}

export function getDailyGuidance(sessions: any[]): CageDailyGuidance[] {
  const byCage = new Map<string, any[]>();

  for (const session of sessions) {
    const cageId = session?.cage_id ?? 'unknown';
    const arr = byCage.get(cageId) ?? [];
    arr.push(session);
    byCage.set(cageId, arr);
  }

  return [...byCage.entries()].map(([cageId, cageSessions]) => {
    const recentSessions = cageSessions.slice(-3);
    const counts = new Map<string, number>();

    for (const session of recentSessions) {
      const issues = explainSession(session);
      for (const issue of issues) {
        if (issue === 'Execution matched the planned feeding strategy') continue;
        counts.set(issue, (counts.get(issue) ?? 0) + 1);
      }
    }

    if (counts.size === 0) {
      return {
        cageId,
        guidance: ['Execution is stable'],
      };
    }

    const guidance = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([issue]) => {
        const mapped = GUIDANCE_MAP.find((entry) => entry.match === issue);
        return mapped?.guidance ?? issue;
      });

    return { cageId, guidance };
  });
}
