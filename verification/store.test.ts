import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { sampleBars, yahoo, type Bar } from '../apps/api/providers';
import { MarketDataService } from '../apps/api/market-data';
import { Store, type Listing } from '../apps/api/store';
import type { VixBar } from '../contracts/api-contracts';
import { parseCboeVixCsv, sampleVixBars, VixService } from '../apps/api/vix';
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

test('watchlists and per-list selection survive restart, and the seed is applied only once', () => {
  const temp = temporaryStore();
  let store = new Store(temp.file, ['AAPL']);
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
    store = new Store(temp.file, ['AAPL']);
    assert.equal(store.workspace().selected?.symbol, 'BRK.B');
    assert.deepEqual(store.workspace().lists[1].instruments.map(item => item.symbol), ['SPY', 'BRK.B']);
    assert.equal(store.listing('BRK.B')?.yahoo, 'BRK-B');
    store.apply({ action: 'remove', id, symbol: stock.symbol });
    assert.equal(store.workspace().selected?.symbol, 'SPY');
    store.apply({ action: 'delete', id });
    assert.equal(store.workspace().selected?.symbol, 'AAPL');
    store.apply({ action: 'delete', id: 1 });
    store.close();
    store = new Store(temp.file, ['AAPL']);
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
  let store = new Store(temp.file, []);
  try {
    store.saveBars(instrument, 'Twelve Data', [bar]);
    store.saveBars(instrument, 'Twelve Data', [{ ...bar, close: 12 }]);
    store.saveBars(instrument, 'Yahoo Finance', [{ ...bar, close: 10.5 }]);
    store.close();
    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec('UPDATE price_refreshes SET fetched_at = 0');
    sqlite.close();
    store = new Store(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Twelve Data')?.bars.map(item => item.close), [12]);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [10.5]);

    context.mock.method(globalThis, 'fetch', () => { throw new Error('Provider offline'); });
    const yahooRequest = context.mock.method(yahoo, 'chart', () => { throw new Error('Provider offline'); });
    const yahooSearch = context.mock.method(yahoo, 'search', () => { throw new Error('Provider offline'); });
    const data = new MarketDataService(store, { credits: 8, twelveDataKey: 'fixture' });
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
    const saved = await new MarketDataService(store, { credits: 8 }).prices(withoutKey, 'market');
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
  const store = new Store(':memory:', []);
  try {
    const yahooRequest = context.mock.method(yahoo, 'chart', () => { throw new Error('Provider offline'); });
    await assert.rejects(new MarketDataService(store, { credits: 8, twelveDataKey: 'fixture' }).prices(fixture('VENUE'), 'market'), /could not load VENUE/);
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
  let store = new Store(temp.file, []);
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

    store = new Store(temp.file, []);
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
  const minute = sampleBars('AAPL', '1min', true);
  const five = sampleBars('AAPL', '5min', true);
  const fifteen = sampleBars('AAPL', '15min', true);
  const thirty = sampleBars('AAPL', '30min', true);
  const hourly = sampleBars('AAPL', '1hour', true);
  const fourHour = sampleBars('AAPL', '4hour', true);
  const daily = sampleBars('AAPL', '1day', true);
  const weekly = sampleBars('AAPL', '1week', true);
  const monthly = sampleBars('AAPL', '1month', true);
  const ranged = sampleBars('AAPL', '1day', true, '1M');
  assert.equal(fifteen.length, 572);
  assert.equal(hourly.length, 500);
  assert.equal(daily.length, 500);
  assert.equal(weekly.length, 260);
  assert.equal(monthly.length, 120);
  assert.ok(minute.length > 0 && five.length > 0 && thirty.length > 0 && fourHour.length > 0);
  assert.ok(ranged.length < daily.length);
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
  let store = new Store(temp.file, []);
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

    store = new Store(temp.file, []);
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
  let store = new Store(temp.file, []);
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

    store = new Store(temp.file, []);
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

test('Cboe VIX history parses, persists, and survives restart', async context => {
  const csv = [
    'DATE,OPEN,HIGH,LOW,CLOSE',
    '12/21/2026,17.740000,17.940000,16.850000,17.000000',
    '12/22/2026,17.500000,18.220000,17.080000,17.350000',
    '12/23/2026,17.260000,17.500000,15.680000,15.680000',
  ].join('\n');
  assert.deepEqual(parseCboeVixCsv(csv).map(bar => [bar.date, bar.close]), [
    ['2026-12-21', 17], ['2026-12-22', 17.35], ['2026-12-23', 15.68],
  ]);

  const temp = temporaryStore();
  let store = new Store(temp.file, []);
  try {
    const bars = parseCboeVixCsv(csv);
    store.saveVix(bars);
    store.saveVix(bars.map(bar => bar.date === '2026-12-23' ? { ...bar, close: 15.7 } : bar));
    store.close();
    store = new Store(temp.file, []);
    assert.deepEqual(store.cachedVix()?.bars.map(item => item.close), [17, 17.35, 15.7]);

    const sample = await new VixService(store).daily('sample');
    assert.equal(sample.source, 'Sample data');
    assert.equal(sample.session, 'end of day');
    assert.equal(sample.asOf, sampleVixBars().at(-1)?.date);
    assert.equal(sample.history.length, 90);
    assert.equal(sample.interval, '1day');
    const month = await new VixService(store).daily('sample', { range: '1M' });
    const max = await new VixService(store).daily('sample', { range: 'MAX' });
    assert.equal(month.range, '1M');
    assert.ok(month.history.length < max.history.length);
    assert.equal(max.history[0]?.date, max.historyStart);
    assert.equal(store.cachedVix()?.bars.at(-1)?.close, 15.7);
    assert.ok((store.cachedVix()?.bars.length ?? 0) >= 3);

    const expire = new DatabaseSync(temp.file);
    expire.exec('UPDATE vix_refreshes SET fetched_at = 0');
    expire.close();
    context.mock.method(globalThis, 'fetch', () => Promise.resolve(new Response(csv)));
    const live = await new VixService(store).daily('market');
    assert.equal(live.source, 'Cboe');
    assert.equal(live.asOf, '2026-12-23');
    assert.equal(live.close, 15.68);
    assert.equal(live.previousClose, 17.35);
    assert.ok(Math.abs(live.change - (15.68 - 17.35)) < 1e-9);

    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec('UPDATE vix_refreshes SET fetched_at = 0');
    sqlite.close();
    context.mock.method(globalThis, 'fetch', () => { throw new Error('Cboe offline'); });
    const stale = await new VixService(store).daily('yahoo');
    assert.equal(stale.source, 'Cboe');
    assert.equal(stale.stale, true);
    assert.equal(stale.asOf, '2026-12-23');
  } finally {
    store.close();
    temp.remove();
  }
});

test('chart ranges reuse cached bars and fetch only a missing older span', async context => {
  const store = new Store(':memory:', []);
  const instrument = fixture('UNIT');
  const recent = Array.from({ length: 80 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
    return { ...bar, date, close: 11 + i / 100 };
  }).filter(item => {
    const day = new Date(item.date + 'T00:00:00Z').getUTCDay();
    return day !== 0 && day !== 6;
  });
  try {
    store.saveBars(instrument, 'Yahoo Finance', recent);
    const yahooRequest = context.mock.method(yahoo, 'chart', async (_symbol: string, query: { period1: Date }) => ({
      meta: { symbol: 'UNIT', currency: 'USD', exchangeName: 'NMS', exchangeTimezoneName: 'America/New_York' },
      quotes: [{ date: query.period1, open: 10, high: 12, low: 9, close: 10.5, volume: 100 }],
    }));
    const data = new MarketDataService(store, { credits: 8 });
    const first = await data.prices(instrument, 'yahoo', { interval: '1day', range: '1M', extendedHours: false });
    assert.ok(first.bars.length > 0);
    assert.ok(first.bars.length <= recent.length);
    const cachedCalls = yahooRequest.mock.callCount();
    const second = await data.prices(instrument, 'yahoo', { interval: '1day', range: '1M', extendedHours: false });
    assert.equal(yahooRequest.mock.callCount(), cachedCalls);
    assert.equal(second.bars.length, first.bars.length);

    const expire = store.cachedBars('UNIT', 'Yahoo Finance');
    assert.ok(expire);
    const older = await data.prices(instrument, 'yahoo', { interval: '1day', range: '1Y', extendedHours: false });
    assert.ok(yahooRequest.mock.callCount() > cachedCalls);
    assert.ok(older.bars[0].date <= first.bars[0].date);
  } finally {
    store.close();
  }
});

test('a v4 database keeps price history and gains VIX tables', () => {
  const temp = temporaryStore();
  const instrument = fixture('UNIT');
  const vix: VixBar = { date: '2026-12-23', open: 17.26, high: 17.5, low: 15.68, close: 15.68 };
  let store = new Store(temp.file, []);
  try {
    store.saveBars(instrument, 'Yahoo Finance', [bar]);
    store.saveVix([
      { date: '2026-12-22', open: 17.5, high: 18.22, low: 17.08, close: 17.35 },
      vix,
    ]);
    store.close();

    const sqlite = new DatabaseSync(temp.file);
    sqlite.exec('DROP TABLE vix_bars; DROP TABLE vix_refreshes; PRAGMA user_version = 4;');
    sqlite.close();

    store = new Store(temp.file, []);
    assert.deepEqual(store.cachedBars('UNIT', 'Yahoo Finance')?.bars.map(item => item.close), [11]);
    assert.equal(store.cachedVix(), undefined);
    store.saveVix([vix, { date: '2026-12-22', open: 17.5, high: 18.22, low: 17.08, close: 17.35 }]);
    assert.deepEqual(store.cachedVix()?.bars.map(item => item.close), [17.35, 15.68]);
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
