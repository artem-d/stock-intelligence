import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';
import { buildApp } from '../apps/api/app';
import { webRoot } from '../apps/api/config';
import { WATCHLIST } from '../apps/api/providers';
import { Store, type Listing } from '../apps/api/store';
import type { Bar } from '../apps/api/providers';

const port = 3100;
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;

function config(database: string) {
  return {
    port,
    database,
    credits: 8,
    twelveDataKey: undefined,
    python: path.resolve('.venv/bin/python'),
  };
}

function fixture(symbol: string, kind: Listing['kind'] = 'stock'): Listing {
  return { symbol, name: symbol, kind, yahoo: symbol.replace('.', '-'), twelve: symbol, mic: 'XNGS' };
}

const bar: Bar = { date: '2026-06-15', open: 10, high: 13, low: 9, close: 11, volume: 200 };

async function withApp(database: string, run: (app: Awaited<ReturnType<typeof buildApp>>) => Promise<void>) {
  const app = await buildApp(config(database));
  try {
    await run(app);
  } finally {
    await app.close();
  }
}

test('workspace injection accepts a valid local action and restores the saved selection', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-fastify-'));
  const database = path.join(directory, 'workspace.sqlite');
  try {
    await withApp(database, async app => {
      const created = await app.inject({
        method: 'POST', url: '/api/v1/workspace?mode=sample',
        headers: { host, origin, 'content-type': 'application/json' },
        payload: { action: 'create', name: 'Funds' },
      });
      assert.equal(created.statusCode, 200);
      const workspace = created.json();
      assert.equal(workspace.lists.at(-1).name, 'Funds');

      const opened = await app.inject({
        method: 'GET', url: '/api/v1/workspace', headers: { host },
      });
      assert.equal(opened.statusCode, 200);
      assert.equal(opened.json().activeId, workspace.activeId);
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('workspace injection rejects invalid, oversized, and cross-origin writes', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-fastify-'));
  const database = path.join(directory, 'workspace.sqlite');
  try {
    await withApp(database, async app => {
      const invalid = await app.inject({
        method: 'POST', url: '/api/v1/workspace',
        headers: { host, origin, 'content-type': 'application/json' },
        payload: { action: 'create' },
      });
      assert.equal(invalid.statusCode, 400);
      assert.deepEqual(invalid.json(), { error: 'Invalid workspace action.' });

      const malformed = await app.inject({
        method: 'POST', url: '/api/v1/workspace',
        headers: { host, origin, 'content-type': 'application/json' },
        payload: '{',
      });
      assert.equal(malformed.statusCode, 400);
      assert.deepEqual(malformed.json(), { error: 'Invalid JSON request.' });

      const oversized = await app.inject({
        method: 'POST', url: '/api/v1/workspace',
        headers: { host, origin, 'content-type': 'application/json' },
        payload: JSON.stringify({ action: 'create', name: 'x'.repeat(9000) }),
      });
      assert.equal(oversized.statusCode, 413);
      assert.deepEqual(oversized.json(), { error: 'Invalid JSON request.' });

      const crossOrigin = await app.inject({
        method: 'POST', url: '/api/v1/workspace',
        headers: {
          host, origin: 'http://evil.example', 'content-type': 'application/json',
          'sec-fetch-site': 'cross-site',
        },
        payload: { action: 'create', name: 'Remote' },
      });
      assert.equal(crossOrigin.statusCode, 403);
      assert.deepEqual(crossOrigin.json(), { error: 'Use the local app to change watchlists.' });

      const foreignHost = await app.inject({
        method: 'GET', url: '/api/v1/workspace', headers: { host: 'example.com' },
      });
      assert.equal(foreignHost.statusCode, 403);
      assert.deepEqual(foreignHost.json(), { error: 'Use the app on localhost.' });
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('unknown API routes return JSON 404 and sample prices keep their labels', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-fastify-'));
  const database = path.join(directory, 'workspace.sqlite');
  try {
    await withApp(database, async app => {
      const missing = await app.inject({
        method: 'GET', url: '/api/v1/does-not-exist', headers: { host },
      });
      assert.equal(missing.statusCode, 404);
      assert.deepEqual(missing.json(), { error: 'Unknown endpoint.' });
      assert.match(String(missing.headers['content-type']), /application\/json/);

      const prices = await app.inject({
        method: 'GET', url: '/api/v1/stocks/AAPL?mode=sample', headers: { host },
      });
      assert.equal(prices.statusCode, 200);
      assert.equal(prices.json().source, 'Sample data');
      assert.equal(prices.json().instrument.symbol, 'AAPL');
      assert.ok(prices.json().bars.length > 0);

      const vix = await app.inject({
        method: 'GET', url: '/api/v1/vix?mode=sample', headers: { host },
      });
      assert.equal(vix.statusCode, 200);
      assert.equal(vix.json().source, 'Sample data');
      assert.equal(vix.json().session, 'end of day');
      assert.ok(vix.json().asOf);
      assert.ok(vix.json().history.length > 1);
      assert.equal(vix.json().interval, '1day');
      assert.ok(vix.json().historyStart);
      assert.equal(vix.json().history.length, 90);

      const ranged = await app.inject({
        method: 'GET', url: '/api/v1/vix?mode=sample&range=1M&interval=1d', headers: { host },
      });
      assert.equal(ranged.statusCode, 200);
      assert.equal(ranged.json().range, '1M');
      assert.ok(ranged.json().history.length > 1);
      assert.ok(ranged.json().history[0].date > ranged.json().historyStart);
      assert.equal(ranged.json().history.at(-1).date, ranged.json().asOf);

      const full = await app.inject({
        method: 'GET', url: '/api/v1/vix?mode=sample&range=MAX', headers: { host },
      });
      assert.equal(full.statusCode, 200);
      assert.ok(full.json().history.length > ranged.json().history.length);
      assert.equal(full.json().history[0].date, full.json().historyStart);

      const invalidInterval = await app.inject({
        method: 'GET', url: '/api/v1/vix?mode=sample&interval=1min', headers: { host },
      });
      assert.equal(invalidInterval.statusCode, 400);

      const invalidVix = await app.inject({
        method: 'GET', url: '/api/v1/vix?mode=invalid', headers: { host },
      });
      assert.equal(invalidVix.statusCode, 400);
      assert.deepEqual(invalidVix.json(), { error: 'Invalid data source.' });
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an existing SQLite workspace keeps watchlists, selections, and price history across restart', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-fastify-'));
  const original = path.join(directory, 'workspace.sqlite');
  const copy = path.join(directory, 'workspace-copy.sqlite');
  const store = new Store(original, WATCHLIST);
  try {
    store.apply({ action: 'create', name: 'Funds' });
    const id = store.workspace().activeId!;
    const etf = fixture('SPY', 'etf');
    store.apply({ action: 'add', id, symbol: etf.symbol }, etf);
    store.apply({ action: 'open', symbol: etf.symbol }, etf);
    store.saveBars(etf, 'Yahoo Finance', [bar]);
    store.close();
    copyFileSync(original, copy);

    await withApp(copy, async app => {
      const first = await app.inject({ method: 'GET', url: '/api/v1/workspace', headers: { host } });
      assert.equal(first.statusCode, 200);
      assert.equal(first.json().selected?.symbol, 'SPY');
      assert.deepEqual(first.json().lists[1].instruments.map((item: { symbol: string }) => item.symbol), ['SPY']);
    });

    const restored = new Store(copy, WATCHLIST);
    try {
      assert.equal(restored.workspace().selected?.symbol, 'SPY');
      assert.deepEqual(restored.cachedBars('SPY', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    } finally {
      restored.close();
    }

    await withApp(copy, async app => {
      const second = await app.inject({ method: 'GET', url: '/api/v1/workspace', headers: { host } });
      assert.equal(second.json().selected?.symbol, 'SPY');
      assert.equal(second.json().lists[1].name, 'Funds');
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the development proxy keeps local Host and Origin checks', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-proxy-'));
  const database = path.join(directory, 'workspace.sqlite');
  const browserPort = 34567;
  const app = await buildApp({ ...config(database), port: browserPort });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  if (!address || typeof address === 'string') throw new Error('API did not bind.');
  process.env.PORT = String(browserPort);
  process.env.API_PORT = String(address.port);
  const vite = await createServer({
    configFile: path.join(webRoot, 'vite.config.ts'),
    root: webRoot,
    server: { port: browserPort, strictPort: true },
  });
  try {
    await vite.listen();
    const local = await fetch(`http://127.0.0.1:${browserPort}/api/v1/workspace`);
    assert.equal(local.status, 200);
    assert.equal((await local.json() as { selected?: { symbol: string } }).selected?.symbol, 'AAPL');

    const cross = await fetch(`http://127.0.0.1:${browserPort}/api/v1/workspace`, {
      method: 'POST',
      headers: {
        Origin: 'http://evil.example',
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ action: 'create', name: 'Remote' }),
    });
    assert.equal(cross.status, 403);
    assert.deepEqual(await cross.json(), { error: 'Use the local app to change watchlists.' });
  } finally {
    await vite.close();
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
