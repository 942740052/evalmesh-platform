import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const monorepoRoot = path.resolve(serverRoot, '../..');

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

// Load .env from monorepo root first, then server package root (never overriding existing env vars)
loadEnvFile(path.join(monorepoRoot, '.env'));
loadEnvFile(path.join(serverRoot, '.env'));

export const env = {
  port: Number(process.env.PORT ?? 4100),
  host: process.env.HOST ?? '0.0.0.0',
  dbPath: process.env.EVALMESH_DB_PATH ?? path.join(serverRoot, 'data', 'evalmesh.db'),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  nodeEnv: process.env.NODE_ENV ?? 'development',
  requireAuth: process.env.EVALMESH_REQUIRE_AUTH === 'true',
  seedDemo: process.env.EVALMESH_SEED_DEMO !== 'false',
  evalConcurrency: Math.min(16, Math.max(1, Number(process.env.EVALMESH_CONCURRENCY ?? 4) || 4)),
  enableScheduler: process.env.EVALMESH_ENABLE_SCHEDULER === 'true',
};
