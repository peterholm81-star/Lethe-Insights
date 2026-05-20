import { createClient } from '@supabase/supabase-js';
import { computeAndUpdateAllSessions } from '../engine/feeding/dbStrategy';

declare const process: { env: Record<string, string | undefined> };

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || '',
  process.env.VITE_SUPABASE_ANON_KEY || ''
);

console.log('ENV CHECK:', {
  url: process.env.VITE_SUPABASE_URL,
  key: process.env.VITE_SUPABASE_ANON_KEY ? 'OK' : 'MISSING'
});

async function runStrategyUpdate() {
  try {
    await computeAndUpdateAllSessions(supabase);
    console.log('Strategy update completed');
  } catch (err) {
    console.error('Error running strategy update:', err);
  }
}

runStrategyUpdate();
