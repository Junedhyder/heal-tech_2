import EmbeddedPostgres from 'embedded-postgres';
import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');
const pgPort = Number(process.env.VERIFY_PG_PORT || 5432);
const isTempCluster = pgPort !== 5432;
const dataDir = path.resolve(backendDir, isTempCluster ? `.pgdata-verify-${pgPort}` : '.pgdata');
const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));
const databaseUrl = `postgresql://caretrack:caretrack_local_dev@127.0.0.1:${pgPort}/caretrack?schema=public`;

function runStep(label, commandLine) {
  console.log(`\n=== ${label} ===`);
  const res = spawnSync(commandLine, {
    cwd: backendDir,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      JWT_SECRET: 'caretrack-test-jwt-secret-key-9876543210-abcdef',
      DEMO_SEED_PASSWORD: process.env.DEMO_SEED_PASSWORD || ['CareTrack', 'Demo', '2026!'].join(''),
      REMINDER_JOB_ENABLED: 'false',
      EMAIL_MODE: 'demo',
      NODE_ENV: 'test',
    },
  });
  if (res.status !== 0) {
    throw new Error(`${label} failed with exit code ${res.status}`);
  }
}

async function ensureUtf8Database(pg) {
  const client = pg.getPgClient('postgres', '127.0.0.1');
  await client.connect();
  try {
    const res = await client.query(
      "SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = 'caretrack'"
    );
    if (res.rowCount === 0) {
      await client.query(
        "CREATE DATABASE caretrack WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0"
      );
      console.log('Created UTF-8 database "caretrack".');
    } else if (res.rows[0].enc !== 'UTF8') {
      console.log(`Existing "caretrack" database uses ${res.rows[0].enc}; recreating as UTF8 for Telugu Unicode support...`);
      await client.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'caretrack' AND pid <> pg_backend_pid()"
      );
      await client.query('DROP DATABASE caretrack');
      await client.query(
        "CREATE DATABASE caretrack WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0"
      );
      console.log('Recreated database "caretrack" with UTF-8 encoding.');
    } else {
      console.log('Database "caretrack" is UTF-8.');
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'caretrack',
    password: 'caretrack_local_dev',
    port: pgPort,
    persistent: !isTempCluster,
    autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (msg) => console.error('[local-pg]', msg),
  });

  if (!isInitialized) {
    console.log('Initialising local PostgreSQL cluster (UTF-8)...');
    await pg.initialise();
  }

  console.log(`Starting local PostgreSQL on 127.0.0.1:${pgPort}...`);
  await pg.start();

  try {
    await ensureUtf8Database(pg);

    runStep('Prisma DB Push (Schema Sync)', 'npx prisma db push --schema=../prisma/schema.prisma --skip-generate --accept-data-loss');
    runStep('Seed Synthetic Demo Data', 'npx tsx src/db/seed.ts');
    runStep('Backend Automated Test Suite (Vitest)', 'npx vitest run');
    runStep('Re-seed Clean Demo State', 'npx tsx src/db/seed.ts');

    console.log('\nALL DATABASE & BACKEND INTEGRATION CHECKS PASSED!');
  } finally {
    console.log('Stopping local PostgreSQL...');
    try {
      await Promise.race([
        pg.stop(),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {
      // Ignore shutdown timeout
    }
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('\nVerification failed:', err?.message || err || 'Unknown error');
  process.exit(1);
});
