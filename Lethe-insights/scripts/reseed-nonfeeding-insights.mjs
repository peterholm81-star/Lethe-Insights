import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const noReset = args.includes('--no-reset');

function readEnvFiles() {
  const candidates = [
    path.join(root, '.env.local'),
    path.join(root, '.env'),
    path.join(root, '.env.development'),
    path.join(root, '.env.development.local'),
  ];

  const out = {};

  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let value = line.slice(idx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      out[key] = value;
    }
  }

  return out;
}

const fileEnv = readEnvFiles();

function readSupabasePoolerUrl() {
  const poolerFile = path.resolve(root, '..', 'supabase', '.temp', 'pooler-url');
  if (!fs.existsSync(poolerFile)) return '';
  const value = fs.readFileSync(poolerFile, 'utf8').trim();
  return value.startsWith('postgresql://') || value.startsWith('postgres://')
    ? value
    : '';
}

const discoveredPoolerUrl = readSupabasePoolerUrl();

const dbUrlFlagIdx = args.findIndex(arg => arg === '--database-url');
const dbUrl =
  (dbUrlFlagIdx >= 0 ? args[dbUrlFlagIdx + 1] : null) ||
  process.env.DATABASE_URL ||
  fileEnv.DATABASE_URL ||
  process.env.SUPABASE_DB_URL ||
  fileEnv.SUPABASE_DB_URL ||
  process.env.PGURL ||
  fileEnv.PGURL ||
  discoveredPoolerUrl ||
  '';

const dbUrlSource =
  (dbUrlFlagIdx >= 0 ? 'command flag' : null) ||
  (process.env.DATABASE_URL ? 'process environment: DATABASE_URL' : null) ||
  (fileEnv.DATABASE_URL ? 'local env file: DATABASE_URL' : null) ||
  (process.env.SUPABASE_DB_URL ? 'process environment: SUPABASE_DB_URL' : null) ||
  (fileEnv.SUPABASE_DB_URL ? 'local env file: SUPABASE_DB_URL' : null) ||
  (process.env.PGURL ? 'process environment: PGURL' : null) ||
  (fileEnv.PGURL ? 'local env file: PGURL' : null) ||
  (discoveredPoolerUrl ? '../supabase/.temp/pooler-url' : null) ||
  'unknown';

function validateDbUrl(connectionString, source) {
  try {
    const u = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(u.protocol)) {
      throw new Error(`Unsupported protocol: ${u.protocol}`);
    }
    if (!u.hostname) {
      throw new Error('Missing hostname');
    }
    if (!u.username) {
      throw new Error('Missing username');
    }

    // Supabase pooler/direct URLs require a password; the discovered temp pooler URL
    // in this project contains only host/user and is not directly usable by pg.
    if (source === '../supabase/.temp/pooler-url' && !u.password) {
      throw new Error(
        [
          'The discovered ../supabase/.temp/pooler-url is incomplete for direct DB access.',
          'It does not contain a password, so the reseed runner cannot authenticate.',
          'Add SUPABASE_DB_URL=postgresql://... to .env.local or pass --database-url "postgresql://...".',
        ].join('\n'),
      );
    }

    return u;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Invalid database connection setup.');
    console.error(`Source: ${source}`);
    console.error(message);
    process.exit(1);
  }
}

if (!dbUrl) {
  console.error(
    [
      'Missing database URL.',
      'Add one of DATABASE_URL / SUPABASE_DB_URL / PGURL to .env.local, or make sure ../supabase/.temp/pooler-url exists, or pass:',
      '  --database-url "postgresql://..."',
    ].join('\n'),
  );
  process.exit(1);
}

validateDbUrl(dbUrl, dbUrlSource);

const files = [
  !noReset && path.join(root, 'sql', 'dev_reset_nonfeeding_insights.sql'),
  path.join(root, 'sql', 'dev_seed_nonfeeding_insights.sql'),
  path.join(root, 'sql', 'dev_seed_nonfeeding_mood.sql'),
  path.join(root, 'sql', 'dev_verify_nonfeeding_insights.sql'),
].filter(Boolean);

function logVerification(result) {
  const results = Array.isArray(result) ? result : [result];
  const summaryLines = [];

  for (const res of results) {
    if (!res?.rows?.length) continue;
    const first = res.rows[0];
    if (
      first &&
      typeof first === 'object' &&
      'metric' in first &&
      'value' in first
    ) {
      summaryLines.push(`   - ${first.metric}: ${first.value}`);
    }
  }

  if (summaryLines.length > 0) {
    console.log('Verification summary:');
    for (const line of summaryLines) console.log(line);
  } else {
    console.log('Verification summary: completed (see SQL result sets in database if needed)');
  }
}

async function runFile(client, file) {
  const rel = path.relative(root, file);
  console.log(`\nRunning ${rel}...`);
  const sql = fs.readFileSync(file, 'utf8');
  try {
    const result = await client.query({ text: sql, queryMode: 'simple' });
    console.log(`Completed ${rel}`);
    if (path.basename(file) === 'dev_verify_nonfeeding_insights.sql') {
      logVerification(result);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Failed ${rel}`);
    console.error(message);
    throw error;
  }
}

async function main() {
  console.log('Non-feeding Lethe Insights reseed');
  console.log(`Reset phase: ${noReset ? 'skipped' : 'enabled'}`);
  console.log(`DB connection source: ${dbUrlSource}`);
  console.log('Feeding is excluded by design.\n');

  const client = new Client({
    connectionString: dbUrl,
    ssl: dbUrl.includes('supabase.com') ? { rejectUnauthorized: false } : undefined,
  });

  try {
    console.log('Connecting to DB...');
    await client.connect();
    console.log('Connected.\n');

    for (const file of files) {
      await runFile(client, file);
    }

    console.log('\nReseed complete.');
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error('\nReseed failed.');
  console.error(message);
  process.exit(1);
});
