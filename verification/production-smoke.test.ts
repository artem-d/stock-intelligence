import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { repoRoot } from '../apps/api/config';

const port = 34568;
const origin = `http://127.0.0.1:${port}`;

async function waitFor(url: string) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  }
  throw new Error('Production server did not start.');
}

test('production serves the UI, OpenAPI, sample chart, and JSON 404', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-prod-'));
  const child = spawn(process.execPath, ['apps/api/dist/index.js', '--production'], {
    cwd: repoRoot,
    env: { ...process.env, PORT: String(port), STOCK_DATABASE_PATH: path.join(directory, 'workspace.sqlite') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await waitFor(origin + '/');
    const ui = await fetch(origin + '/');
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /Stock Analyzer/);

    const spa = await fetch(origin + '/stocks');
    assert.equal(spa.status, 200);
    assert.match(spa.headers.get('content-type') ?? '', /text\/html/);

    const openapi = await fetch(origin + '/api/v1/openapi.json');
    assert.equal(openapi.status, 200);
    const document = await openapi.json() as { paths: Record<string, unknown> };
    assert.ok(document.paths['/api/v1/workspace'] || document.paths['/workspace']);

    const chart = await fetch(origin + '/api/v1/stocks/AAPL?mode=sample');
    assert.equal(chart.status, 200);
    const prices = await chart.json() as { source: string; bars: unknown[] };
    assert.equal(prices.source, 'Sample data');
    assert.ok(prices.bars.length > 0);

    const vix = await fetch(origin + '/api/v1/vix?mode=sample');
    assert.equal(vix.status, 200);
    const payload = await vix.json() as { source: string; session: string; asOf: string; history: unknown[]; interval: string };
    assert.equal(payload.source, 'Sample data');
    assert.equal(payload.session, 'end of day');
    assert.equal(payload.interval, '1day');
    assert.ok(payload.asOf);
    assert.ok(payload.history.length > 1);

    const missing = await fetch(origin + '/api/v1/does-not-exist');
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'Unknown endpoint.' });
    assert.match(missing.headers.get('content-type') ?? '', /application\/json/);
  } finally {
    child.kill('SIGTERM');
    rmSync(directory, { recursive: true, force: true });
  }
});
