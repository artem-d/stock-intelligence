import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { configureMarket, yahoo, type Bar } from '../server/market';
import { StockDataService } from '../server/stock-data';
import { StockStore, type Listing } from '../server/stock-store';
import { priceStudies, rangeVwap, supportResistance, volumeByPrice } from '../src/stocks/studies';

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

    configureMarket({ credits: 8, twelveDataKey: 'fixture' });
    context.mock.method(globalThis, 'fetch', () => { throw new Error('Provider offline'); });
    const yahooRequest = context.mock.method(yahoo, 'chart', () => { throw new Error('Provider offline'); });
    const yahooSearch = context.mock.method(yahoo, 'search', () => { throw new Error('Provider offline'); });
    const data = new StockDataService(store, true);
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
    configureMarket({ credits: 8 });
    const saved = await new StockDataService(store, false).prices(withoutKey, 'market');
    assert.equal(saved.source, 'Twelve Data');
    assert.equal(saved.stale, true);
  } finally {
    store.close();
    temp.remove();
    configureMarket({ credits: 8 });
  }
});

test('Twelve Data uses the listing MIC and rejects a mismatched response', async context => {
  configureMarket({ credits: 8, twelveDataKey: 'fixture' });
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
    await assert.rejects(new StockDataService(store, true).prices(fixture('VENUE'), 'market'), /could not load VENUE/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(yahooRequest.mock.callCount(), 1);
    assert.equal(store.cachedBars('VENUE', 'Twelve Data'), undefined);
  } finally {
    store.close();
    configureMarket({ credits: 8 });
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
  assert.deepEqual(rangeVwap(bars.slice(1))[0], { time: '2026-06-16', value: 14 });
});

test('support and resistance use confirmed swings surrounding the latest close', () => {
  const lows = [10, 9, 7, 8, 9.3, 10, 9, 9.5, 9.1, 10];
  const highs = [13, 14, 15, 13.5, 13, 14, 13, 13, 12, 11];
  const bars = lows.map((low, i) => ({ ...bar, low, high: highs[i], close: 10.5 }));
  assert.deepEqual(supportResistance(bars), { support: 9, resistance: 14 });
  assert.deepEqual(supportResistance(bars.slice(-4)), { support: undefined, resistance: undefined });
});
