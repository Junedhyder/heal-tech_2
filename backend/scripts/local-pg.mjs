import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '../.pgdata');
const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'caretrack',
  password: 'caretrack_local_dev',
  port: 5432,
  persistent: true,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: (msg) => console.error('[local-pg]', msg),
});

async function ensureUtf8Database() {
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
    }
  } finally {
    await client.end();
  }
}

async function main() {
  if (!isInitialized) {
    console.log('Initialising local PostgreSQL data directory (UTF-8)...');
    await pg.initialise();
  }
  console.log('Starting local PostgreSQL on 127.0.0.1:5432...');
  await pg.start();
  await ensureUtf8Database();
  console.log('Local PostgreSQL ready (UTF-8)!');

  const stop = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
