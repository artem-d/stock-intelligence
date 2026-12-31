import YahooFinance from 'yahoo-finance2';
import type { LiveProvider, MarketMode, PriceSource } from '../../contracts/market-mode.js';
import {
  apiIntervals, isIntraday, isMinuteInterval, parseInterval, rangeStartDate, sessionDate, sessionKind,
  studyWarmupBars, type ChartRange, type Interval,
} from '../../contracts/chart.js';

export type { Interval };
export { parseInterval as intervalFromQuery };

export function historyLimit(interval: Interval) {
  if (interval === '1min') return 12_000;
  if (interval === '5min') return 8_000;
  if (interval === '15min' || interval === '30min') return 6_000;
  if (interval === '1hour' || interval === '4hour') return 5_000;
  if (interval === '1week') return 520;
  if (interval === '1month') return 240;
  return 1_500;
}

function historyCount(interval: Interval, extended: boolean) {
  if (interval === '1min') return extended ? 2_400 : 390;
  if (interval === '5min') return extended ? 960 : 390;
  if (interval === '15min') return extended ? fifteenMinuteHistoryLimit : 260;
  if (interval === '30min') return extended ? 800 : 260;
  if (interval === '1hour') return extended ? stockHistoryLimit : 252;
  if (interval === '4hour') return extended ? 400 : 252;
  if (interval === '1day') return extended ? stockHistoryLimit : 252;
  if (interval === '1week') return extended ? 260 : 104;
  return extended ? 120 : 60;
}

const hourlyStamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const sessionDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function validBarTime(date: string, interval: Interval) {
  return isIntraday(interval) ? hourlyStamp.test(date) && Number.isFinite(Date.parse(date)) : sessionDatePattern.test(date);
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

export type MarketConfig = { twelveDataKey?: string; credits: number };

export function sourceName(config: MarketConfig): LiveProvider {
  return config.twelveDataKey ? 'Twelve Data' : 'Yahoo Finance';
}

export type HistoryRequest = {
  interval: Interval;
  range: ChartRange;
  extendedHours: boolean;
  start?: Date;
  end?: Date;
};

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function nyParts(stamp: Date) {
  const parts = Object.fromEntries(nyClock.formatToParts(stamp).map(part => [part.type, part.value]));
  return { weekday: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function previousSampleStamp(stamp: Date, stepMs: number, lastMinutes: number, firstMinutes: number) {
  let previous = new Date(stamp.getTime() - stepMs);
  let clock = nyParts(previous);
  if (!['Sat', 'Sun'].includes(clock.weekday) && clock.minutes >= firstMinutes && clock.minutes <= lastMinutes) {
    return previous;
  }
  do {
    previous = new Date(previous.getTime() - stepMs);
    clock = nyParts(previous);
  } while (['Sat', 'Sun'].includes(clock.weekday) || clock.minutes !== lastMinutes);
  return previous;
}

function sampleWindow(interval: Interval) {
  if (interval === '1min') return { step: 60_000, first: 4 * 60, last: 19 * 60 + 59, regularFirst: 9 * 60 + 30, regularLast: 15 * 60 + 59 };
  if (interval === '5min') return { step: 5 * 60_000, first: 4 * 60, last: 19 * 60 + 55, regularFirst: 9 * 60 + 30, regularLast: 15 * 60 + 55 };
  if (interval === '15min') return { step: 15 * 60_000, first: 4 * 60, last: 19 * 60 + 45, regularFirst: 9 * 60 + 30, regularLast: 15 * 60 + 45 };
  if (interval === '30min') return { step: 30 * 60_000, first: 4 * 60, last: 19 * 60 + 30, regularFirst: 9 * 60 + 30, regularLast: 15 * 60 + 30 };
  if (interval === '1hour') return { step: 3_600_000, first: 4 * 60, last: 19 * 60, regularFirst: 9 * 60 + 30, regularLast: 15 * 60 + 30 };
  return { step: 4 * 3_600_000, first: 4 * 60, last: 16 * 60, regularFirst: 9 * 60 + 30, regularLast: 13 * 60 + 30 };
}

function sampleEndStamp(interval: Interval, extendedHours: boolean) {
  if (interval === '1min') return extendedHours ? '2026-02-28T00:59:00.000Z' : '2026-02-27T20:59:00.000Z';
  if (interval === '5min') return extendedHours ? '2026-02-28T00:55:00.000Z' : '2026-02-27T20:55:00.000Z';
  if (interval === '15min') return extendedHours ? '2026-02-28T00:45:00.000Z' : '2026-02-27T20:45:00.000Z';
  if (interval === '30min') return extendedHours ? '2026-02-28T00:30:00.000Z' : '2026-02-27T20:30:00.000Z';
  if (interval === '1hour') return extendedHours ? '2026-02-28T00:00:00.000Z' : '2026-02-27T20:30:00.000Z';
  return extendedHours ? '2026-02-27T21:00:00.000Z' : '2026-02-27T18:30:00.000Z';
}

export function sampleBars(symbol: string, interval: Interval, extended = false, range: ChartRange = 'MAX', extendedHours = false): Bar[] {
  const seed = [...symbol].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  const date = new Date(Date.UTC(2026, 1, 27));
  const window = sampleWindow(interval);
  const lastMinutes = extendedHours ? window.last : window.regularLast;
  const firstMinutes = extendedHours ? window.first : window.regularFirst;
  let hour = new Date(isIntraday(interval) ? sampleEndStamp(interval, extendedHours) : '2026-02-27T20:30:00.000Z');
  const result: Bar[] = [];
  const baseCount = historyCount(interval, extended);
  const count = extendedHours && isIntraday(interval) ? Math.round(baseCount * 2.4) : baseCount;
  const cutoff = range === 'MAX' ? undefined : rangeStartDate(range, date).toISOString();
  const limit = range === 'MAX' ? count : historyLimit(interval);
  while (result.length < limit) {
    const stamp = isIntraday(interval) ? hour.toISOString() : date.toISOString().slice(0, 10);
    if (cutoff && stamp < cutoff && result.length >= studyWarmupBars) break;
    const index = limit - result.length;
    const base = 90 + seed % 140;
    const wave = index / (5 + seed % 10) + seed % 17;
    const close = base * (1.15 - index / (limit * 7) + 0.075 * Math.sin(wave) + 0.023 * Math.cos(index * 0.65));
    const open = close * (1 + 0.009 * Math.sin(index * 0.8 + seed));
    result.push({
      date: stamp, open, close,
      high: Math.max(open, close) * 1.012, low: Math.min(open, close) * 0.989,
      volume: extended ? Math.round(700_000 + (seed % 200) * 10_000 + 950_000 * Math.sin(index * 0.67) ** 2) : null,
    });
    if (isIntraday(interval)) {
      hour = previousSampleStamp(hour, window.step, lastMinutes, firstMinutes);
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

async function takeTwelveDataCredit(config: MarketConfig) {
  const limit = config.credits;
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

function twelveInterval(interval: Interval) {
  if (interval === '1hour') return '1h';
  if (interval === '4hour') return '4h';
  return interval;
}

function yahooInterval(interval: Interval) {
  if (interval === '1min') return '1m' as const;
  if (interval === '5min') return '5m' as const;
  if (interval === '15min') return '15m' as const;
  if (interval === '30min') return '30m' as const;
  if (interval === '1hour' || interval === '4hour') return '1h' as const;
  if (interval === '1day') return '1d' as const;
  if (interval === '1week') return '1wk' as const;
  return '1mo' as const;
}

function neededStart(request: HistoryRequest) {
  const end = request.end ?? new Date();
  const start = request.start ?? rangeStartDate(request.range, end);
  if (!isIntraday(request.interval)) {
    const warmup = new Date(start);
    warmup.setUTCDate(warmup.getUTCDate() - Math.ceil(studyWarmupBars * (request.interval === '1month' ? 31 : request.interval === '1week' ? 7 : 1.5)));
    return warmup;
  }
  const step = request.interval === '1min' ? 60_000
    : request.interval === '5min' ? 5 * 60_000
    : request.interval === '15min' ? 15 * 60_000
    : request.interval === '30min' ? 30 * 60_000
    : request.interval === '1hour' ? 3_600_000 : 4 * 3_600_000;
  return new Date(start.getTime() - studyWarmupBars * step * 3);
}

function yahooMaxSpanMs(interval: Interval) {
  if (interval === '1min') return 8 * 86_400_000;
  return Number.POSITIVE_INFINITY;
}

function yahooLookbackMs(interval: Interval) {
  if (interval === '1min') return 30 * 86_400_000;
  if (interval === '5min' || interval === '15min' || interval === '30min') return 60 * 86_400_000;
  if (interval === '1hour' || interval === '4hour') return 730 * 86_400_000;
  return Number.POSITIVE_INFINITY;
}

function clampYahooStart(interval: Interval, start: Date, end: Date) {
  const lookback = yahooLookbackMs(interval);
  if (!Number.isFinite(lookback)) return start;
  const earliest = new Date(end.getTime() - lookback + 60_000);
  return start < earliest ? earliest : start;
}

async function twelveDataPage(
  config: MarketConfig, symbol: string, interval: Interval, key: string, mic: string | undefined,
  start: Date | undefined, end: Date | undefined, extendedHours: boolean,
): Promise<Bar[]> {
  const params = new URLSearchParams({
    symbol, interval: twelveInterval(interval), timezone: isIntraday(interval) ? 'UTC' : 'America/New_York',
    outputsize: '5000',
  });
  if (start) params.set('start_date', start.toISOString().slice(0, 19));
  if (end) params.set('end_date', end.toISOString().slice(0, 19));
  if (mic) params.set('mic_code', mic);
  if (extendedHours && isMinuteInterval(interval)) params.set('prepost', 'true');
  await takeTwelveDataCredit(config);
  const response = await fetch('https://api.twelvedata.com/time_series?' + params, {
    headers: { Authorization: 'apikey ' + key },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json() as {
    status?: string; code?: number; message?: string;
    meta?: { symbol?: string; currency?: string; mic_code?: string };
    values?: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[];
  };
  if (!response.ok || payload.status === 'error') {
    const error = new Error(payload.message || ('Twelve Data returned HTTP ' + response.status));
    (error as Error & { status?: number }).status = payload.code ?? response.status;
    throw error;
  }
  if (mic && (payload.meta?.symbol !== symbol || payload.meta.currency !== 'USD' || payload.meta.mic_code !== mic)) {
    throw new Error('Twelve Data did not confirm the requested U.S. listing.');
  }
  return (payload.values ?? []).map(row => ({
    date: twelveDataTime(row.datetime, interval), open: Number(row.open), high: Number(row.high),
    low: Number(row.low), close: Number(row.close), volume: normalizeVolume(row.volume),
  }));
}

async function twelveDataBars(
  config: MarketConfig, symbol: string, interval: Interval, key: string, request: HistoryRequest, mic?: string,
): Promise<Bar[]> {
  const end = request.end ?? new Date();
  const start = neededStart({ ...request, end });
  const bars: Bar[] = [];
  let cursorEnd: Date | undefined = end;
  let extendedHours = request.extendedHours;
  for (let page = 0; page < 8; page++) {
    let rows: Bar[];
    try {
      rows = await twelveDataPage(config, symbol, interval, key, mic, start, cursorEnd, extendedHours);
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      if (extendedHours && status === 403) {
        extendedHours = false;
        rows = await twelveDataPage(config, symbol, interval, key, mic, start, cursorEnd, false);
      } else {
        throw error;
      }
    }
    if (!rows.length) break;
    bars.push(...rows);
    const oldest = rows.reduce((date, bar) => bar.date < date ? bar.date : date, rows[0].date);
    if (rows.length < 5000 || oldest <= start.toISOString()) break;
    cursorEnd = new Date(Date.parse(oldest) - 1000);
  }
  return bars;
}

function normalizeVolume(value: string | number | null | undefined) {
  const number = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function aggregateFourHour(bars: Bar[]) {
  const buckets = new Map<string, Bar>();
  for (const bar of bars) {
    const kind = sessionKind(bar.date);
    const stamp = new Date(bar.date);
    const parts = nyParts(stamp);
    let bucketMinutes = 9 * 60 + 30;
    if (kind === 'pre') bucketMinutes = parts.minutes < 8 * 60 ? 4 * 60 : 8 * 60;
    else if (kind === 'after') bucketMinutes = 16 * 60;
    else if (parts.minutes >= 13 * 60 + 30) bucketMinutes = 13 * 60 + 30;
    const session = sessionDate(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(stamp));
    const key = session + ':' + bucketMinutes;
    const current = buckets.get(key);
    if (!current) {
      const ny = new Date(stamp);
      buckets.set(key, { ...bar, date: bar.date });
      void ny;
      continue;
    }
    current.high = Math.max(current.high, bar.high);
    current.low = Math.min(current.low, bar.low);
    current.close = bar.close;
    current.volume = current.volume == null && bar.volume == null ? null : (current.volume ?? 0) + (bar.volume ?? 0);
    if (bar.date < current.date) {
      current.date = bar.date;
      current.open = bar.open;
    }
  }
  return [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function yahooChart(
  symbol: string, interval: Interval, start: Date, end: Date, extendedHours: boolean, mic?: string,
): Promise<Bar[]> {
  const result = await yahoo.chart(symbol, {
    period1: start,
    period2: end,
    interval: yahooInterval(interval),
    includePrePost: extendedHours && isIntraday(interval),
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
  });
}

async function yahooBars(symbol: string, interval: Interval, request: HistoryRequest, mic?: string): Promise<Bar[]> {
  const end = request.end ?? new Date();
  let start = clampYahooStart(interval === '4hour' ? '1hour' : interval, neededStart({ ...request, end }), end);
  const span = yahooMaxSpanMs(interval === '4hour' ? '1hour' : interval);
  const bars: Bar[] = [];
  if (!Number.isFinite(span)) {
    bars.push(...await yahooChart(symbol, interval === '4hour' ? '1hour' : interval, start, end, request.extendedHours, mic));
  } else {
    let cursor = start;
    while (cursor < end) {
      const next = new Date(Math.min(end.getTime(), cursor.getTime() + span));
      bars.push(...await yahooChart(symbol, '1min', cursor, next, request.extendedHours, mic));
      cursor = next;
    }
  }
  const unique = new Map(bars.map(bar => [bar.date, bar]));
  const ordered = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date));
  return interval === '4hour' ? aggregateFourHour(ordered) : ordered;
}

function cleanBars(rows: Bar[], interval: Interval, extended: boolean) {
  const bars = rows.filter(row => validBarTime(row.date, interval) &&
    [row.open, row.high, row.low, row.close].every(value => Number.isFinite(value) && value > 0));
  if (bars.length < (extended ? 1 : isIntraday(interval) || interval === '1day' ? 30 : interval === '1week' ? 19 : 12)) {
    throw new Error('Insufficient valid price bars');
  }
  return bars.sort((a, b) => a.date.localeCompare(b.date));
}

export function providerBars(
  config: MarketConfig, source: LiveProvider, symbol: string, interval: Interval, extended = false, mic?: string,
  request?: Partial<HistoryRequest>,
): Promise<Bar[]> {
  const history: HistoryRequest = {
    interval, range: request?.range ?? (extended ? 'MAX' : '1Y'),
    extendedHours: request?.extendedHours ?? false,
    start: request?.start, end: request?.end,
  };
  const key = config.twelveDataKey;
  const cacheKey = [source, symbol, interval, history.range, history.extendedHours, history.start?.toISOString(), history.end?.toISOString(), mic].join(':');
  const found = cache.get(cacheKey);
  if (found && found.expires > Date.now()) return found.result;
  if (source === 'Twelve Data' && !key) return Promise.reject(new Error('Twelve Data requires an API key.'));
  const work = source === 'Twelve Data' && key
    ? twelveDataBars(config, symbol, interval, key, history, mic)
    : yahooBars(symbol, interval, history, mic);
  const result = work
    .then(rows => cleanBars(rows, interval, true))
    .catch(error => {
      cache.delete(cacheKey);
      console.warn(source, symbol, error instanceof Error ? error.name : 'Request failed');
      throw new Error(source + ' could not load ' + symbol + '.', { cause: error });
    });
  cache.set(cacheKey, { expires: Date.now() + (extended || request ? stockPriceFreshness : 15 * minute), result });
  return result;
}

export async function getBars(config: MarketConfig, symbol: string, interval: Interval, mode: MarketMode): Promise<PriceSource & { bars: Bar[] }> {
  if (mode === 'sample') return { source: 'Sample data', bars: sampleBars(symbol, interval) };
  const key = config.twelveDataKey;
  const primary = mode === 'yahoo' ? 'Yahoo Finance' : sourceName(config);
  try {
    return { source: primary, bars: await providerBars(config, primary, symbol, interval) };
  } catch (error) {
    if (!key) throw error;
    const backup = primary === 'Twelve Data' ? 'Yahoo Finance' : 'Twelve Data';
    try {
      return { source: backup, fallbackFrom: primary, bars: await providerBars(config, backup, symbol, interval) };
    } catch (backupError) {
      throw new Error(`${primary} and ${backup} could not load ${symbol}.`, { cause: backupError });
    }
  }
}

export function coversRange(bars: Bar[], range: ChartRange, interval: Interval, end = new Date()) {
  if (!bars.length) return false;
  if (range === 'MAX') return bars.length >= Math.min(historyLimit(interval), 2);
  const start = rangeStartDate(range, end).toISOString();
  return bars[0].date <= start || sessionDate(bars[0].date) <= start.slice(0, 10);
}

export function sliceBars(bars: Bar[], range: ChartRange, interval: Interval, extendedHours: boolean, end = new Date()) {
  const start = range === 'MAX' ? '' : neededStart({ interval, range, extendedHours, end }).toISOString();
  return bars.filter(bar => (!start || bar.date >= start || (!isIntraday(interval) && sessionDate(bar.date) >= start.slice(0, 10)))
    && (extendedHours || !isIntraday(interval) || sessionKind(bar.date) === 'regular' || bar.date.length <= 10));
}

export { apiIntervals, neededStart };
