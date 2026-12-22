import dotenv from 'dotenv';
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');

// Load backend/.env first if present, then root .env as fallback
dotenv.config({ path: path.resolve(backendDir, '.env') });
dotenv.config({ path: path.resolve(backendDir, '../.env') });

const prismaArgs = process.argv.slice(2);
const prismaBin = path.resolve(backendDir, 'node_modules/prisma/build/index.js');

const result = spawnSync(process.execPath, [prismaBin, ...prismaArgs], {
  cwd: backendDir,
  stdio: 'inherit',
  env: process.env,
});

process.exit(result.status ?? 1);
