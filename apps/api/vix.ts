import type { MarketMode } from '../../contracts/market-mode.js';
import type { VixBar, VixData } from '../../contracts/api-contracts.js';
import { rangeStartDate, studyWarmupBars, type ChartRange } from '../../contracts/chart.js';
import { Store } from './store.js';

export const cboeVixHistoryUrl = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
export const vixHistoryLimit = 90;
export const vixFreshness = 60 * 60_000;

export type VixRequest = { range?: ChartRange };

export function parseCboeVixCsv(csv: string): VixBar[] {
  const bars: VixBar[] = [];
  for (const line of csv.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.toUpperCase().startsWith('DATE')) continue;
    const [rawDate, open, high, low, close] = trimmed.split(',');
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rawDate ?? '');
    if (!match) continue;
    const date = `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
    const bar = { date, open: Number(open), high: Number(high), low: Number(low), close: Number(close) };
    if (![bar.open, bar.high, bar.low, bar.close].every(value => Number.isFinite(value) && value > 0)) continue;
    bars.push(bar);
  }
  return bars.sort((a, b) => a.date.localeCompare(b.date));
}

export function sampleVixBars(): VixBar[] {
  const date = new Date(Date.UTC(2026, 1, 27));
  const start = '1990-01-02';
  const bars: VixBar[] = [];
  while (date.toISOString().slice(0, 10) >= start) {
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) {
      const index = bars.length + 1;
      const close = 16.4 + 3.2 * Math.sin(index / 7) + 1.1 * Math.cos(index / 3.4);
      const open = close * (1 + 0.012 * Math.sin(index * 0.7));
      bars.push({
        date: date.toISOString().slice(0, 10),
        open,
        close,
        high: Math.max(open, close) * 1.018,
        low: Math.min(open, close) * 0.982,
      });
    }
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return bars.reverse();
}

export async function fetchCboeVixHistory(): Promise<VixBar[]> {
  const response = await fetch(cboeVixHistoryUrl, {
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: 'text/csv' },
  });
  if (!response.ok) throw new Error('Cboe returned HTTP ' + response.status);
  const bars = parseCboeVixCsv(await response.text());
  if (bars.length < 2) throw new Error('Cboe VIX history was incomplete.');
  return bars;
}

function sliceVix(bars: VixBar[], range: ChartRange) {
  if (range === 'MAX' || !bars.length) return bars;
  const last = bars.at(-1)!;
  const start = rangeStartDate(range, new Date(last.date + 'T00:00:00Z'));
  start.setUTCDate(start.getUTCDate() - Math.ceil(studyWarmupBars * 1.5));
  const cutoff = start.toISOString().slice(0, 10);
  return bars.filter(bar => bar.date >= cutoff);
}

function vixPayload(source: VixData['source'], bars: VixBar[], request: VixRequest = {}, stale?: true): VixData {
  const latest = bars.at(-1);
  const previous = bars.at(-2);
  const historyStart = bars[0]?.date;
  if (!latest || !previous || !historyStart) throw new Error('VIX history needs two sessions.');
  const change = latest.close - previous.close;
  const history = request.range ? sliceVix(bars, request.range) : bars.slice(-vixHistoryLimit);
  return {
    source,
    session: 'end of day',
    asOf: latest.date,
    close: latest.close,
    previousClose: previous.close,
    change,
    changePercent: change / previous.close,
    historyStart,
    interval: '1day',
    ...(request.range ? { range: request.range } : {}),
    history,
    ...(stale ? { stale } : {}),
  };
}

export class VixService {
  private pending?: Promise<[VixBar[], true?]>;

  constructor(private store: Store) {}

  async daily(mode: MarketMode, request: VixRequest = {}): Promise<VixData> {
    if (mode === 'sample') return vixPayload('Sample data', sampleVixBars(), request);
    const [bars, stale] = await this.load();
    return vixPayload('Cboe', bars, request, stale);
  }

  private load(): Promise<[VixBar[], true?]> {
    if (this.pending) return this.pending;
    const work = this.read().finally(() => { this.pending = undefined; });
    this.pending = work;
    return work;
  }

  private async read(): Promise<[VixBar[], true?]> {
    const saved = this.store.cachedVix();
    if (saved?.bars.length && Date.now() - saved.fetchedAt < vixFreshness) {
      return [saved.bars];
    }
    try {
      const persisted = this.store.saveVix(await fetchCboeVixHistory());
      const bars = persisted ?? this.store.cachedVix()?.bars;
      if (bars?.length) return [bars];
    } catch {
      // Fall through to stored history when Cboe is unavailable.
    }
    if (saved?.bars.length) return [saved.bars, true];
    throw new Error('Cboe could not load VIX history.');
  }
}
