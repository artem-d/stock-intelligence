import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';

function findRepoRoot(start: string) {
  let dir = start;
  while (true) {
    if (existsSync(path.join(dir, 'package.json')) && existsSync(path.join(dir, 'apps'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Could not find the Stock Analyzer root.');
    dir = parent;
  }
}

export const repoRoot = findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
export const webRoot = path.join(repoRoot, 'apps/web');
export const webDist = path.join(webRoot, 'dist');
export const apiDist = path.join(repoRoot, 'apps/api/dist');
export const forecastScript = path.join(repoRoot, 'apps/api/forecast.py');

function integer(value: string | undefined, name: string, fallback: number, max: number) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}.`);
  }
  return number;
}

export function readConfig() {
  const envFile = path.join(repoRoot, '.env');
  if (existsSync(envFile)) loadEnvFile(envFile);
  const env = process.env;
  if (env.STOCK_DATABASE_PATH !== undefined && !env.STOCK_DATABASE_PATH.trim()) {
    throw new Error('STOCK_DATABASE_PATH must be a nonempty file path.');
  }
  if (env.FORECAST_PYTHON !== undefined && !env.FORECAST_PYTHON.trim()) {
    throw new Error('FORECAST_PYTHON must be a nonempty executable name or path.');
  }
  return {
    port: integer(env.PORT, 'PORT', 3000, 65535),
    database: path.resolve(repoRoot, env.STOCK_DATABASE_PATH ?? '.stock-analyzer/workspace.sqlite'),
    credits: integer(env.TWELVE_DATA_CREDITS_PER_MINUTE, 'TWELVE_DATA_CREDITS_PER_MINUTE', 8, Number.MAX_SAFE_INTEGER),
    twelveDataKey: env.TWELVE_DATA_API_KEY?.trim(),
    python: env.FORECAST_PYTHON ?? path.resolve(repoRoot, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'),
  };
}

export type AppConfig = ReturnType<typeof readConfig>;
