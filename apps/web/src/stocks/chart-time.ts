import type { Time, UTCTimestamp } from 'lightweight-charts';
import type { BarInterval } from '../../../../contracts/market-mode';

export const futureBars = 64;
export const rightPad = 16;

export function sessionDate(value: string) {
  return value.slice(0, 10);
}

export function chartTime(value: string): Time {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return Math.floor(Date.parse(value) / 1000) as UTCTimestamp;
}

export function formatChartTime(time: Time) {
  if (typeof time === 'number') {
    return new Date(time * 1000).toLocaleString('en-US', {
      timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  }
  if (typeof time === 'string') return time;
  return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
}

function addUtcDays(date: string, days: number) {
  const next = new Date(date.slice(0, 10) + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function nextSessionDate(date: string) {
  let next = addUtcDays(date, 1);
  while ([0, 6].includes(new Date(next + 'T00:00:00Z').getUTCDay())) next = addUtcDays(next, 1);
  return next;
}

export function futureTimes(last: string, interval: BarInterval, count = futureBars): Time[] {
  const times: Time[] = [];
  if (interval === '1min' || interval === '5min' || interval === '15m' || interval === '30m' || interval === '1h' || interval === '4h') {
    const start = Math.floor(Date.parse(last) / 1000);
    const step = interval === '1min' ? 60 : interval === '5min' ? 300 : interval === '15m' ? 900 : interval === '30m' ? 1800 : interval === '1h' ? 3600 : 14400;
    for (let i = 1; i <= count; i++) times.push((start + i * step) as UTCTimestamp);
    return times;
  }
  let cursor = sessionDate(last);
  for (let i = 0; i < count; i++) {
    if (interval === '1w') cursor = addUtcDays(cursor, 7);
    else if (interval === '1m') {
      const next = new Date(cursor + 'T00:00:00Z');
      next.setUTCMonth(next.getUTCMonth() + 1);
      cursor = next.toISOString().slice(0, 10);
    } else cursor = nextSessionDate(cursor);
    times.push(cursor);
  }
  return times;
}
