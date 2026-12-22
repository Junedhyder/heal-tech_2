import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../.pgdata');
const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));

async function startLocalPostgres() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'caretrack',
    password: 'caretrack_local_dev',
    port: 5432,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: (msg) => console.error('[local-pg]', msg),
  });

  if (!isInitialized) {
    console.log('Initialising local PostgreSQL data directory...');
    await pg.initialise();
  }

  console.log('Starting local PostgreSQL server on 127.0.0.1:5432...');
  await pg.start();

  if (!isInitialized) {
    try {
      await pg.createDatabase('caretrack');
      console.log('Created database "caretrack".');
    } catch {
      // Database may already exist
    }
  }

  console.log('Local PostgreSQL is ready: postgresql://caretrack:***@127.0.0.1:5432/caretrack');

  const stop = async () => {
    console.log('Stopping local PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

startLocalPostgres().catch((err) => {
  console.error('Failed to start local PostgreSQL:', err);
  process.exit(1);
});
