import YahooFinance from 'yahoo-finance2';
import type { LiveProvider, MarketMode, PriceSource } from '../market-mode';

export type Interval = '1day' | '1week';
export type Bar = { date: string; open: number; high: number; low: number; close: number };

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

const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const cache = new Map<string, { expires: number; result: Promise<Bar[]> }>();
const minute = 60_000;
const credits: number[] = [];

export function sourceName(): LiveProvider {
  return process.env.TWELVE_DATA_API_KEY ? 'Twelve Data' : 'Yahoo Finance';
}

function sampleBars(symbol: string, interval: Interval): Bar[] {
  const seed = [...symbol].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  const date = new Date(Date.UTC(2026, 1, 27));
  const result: Bar[] = [];
  const count = interval === '1day' ? 252 : 104;
  while (result.length < count) {
    const index = count - result.length;
    const base = (symbol.endsWith('.NS') ? 400 : 90) + seed % 140;
    const wave = index / (5 + seed % 10) + seed % 17;
    const close = base * (1.15 - index / (count * 7) + 0.075 * Math.sin(wave) + 0.023 * Math.cos(index * 0.65));
    const open = close * (1 + 0.009 * Math.sin(index * 0.8 + seed));
    result.push({
      date: date.toISOString().slice(0, 10), open, close,
      high: Math.max(open, close) * 1.012, low: Math.min(open, close) * 0.989,
    });
    if (interval === '1week') {
      date.setUTCDate(date.getUTCDate() - 7);
    } else {
      do date.setUTCDate(date.getUTCDate() - 1);
      while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
    }
  }
  return result.reverse();
}

async function takeTwelveDataCredit() {
  const limit = Number(process.env.TWELVE_DATA_CREDITS_PER_MINUTE ?? '8');
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Set a positive credit limit in .env.');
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

async function twelveDataBars(symbol: string, interval: Interval, key: string): Promise<Bar[]> {
  const params = new URLSearchParams({ symbol, interval, outputsize: interval === '1day' ? '252' : '104' });
  if (symbol.endsWith('.NS')) {
    params.set('symbol', symbol.slice(0, -3));
    params.set('mic_code', 'XNSE');
  }
  await takeTwelveDataCredit();
  const response = await fetch('https://api.twelvedata.com/time_series?' + params, {
    headers: { Authorization: 'apikey ' + key },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Twelve Data returned HTTP ' + response.status);
  const payload: { values?: { datetime: string; open: string; high: string; low: string; close: string }[] } =
    await response.json();
  return (payload.values ?? []).map(row => ({
    date: row.datetime.slice(0, 10), open: Number(row.open), high: Number(row.high),
    low: Number(row.low), close: Number(row.close),
  }));
}

async function yahooBars(symbol: string, interval: Interval): Promise<Bar[]> {
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - (interval === '1day' ? 1 : 2));
  const result = await yahoo.chart(symbol, {
    period1: start, interval: interval === '1day' ? '1d' : '1wk',
  }, { fetchOptions: { signal: AbortSignal.timeout(15_000) } });
  return result.quotes.flatMap(({ date, open, high, low, close }) => {
    if (open == null || high == null || low == null || close == null) return [];
    const exchangeDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: result.meta.exchangeTimezoneName, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
    return [{ date: exchangeDate, open, high, low, close }];
  });
}

function providerBars(source: LiveProvider, symbol: string, interval: Interval, key?: string): Promise<Bar[]> {
  const cacheKey = [source, symbol, interval].join(':');
  const found = cache.get(cacheKey);
  if (found && found.expires > Date.now()) return found.result;
  if (source === 'Twelve Data' && !key) return Promise.reject(new Error('Twelve Data requires an API key.'));
  const request = source === 'Twelve Data' && key ? twelveDataBars(symbol, interval, key) : yahooBars(symbol, interval);
  const result = request
    .then(rows => {
      const bars = rows.filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        [row.open, row.high, row.low, row.close].every(value => Number.isFinite(value) && value > 0));
      if (bars.length < (interval === '1day' ? 30 : 19)) throw new Error('Insufficient valid price bars');
      return bars.sort((a, b) => a.date.localeCompare(b.date));
    })
    .catch(error => {
      cache.delete(cacheKey);
      console.warn(source, symbol, error instanceof Error ? error.name : 'Request failed');
      throw new Error(source + ' could not load ' + symbol + '.', { cause: error });
    });
  cache.set(cacheKey, { expires: Date.now() + 15 * minute, result });
  return result;
}

export async function getBars(symbol: string, interval: Interval, mode: MarketMode): Promise<PriceSource & { bars: Bar[] }> {
  if (mode === 'sample') return { source: 'Sample data', bars: sampleBars(symbol, interval) };
  const key = process.env.TWELVE_DATA_API_KEY;
  const primary = mode === 'yahoo' ? 'Yahoo Finance' : sourceName();
  try {
    return { source: primary, bars: await providerBars(primary, symbol, interval, key) };
  } catch (error) {
    if (!key) throw error;
    const backup = primary === 'Twelve Data' ? 'Yahoo Finance' : 'Twelve Data';
    try {
      return { source: backup, fallbackFrom: primary, bars: await providerBars(backup, symbol, interval, key) };
    } catch (backupError) {
      throw new Error(`${primary} and ${backup} could not load ${symbol}.`, { cause: backupError });
    }
  }
}
