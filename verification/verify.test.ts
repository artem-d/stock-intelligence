import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createServer } from 'vite';
import { buildApp } from '../apps/api/app';
import { webRoot } from '../apps/api/config';
import { sampleBars, WATCHLIST, yahoo, type Bar } from '../apps/api/market';
import { StockDataService } from '../apps/api/stock-data';
import { StockStore, type Listing } from '../apps/api/stock-store';
import { priceStudies, rangeVwap, supportResistance, volumeByPrice, volumeProfileLevels } from '../apps/web/src/stocks/studies';

function fixture(symbol: string, kind: Listing['kind'] = 'stock'): Listing {
  return { symbol, name: symbol, kind, yahoo: symbol.replace('.', '-'), twelve: symbol, mic: 'XNGS' };
}

function temporaryStore() {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-workspace-'));
  const file = path.join(directory, 'workspace.sqlite');
  return { file, remove: () => rmSync(directory, { recursive: true, force: true }) };
}

const bar: Bar = { date: '2026-06-15', open: 10, high: 13, low: 9, close: 11, volume: 200 };

const port = 3000;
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

async function withApp(database: string, run: (app: Awaited<ReturnType<typeof buildApp>>) => Promise<void>) {
  const app = await buildApp(config(database));
  try {
    await run(app);
  } finally {
    await app.close();
  }
}

test('watchlists and per-list selection survive restart, and the seed is applied only once', () => {
  const temp = temporaryStore();
  let store = new StockStore(temp.file, ['AAPL']);
  try {
    store.apply({ action: 'create', name: 'Funds' });
    const id = store.workspace().activeId!;
    const etf = fixture('SPY', 'etf');
    store.apply({ action: 'add', id, symbol: etf.symbol }, etf);
    store.apply({ action: 'add', id, symbol: etf.symbol }, etf);
    const stock = fixture('BRK.B');
    store.apply({ action: 'add', id, symbol: stock.symbol }, stock);
    store.apply({ action: 'open', symbol: stock.symbol }, stock);
    store.apply({ action: 'switch', id: 1 });
    assert.equal(store.workspace().selected?.symbol, 'AAPL');
    store.apply({ action: 'switch', id });
    store.close();
    store = new StockStore(temp.file, ['AAPL']);
    assert.equal(store.workspace().selected?.symbol, 'BRK.B');
    assert.deepEqual(store.workspace().lists[1].instruments.map(item => item.symbol), ['SPY', 'BRK.B']);
    assert.equal(store.listing('BRK.B')?.yahoo, 'BRK-B');
    store.apply({ action: 'remove', id, symbol: stock.symbol });
    assert.equal(store.workspace().selected?.symbol, 'SPY');
    store.apply({ action: 'delete', id });
    assert.equal(store.workspace().selected?.symbol, 'AAPL');
    store.apply({ action: 'delete', id: 1 });
    store.close();
    store = new StockStore(temp.file, ['AAPL']);
    assert.deepEqual(store.workspace(), { activeId: null, selected: null, lists: [] });
    assert.equal(store.listing('SPY')?.symbol, 'SPY');
  } finally {
    store.close();
    temp.remove();
  }
});

test('daily prices upsert, survive restart, and remain separate by provider and sample mode', async context => {
  const temp = temporaryStore();
  const instrument = fixture('UNIT');
  let store = new StockStore(temp.file, []);
  try {
    store.saveBars(instrument, 'Twelve Data', [bar]);
    store.saveBars(instrument, 'Twelve Data', [{ ...bar, close: 12 }]);
    store.saveBars(instrument, 'Yahoo Finance', [{ ...bar, close: 10.5 }]);
    store.close();
    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec('UPDATE price_refreshes SET fetched_at = 0');
    sqlite.close();
    store = new StockStore(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Twelve Data')?.bars.map(item => item.close), [12]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [10.5]);

    context.mock.method(globalThis, 'fetch', () => { throw new Error('Provider offline'); });
    const yahooRequest = context.mock.method(yahoo, 'chart', () => { throw new Error('Provider offline'); });
    const yahooSearch = context.mock.method(yahoo, 'search', () => { throw new Error('Provider offline'); });
    const data = new StockDataService(store, { credits: 8, twelveDataKey: 'fixture' });
    assert.equal((await data.prices(instrument, 'sample')).source, 'Sample data');
    assert.deepEqual((await data.search('UNIT', 'sample')).instruments.map(item => item.symbol), ['UNIT']);
    assert.equal(yahooRequest.mock.callCount(), 0);
    assert.equal(yahooSearch.mock.callCount(), 0);
    assert.equal(store.cachedBars('UNIT', 'Yahoo Finance')?.fetchedAt, 0);

    // The more recent saved session wins when neither provider can refresh.
    store.saveBars(instrument, 'Yahoo Finance', [{ ...bar, date: '2026-06-16' }]);
    const fresh = await data.prices(instrument, 'market');
    assert.equal(fresh.source, 'Yahoo Finance');
    assert.equal(fresh.fallbackFrom, 'Twelve Data');
    assert.equal(fresh.stale, undefined);
    const reset = new DatabaseSync(temp.file);
    reset.exec('UPDATE price_refreshes SET fetched_at = 0');
    reset.close();
    assert.equal(store.saveBars(instrument, 'Yahoo Finance', [bar]), undefined);
    assert.equal(store.cachedBars('UNIT', 'Yahoo Finance')?.fetchedAt, 0);
    const stale = await data.prices(instrument, 'market');
    assert.equal(stale.source, 'Yahoo Finance');
    assert.equal(stale.fallbackFrom, 'Twelve Data');
    assert.equal(stale.stale, true);
    assert.deepEqual(stale.bars.map(item => item.date), ['2026-06-15', '2026-06-16']);

    const withoutKey = fixture('FORMER');
    store.saveBars(withoutKey, 'Twelve Data', [bar]);
    const saved = await new StockDataService(store, { credits: 8 }).prices(withoutKey, 'market');
    assert.equal(saved.source, 'Twelve Data');
    assert.equal(saved.stale, true);
  } finally {
    store.close();
    temp.remove();
  }
});

test('Twelve Data uses the listing MIC and rejects a mismatched response', async context => {
  const fetch = context.mock.method(globalThis, 'fetch', (url: string) => {
    assert.equal(new URL(url).searchParams.get('mic_code'), 'XNGS');
    return Promise.resolve(new Response(JSON.stringify({
      meta: { symbol: 'VENUE', currency: 'USD', mic_code: 'XTSE' },
      values: [{ ...bar, datetime: bar.date }],
    })));
  });
  const store = new StockStore(':memory:', []);
  try {
    const yahooRequest = context.mock.method(yahoo, 'chart', () => { throw new Error('Provider offline'); });
    await assert.rejects(new StockDataService(store, { credits: 8, twelveDataKey: 'fixture' }).prices(fixture('VENUE'), 'market'), /could not load VENUE/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(yahooRequest.mock.callCount(), 1);
    assert.equal(store.cachedBars('VENUE', 'Twelve Data'), undefined);
  } finally {
    store.close();
  }
});

test('weekly and monthly bars stay separate from daily bars and survive an earlier database schema', () => {
  const temp = temporaryStore();
  const instrument = fixture('UNIT');
  const weekly: Bar = { ...bar, date: '2026-06-12', close: 20 };
  const monthly: Bar = { ...bar, date: '2026-06-01', close: 30 };
  let store = new StockStore(temp.file, []);
  try {
    store.saveBars(instrument, 'Yahoo Finance', [bar]);
    store.saveBars(instrument, 'Yahoo Finance', [weekly], '1week');
    store.saveBars(instrument, 'Yahoo Finance', [monthly], '1month');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1week')?.bars.map(item => item.close), [20]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1month')?.bars.map(item => item.close), [30]);
    store.close();

    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec(`
      CREATE TABLE price_bars_v1 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL, date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, date)
      ) STRICT;
      INSERT INTO price_bars_v1 (symbol, provider, date, open, high, low, close, volume)
        SELECT symbol, provider, date, open, high, low, close, volume FROM price_bars WHERE interval = '1day';
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v1 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v1 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL, fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider)
      ) STRICT;
      INSERT INTO price_refreshes_v1 (symbol, provider, fetched_at)
        SELECT symbol, provider, fetched_at FROM price_refreshes WHERE interval = '1day';
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v1 RENAME TO price_refreshes;
      PRAGMA user_version = 1;
    `);
    sqlite.close();

    store = new StockStore(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    assert.equal(store.cachedBars('UNIT', 'Yahoo Finance', '1week'), undefined);
    store.saveBars(instrument, 'Yahoo Finance', [weekly], '1week');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1week')?.bars.map(item => item.close), [20]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
  } finally {
    store.close();
    temp.remove();
  }
});

test('sample history uses the requested bar interval', () => {
  const fifteen = sampleBars('AAPL', '15min', true);
  const hourly = sampleBars('AAPL', '1hour', true);
  const daily = sampleBars('AAPL', '1day', true);
  const weekly = sampleBars('AAPL', '1week', true);
  const monthly = sampleBars('AAPL', '1month', true);
  assert.equal(fifteen.length, 572);
  assert.equal(hourly.length, 500);
  assert.equal(daily.length, 500);
  assert.equal(weekly.length, 260);
  assert.equal(monthly.length, 120);
  assert.match(fifteen[0].date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(fifteen[1].date > fifteen[0].date);
  assert.equal(fifteen.at(-1)?.date, '2026-02-27T20:45:00.000Z');
  assert.ok(Date.parse(fifteen.at(-1)!.date) - Date.parse(fifteen[0].date) < 35 * 24 * 60 * 60_000);
  assert.match(hourly[0].date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(hourly[1].date > hourly[0].date);
  assert.equal(hourly.at(-1)?.date, '2026-02-27T20:30:00.000Z');
  assert.ok(weekly[1].date > weekly[0].date);
  assert.ok(monthly[1].date > monthly[0].date);
  assert.ok(weekly[0].date < daily[0].date);
  assert.ok(monthly[0].date < weekly[0].date);
});

test('hourly timestamps stay separate and a v2 database keeps daily history', () => {
  const temp = temporaryStore();
  const instrument = fixture('UNIT');
  const hourly: Bar = { ...bar, date: '2026-06-15T14:30:00.000Z', close: 15 };
  let store = new StockStore(temp.file, []);
  try {
    store.saveBars(instrument, 'Yahoo Finance', [bar]);
    store.saveBars(instrument, 'Yahoo Finance', [hourly], '1hour');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.date), ['2026-06-15']);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1hour')?.bars.map(item => item.date), [hourly.date]);
    store.close();

    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec(`
      CREATE TABLE price_bars_v2 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v2 SELECT * FROM price_bars WHERE interval != '1hour';
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v2 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v2 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v2 SELECT * FROM price_refreshes WHERE interval != '1hour';
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v2 RENAME TO price_refreshes;
      PRAGMA user_version = 2;
    `);
    sqlite.close();

    store = new StockStore(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    assert.equal(store.cachedBars('UNIT', 'Yahoo Finance', '1hour'), undefined);
    store.saveBars(instrument, 'Yahoo Finance', [hourly], '1hour');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1hour')?.bars.map(item => item.close), [15]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
  } finally {
    store.close();
    temp.remove();
  }
});

test('15-minute timestamps stay separate and a v3 database keeps hourly history', () => {
  const temp = temporaryStore();
  const instrument = fixture('UNIT');
  const hourly: Bar = { ...bar, date: '2026-06-15T14:30:00.000Z', close: 15 };
  const fifteen: Bar = { ...bar, date: '2026-06-15T14:45:00.000Z', close: 16 };
  let store = new StockStore(temp.file, []);
  try {
    store.saveBars(instrument, 'Yahoo Finance', [bar]);
    store.saveBars(instrument, 'Yahoo Finance', [hourly], '1hour');
    store.saveBars(instrument, 'Yahoo Finance', [fifteen], '15min');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '15min')?.bars.map(item => item.date), [fifteen.date]);
    store.close();

    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec(`
      CREATE TABLE price_bars_v3 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1hour', '1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v3 SELECT * FROM price_bars WHERE interval != '15min';
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v3 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v3 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1hour', '1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v3 SELECT * FROM price_refreshes WHERE interval != '15min';
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v3 RENAME TO price_refreshes;
      PRAGMA user_version = 3;
    `);
    sqlite.close();

    store = new StockStore(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1hour')?.bars.map(item => item.close), [15]);
    assert.equal(store.cachedBars('UNIT', 'Yahoo Finance', '15min'), undefined);
    store.saveBars(instrument, 'Yahoo Finance', [fifteen], '15min');
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '15min')?.bars.map(item => item.close), [16]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance', '1hour')?.bars.map(item => item.close), [15]);
  } finally {
    store.close();
    temp.remove();
  }
});

test('indicators emit real warmup gaps and stable values for a flat price series', () => {
  const bars = Array.from({ length: 210 }, (_, i) => ({ ...bar, date: String(i), close: 10 }));
  const study = priceStudies(bars);
  assert.deepEqual(study.sma[0], { time: '49', value: 10 });
  assert.deepEqual(study.ema[0], { time: '199', value: 10 });
  assert.deepEqual(study.upper[0], { time: '19', value: 10 });
  assert.deepEqual(study.lower[0], { time: '19', value: 10 });
  assert.deepEqual(study.rsi[0], { time: '14', value: 50 });
  assert.deepEqual(study.histogram[0], { time: '33', value: 0 });
  assert.deepEqual(priceStudies(bars.slice(0, 5)).ema, []);
});

test('volume studies use the supplied daily window and skip missing volume', () => {
  const bars = [
    { ...bar, date: '2026-06-15', high: 14, low: 8, close: 11, volume: 200 },
    { ...bar, date: '2026-06-16', high: 14, low: 14, close: 14, volume: 100 },
    { ...bar, date: '2026-06-17', high: 25, volume: null },
  ];
  assert.deepEqual(rangeVwap(bars), [
    { time: '2026-06-15', value: 11 }, { time: '2026-06-16', value: 12 }, { time: '2026-06-17' },
  ]);
  assert.deepEqual(volumeByPrice(bars, 2), [
    { low: 8, high: 11, volume: 100 }, { low: 11, high: 14, volume: 200 },
  ]);
  assert.deepEqual(volumeProfileLevels(volumeByPrice(bars, 2)).map(level => level.title), ['VAH', 'POC', 'VAL']);
  assert.deepEqual(rangeVwap(bars.slice(1))[0], { time: '2026-06-16', value: 14 });
});

test('support and resistance use confirmed swings surrounding the latest close', () => {
  const lows = [10, 9, 7, 8, 9.3, 10, 9, 9.5, 9.1, 10];
  const highs = [13, 14, 15, 13.5, 13, 14, 13, 13, 12, 11];
  const bars = lows.map((low, i) => ({ ...bar, low, high: highs[i], close: 10.5 }));
  assert.deepEqual(supportResistance(bars), { support: 9, resistance: 14 });
  assert.deepEqual(supportResistance(bars.slice(-4)), { support: undefined, resistance: undefined });
});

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
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an existing SQLite workspace keeps watchlists, selections, and price history across restart', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'stock-fastify-'));
  const original = path.join(directory, 'workspace.sqlite');
  const copy = path.join(directory, 'workspace-copy.sqlite');
  const store = new StockStore(original, WATCHLIST);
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

    const restored = new StockStore(copy, WATCHLIST);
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
