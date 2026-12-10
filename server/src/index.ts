import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { openDb } from './db/db.ts';

// Alle Pfade relativ zum Repo-Wurzelordner, egal von wo gestartet wird.
const root = resolve(fileURLToPath(import.meta.url), '../../..');
const envFile = resolve(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const dataDir = env.DATA_DIR ? (isAbsolute(env.DATA_DIR) ? env.DATA_DIR : resolve(root, env.DATA_DIR)) : resolve(root, 'data');
const port = Number(env.PORT ?? 3210);

if (!env.ADMIN_USER || !env.ADMIN_PASSWORD) {
  console.error('ADMIN_USER und ADMIN_PASSWORD fehlen (siehe .env.example).');
  process.exit(1);
}

const db = openDb(resolve(dataDir, 'salesreporting.db'));
const app = await buildApp({
  db,
  adminUser: env.ADMIN_USER,
  adminPassword: env.ADMIN_PASSWORD,
  webDist: resolve(root, 'web/dist'),
  logger: true,
});

await app.listen({ port, host: env.HOST ?? '127.0.0.1' });
console.log(`Sales Reporting läuft auf http://localhost:${port}`);
