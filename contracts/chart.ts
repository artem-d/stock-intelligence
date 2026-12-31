export const barIntervals = ['1min', '5min', '15m', '30m', '1h', '4h', '1d', '1w', '1m'] as const;
export type BarInterval = typeof barIntervals[number];

export const apiIntervals = ['1min', '5min', '15min', '30min', '1hour', '4hour', '1day', '1week', '1month'] as const;
export type Interval = typeof apiIntervals[number];

export const chartRanges = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '5Y', 'MAX'] as const;
export type ChartRange = typeof chartRanges[number];

export const intervalLabels: Record<BarInterval, string> = {
  '1min': '1 min', '5min': '5 min', '15m': '15 min', '30m': '30 min',
  '1h': '1 hour', '4h': '4 hours', '1d': '1 day', '1w': '1 week', '1m': '1 month',
};

const uiToApi: Record<BarInterval, Interval> = {
  '1min': '1min', '5min': '5min', '15m': '15min', '30m': '30min',
  '1h': '1hour', '4h': '4hour', '1d': '1day', '1w': '1week', '1m': '1month',
};

const apiToUi: Record<Interval, BarInterval> = {
  '1min': '1min', '5min': '5min', '15min': '15m', '30min': '30m',
  '1hour': '1h', '4hour': '4h', '1day': '1d', '1week': '1w', '1month': '1m',
};

export function apiInterval(interval: BarInterval): Interval {
  return uiToApi[interval];
}

export function uiInterval(interval: Interval): BarInterval {
  return apiToUi[interval];
}

export function barInterval(value: unknown): BarInterval {
  if (value === '1min' || value === '1minute') return '1min';
  if (value === '5min' || value === '5m' || value === '5minute') return '5min';
  if (value === '15m' || value === '15min') return '15m';
  if (value === '30m' || value === '30min') return '30m';
  if (value === '1h' || value === '1hour' || value === '60m') return '1h';
  if (value === '4h' || value === '4hour') return '4h';
  if (value === '1w' || value === '1week') return '1w';
  if (value === '1m' || value === '1month' || value === '1mo') return '1m';
  if (value === '1d' || value === '1day') return '1d';
  return '1d';
}

export function parseInterval(value: unknown): Interval {
  return apiInterval(barInterval(value === undefined || value === '' ? '1d' : value));
}

export function chartRange(value: unknown): ChartRange {
  return chartRanges.includes(value as ChartRange) ? value as ChartRange : '3M';
}

export function isIntraday(interval: Interval | BarInterval) {
  return interval === '1min' || interval === '5min' || interval === '15min' || interval === '15m'
    || interval === '30min' || interval === '30m' || interval === '1hour' || interval === '1h'
    || interval === '4hour' || interval === '4h';
}

export function isMinuteInterval(interval: Interval | BarInterval) {
  return interval === '1min' || interval === '5min' || interval === '15min' || interval === '15m'
    || interval === '30min' || interval === '30m';
}

const defaultIntervals: Record<ChartRange, BarInterval> = {
  '1D': '1min', '5D': '5min', '1M': '15m', '3M': '1h', '6M': '4h',
  YTD: '1d', '1Y': '1d', '2Y': '1d', '5Y': '1w', MAX: '1m',
};

const coarser: BarInterval[] = ['1min', '5min', '15m', '30m', '1h', '4h', '1d', '1w', '1m'];

export function defaultInterval(range: ChartRange): BarInterval {
  return defaultIntervals[range];
}

export function rangeStartDate(range: ChartRange, end: Date) {
  const start = new Date(end);
  if (range === '1D') start.setUTCDate(start.getUTCDate() - 1);
  else if (range === '5D') start.setUTCDate(start.getUTCDate() - 7);
  else if (range === '1M') start.setUTCMonth(start.getUTCMonth() - 1);
  else if (range === '3M') start.setUTCMonth(start.getUTCMonth() - 3);
  else if (range === '6M') start.setUTCMonth(start.getUTCMonth() - 6);
  else if (range === 'YTD') {
    start.setUTCMonth(0, 1);
    start.setUTCHours(0, 0, 0, 0);
  } else if (range === '1Y') start.setUTCFullYear(start.getUTCFullYear() - 1);
  else if (range === '2Y') start.setUTCFullYear(start.getUTCFullYear() - 2);
  else if (range === '5Y') start.setUTCFullYear(start.getUTCFullYear() - 5);
  else start.setUTCFullYear(1970, 0, 1);
  return start;
}

export function rangeDays(range: ChartRange, end = new Date()) {
  if (range === 'MAX') return Number.POSITIVE_INFINITY;
  return Math.ceil((end.getTime() - rangeStartDate(range, end).getTime()) / 86_400_000);
}

type ProviderKind = 'yahoo' | 'twelve' | 'sample' | 'market';

function yahooMaxDays(interval: Interval) {
  if (interval === '1min') return 30;
  if (interval === '5min' || interval === '15min' || interval === '30min') return 60;
  if (interval === '1hour' || interval === '4hour') return 730;
  return Number.POSITIVE_INFINITY;
}

function usableMaxDays(interval: Interval) {
  if (interval === '1min') return 31;
  if (interval === '5min') return 93;
  if (interval === '15min' || interval === '30min') return 186;
  if (interval === '1hour') return 731;
  if (interval === '4hour') return 1827;
  return Number.POSITIVE_INFINITY;
}

function twelveServes(interval: Interval, range: ChartRange, end: Date) {
  const start = rangeStartDate(range, end);
  if (interval === '1min') return start >= new Date('2020-02-10T00:00:00Z') || range === 'MAX';
  if (interval === '5min' || interval === '15min' || interval === '30min') {
    return start >= new Date('2020-01-01T00:00:00Z') || range === 'MAX';
  }
  return true;
}

export function intervalServesRange(
  interval: BarInterval | Interval,
  range: ChartRange,
  provider: ProviderKind = 'market',
  end = new Date(),
) {
  const api = (apiIntervals as readonly string[]).includes(interval) ? interval as Interval : apiInterval(interval as BarInterval);
  if (provider === 'sample') return true;
  const days = rangeDays(range, end);
  if (days > usableMaxDays(api)) return false;
  const yahoo = days <= yahooMaxDays(api);
  const twelve = twelveServes(api, range, end);
  if (provider === 'yahoo') return yahoo;
  if (provider === 'twelve') return twelve;
  return yahoo || twelve;
}

export function sensibleInterval(range: ChartRange, provider: ProviderKind = 'market', end = new Date()): BarInterval {
  const preferred = defaultInterval(range);
  if (intervalServesRange(preferred, range, provider, end)) return preferred;
  const start = coarser.indexOf(preferred);
  for (const interval of coarser.slice(start + 1)) {
    if (intervalServesRange(interval, range, provider, end)) return interval;
  }
  return '1d';
}

export function availableIntervals(range: ChartRange, provider: ProviderKind = 'market', end = new Date()) {
  return coarser.filter(interval => intervalServesRange(interval, range, provider, end));
}

export const vixChartRanges = ['5D', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '5Y', 'MAX'] as const;
export type VixChartRange = typeof vixChartRanges[number];
export const vixChartIntervals = ['1d'] as const;

export function vixChartRange(value: unknown): VixChartRange {
  return vixChartRanges.includes(value as VixChartRange) ? value as VixChartRange : '3M';
}

export function vixRangeCovered(range: ChartRange, historyStart: string, asOf: string) {
  if (range === 'MAX' || range === '5D') return historyStart <= asOf;
  return historyStart <= rangeStartDate(range, new Date(asOf + 'T00:00:00Z')).toISOString().slice(0, 10);
}

export function availableVixRanges(historyStart: string, asOf: string) {
  return vixChartRanges.filter(range => vixRangeCovered(range, historyStart, asOf));
}

export const studyWarmupBars = 200;

export function sessionDate(value: string) {
  return value.slice(0, 10);
}

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function nyMinutes(stamp: string | Date) {
  const date = stamp instanceof Date ? stamp : new Date(stamp.length > 10 ? stamp : stamp + 'T00:00:00Z');
  const parts = Object.fromEntries(nyClock.formatToParts(date).map(part => [part.type, part.value]));
  return { weekday: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function sessionKind(stamp: string): 'pre' | 'regular' | 'after' | 'closed' {
  if (stamp.length <= 10) return 'regular';
  const { weekday, minutes } = nyMinutes(stamp);
  if (weekday === 'Sat' || weekday === 'Sun') return 'closed';
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return 'pre';
  if (minutes >= 9 * 60 + 30 && minutes < 16 * 60) return 'regular';
  if (minutes >= 16 * 60 && minutes < 20 * 60) return 'after';
  return 'closed';
}

export function isExtendedHours(stamp: string) {
  const kind = sessionKind(stamp);
  return kind === 'pre' || kind === 'after';
}

export function isRegularSession(stamp: string) {
  return sessionKind(stamp) === 'regular' || stamp.length <= 10;
}
