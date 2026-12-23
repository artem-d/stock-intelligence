import YahooFinance from 'yahoo-finance2';
import type { LiveProvider, MarketMode, PriceSource } from '../../contracts/market-mode';

export type Interval = '15min' | '1hour' | '1day' | '1week' | '1month';

export function intervalFromQuery(value: unknown): Interval {
  if (value === '15m' || value === '15min') return '15min';
  if (value === '1h' || value === '1hour' || value === '60m') return '1hour';
  return value === '1w' || value === '1week' ? '1week' : value === '1m' || value === '1month' ? '1month' : '1day';
}

export function historyLimit(interval: Interval) {
  return interval === '15min' ? fifteenMinuteHistoryLimit : stockHistoryLimit;
}

function isIntraday(interval: Interval) {
  return interval === '15min' || interval === '1hour';
}

function historyCount(interval: Interval, extended: boolean) {
  if (interval === '15min') return extended ? fifteenMinuteHistoryLimit : 260;
  if (interval === '1hour') return extended ? stockHistoryLimit : 252;
  if (interval === '1day') return extended ? stockHistoryLimit : 252;
  if (interval === '1week') return extended ? 260 : 104;
  return extended ? 120 : 60;
}

const hourlyStamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const sessionDate = /^\d{4}-\d{2}-\d{2}$/;

function validBarTime(date: string, interval: Interval) {
  return isIntraday(interval) ? hourlyStamp.test(date) && Number.isFinite(Date.parse(date)) : sessionDate.test(date);
}

function isoUtc(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

function twelveDataTime(datetime: string, interval: Interval) {
  return isIntraday(interval) ? isoUtc(datetime) : datetime.slice(0, 10);
}
export type Bar = { date: string; open: number; high: number; low: number; close: number; volume: number | null };

export const stockHistoryLimit = 500;
export const fifteenMinuteHistoryLimit = 572;
export const stockPriceFreshness = 60_000;

export const WATCHLIST = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'JPM', 'V', 'LLY', 'XOM', 'COST',
];

// Keep existing symbol URLs working after changing the displayed watchlist.
export const STOCK_SYMBOLS = new Set([
  ...WATCHLIST,
  'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'COALINDIA.NS', 'INDHOTEL.NS',
  'ADANIENT.NS', 'UNITDSPR.NS', 'ITC.NS', 'IOC.NS', 'SOLARINDS.NS', 'TITAN.NS',
]);

export const ROTATION_TICKERS = [
  'SPY', 'XLF', 'XLE', 'XLK', 'XLV', 'XLI', 'XLB', 'XLY', 'XLP', 'XLU', 'XLRE', 'XLC',
  'URTH', 'EFA', 'EWJ', 'EWG', 'EWU', 'EWZ', 'EWT', 'INDA', 'FXI', 'EWC', 'EWA',
];

export const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const marketMics = new Map([
  ['NMS', 'XNGS'], ['NGM', 'XNMS'], ['NCM', 'XNCM'], ['NYQ', 'XNYS'],
  ['ASE', 'XASE'], ['PCX', 'ARCX'], ['BTS', 'BATS'], ['BZX', 'BATS'],
]);

export function usMarketMic(exchange: string) {
  return marketMics.get(exchange);
}

const cache = new Map<string, { expires: number; result: Promise<Bar[]> }>();
const minute = 60_000;
const credits: number[] = [];
let marketConfig: { twelveDataKey?: string; credits: number } = { credits: 8 };

export function configureMarket(config: typeof marketConfig) {
  marketConfig = config;
}

export function sourceName(): LiveProvider {
  return marketConfig.twelveDataKey ? 'Twelve Data' : 'Yahoo Finance';
}

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function nyParts(stamp: Date) {
  const parts = Object.fromEntries(nyClock.formatToParts(stamp).map(part => [part.type, part.value]));
  return { weekday: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function previousSampleStamp(stamp: Date, stepMs: number, lastMinutes: number) {
  let previous = new Date(stamp.getTime() - stepMs);
  let clock = nyParts(previous);
  if (!['Sat', 'Sun'].includes(clock.weekday) && clock.minutes >= 9 * 60 + 30 && clock.minutes <= lastMinutes) {
    return previous;
  }
  do {
    previous = new Date(previous.getTime() - stepMs);
    clock = nyParts(previous);
  } while (['Sat', 'Sun'].includes(clock.weekday) || clock.minutes !== lastMinutes);
  return previous;
}

export function sampleBars(symbol: string, interval: Interval, extended = false): Bar[] {
  const seed = [...symbol].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  const date = new Date(Date.UTC(2026, 1, 27));
  let hour = new Date(interval === '15min' ? '2026-02-27T20:45:00.000Z' : '2026-02-27T20:30:00.000Z');
  const result: Bar[] = [];
  const count = historyCount(interval, extended);
  while (result.length < count) {
    const index = count - result.length;
    const base = (symbol.endsWith('.NS') ? 400 : 90) + seed % 140;
    const wave = index / (5 + seed % 10) + seed % 17;
    const close = base * (1.15 - index / (count * 7) + 0.075 * Math.sin(wave) + 0.023 * Math.cos(index * 0.65));
    const open = close * (1 + 0.009 * Math.sin(index * 0.8 + seed));
    result.push({
      date: isIntraday(interval) ? hour.toISOString() : date.toISOString().slice(0, 10), open, close,
      high: Math.max(open, close) * 1.012, low: Math.min(open, close) * 0.989,
      volume: extended ? Math.round(700_000 + (seed % 200) * 10_000 + 950_000 * Math.sin(index * 0.67) ** 2) : null,
    });
    if (interval === '15min') {
      hour = previousSampleStamp(hour, 15 * 60_000, 15 * 60 + 45);
    } else if (interval === '1hour') {
      hour = previousSampleStamp(hour, 3_600_000, 15 * 60 + 30);
    } else if (interval === '1week') {
      date.setUTCDate(date.getUTCDate() - 7);
    } else if (interval === '1month') {
      date.setUTCMonth(date.getUTCMonth() - 1);
    } else {
      do date.setUTCDate(date.getUTCDate() - 1);
      while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
    }
  }
  return result.reverse();
}

async function takeTwelveDataCredit() {
  const limit = marketConfig.credits;
  while (true) {
    const now = Date.now();
    while (credits.length && credits[0] + minute <= now) credits.shift();
    if (credits.length < limit) {
      credits.push(now);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, credits[0] + minute - now));
  }
}

async function twelveDataBars(symbol: string, interval: Interval, key: string, extended: boolean, mic?: string): Promise<Bar[]> {
  const count = historyCount(interval, extended);
  const params = new URLSearchParams({
    symbol, interval: interval === '1hour' ? '1h' : interval, outputsize: String(count),
    ...(isIntraday(interval) ? { timezone: 'UTC' } : {}),
  });
  if (symbol.endsWith('.NS')) {
    params.set('symbol', symbol.slice(0, -3));
    params.set('mic_code', 'XNSE');
  }
  if (mic) params.set('mic_code', mic);
  await takeTwelveDataCredit();
  const response = await fetch('https://api.twelvedata.com/time_series?' + params, {
    headers: { Authorization: 'apikey ' + key },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Twelve Data returned HTTP ' + response.status);
  const payload: {
    meta?: { symbol?: string; currency?: string; mic_code?: string };
    values?: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[];
  } = await response.json();
  if (mic && (payload.meta?.symbol !== symbol || payload.meta.currency !== 'USD' || payload.meta.mic_code !== mic)) {
    throw new Error('Twelve Data did not confirm the requested U.S. listing.');
  }
  return (payload.values ?? []).map(row => ({
    date: twelveDataTime(row.datetime, interval), open: Number(row.open), high: Number(row.high),
    low: Number(row.low), close: Number(row.close), volume: normalizeVolume(row.volume),
  }));
}

function normalizeVolume(value: string | number | null | undefined) {
  const number = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

async function yahooBars(symbol: string, interval: Interval, extended: boolean, mic?: string): Promise<Bar[]> {
  const start = new Date();
  if (interval === '15min') start.setUTCDate(start.getUTCDate() - (extended ? 35 : 20));
  else if (interval === '1hour') start.setUTCDate(start.getUTCDate() - (extended ? 180 : 90));
  else start.setUTCFullYear(start.getUTCFullYear() - (
    interval === '1month' ? (extended ? 10 : 5) : interval === '1week' ? (extended ? 5 : 2) : interval === '1day' && !extended ? 1 : 2
  ));
  const result = await yahoo.chart(symbol, {
    period1: start,
    interval: interval === '15min' ? '15m' : interval === '1hour' ? '1h' : interval === '1day' ? '1d' : interval === '1week' ? '1wk' : '1mo',
  }, { fetchOptions: { signal: AbortSignal.timeout(15_000) } });
  if (mic && (result.meta.symbol !== symbol || result.meta.currency !== 'USD' || usMarketMic(result.meta.exchangeName) !== mic)) {
    throw new Error('Yahoo Finance did not confirm the requested U.S. listing.');
  }
  return result.quotes.flatMap(({ date, open, high, low, close, volume }) => {
    if (open == null || high == null || low == null || close == null) return [];
    const stamp = isIntraday(interval) ? isoUtc(date) : new Intl.DateTimeFormat('en-CA', {
      timeZone: result.meta.exchangeTimezoneName, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
    return stamp ? [{ date: stamp, open, high, low, close, volume: normalizeVolume(volume) }] : [];
  }).slice(extended ? -historyLimit(interval) : 0);
}

export function providerBars(source: LiveProvider, symbol: string, interval: Interval, extended = false, mic?: string): Promise<Bar[]> {
  const key = marketConfig.twelveDataKey;
  const cacheKey = [source, symbol, interval, extended, mic].join(':');
  const found = cache.get(cacheKey);
  if (found && found.expires > Date.now()) return found.result;
  if (source === 'Twelve Data' && !key) return Promise.reject(new Error('Twelve Data requires an API key.'));
  const request = source === 'Twelve Data' && key
    ? twelveDataBars(symbol, interval, key, extended, mic) : yahooBars(symbol, interval, extended, mic);
  const result = request
    .then(rows => {
      const bars = rows.filter(row => validBarTime(row.date, interval) &&
        [row.open, row.high, row.low, row.close].every(value => Number.isFinite(value) && value > 0));
      if (bars.length < (extended ? 1 : isIntraday(interval) || interval === '1day' ? 30 : interval === '1week' ? 19 : 12)) {
        throw new Error('Insufficient valid price bars');
      }
      return bars.sort((a, b) => a.date.localeCompare(b.date));
    })
    .catch(error => {
      cache.delete(cacheKey);
      console.warn(source, symbol, error instanceof Error ? error.name : 'Request failed');
      throw new Error(source + ' could not load ' + symbol + '.', { cause: error });
    });
  cache.set(cacheKey, { expires: Date.now() + (extended ? stockPriceFreshness : 15 * minute), result });
  return result;
}

export async function getBars(symbol: string, interval: Interval, mode: MarketMode): Promise<PriceSource & { bars: Bar[] }> {
  if (mode === 'sample') return { source: 'Sample data', bars: sampleBars(symbol, interval) };
  const key = marketConfig.twelveDataKey;
  const primary = mode === 'yahoo' ? 'Yahoo Finance' : sourceName();
  try {
    return { source: primary, bars: await providerBars(primary, symbol, interval) };
  } catch (error) {
    if (!key) throw error;
    const backup = primary === 'Twelve Data' ? 'Yahoo Finance' : 'Twelve Data';
    try {
      return { source: backup, fallbackFrom: primary, bars: await providerBars(backup, symbol, interval) };
    } catch (backupError) {
      throw new Error(`${primary} and ${backup} could not load ${symbol}.`, { cause: backupError });
    }
  }
}
