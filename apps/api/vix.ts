import type { MarketMode } from '../../contracts/market-mode.js';
import type { VixBar, VixData } from '../../contracts/api-contracts.js';
import { Store } from './store.js';

export const cboeVixHistoryUrl = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
export const vixHistoryLimit = 90;
export const vixFreshness = 60 * 60_000;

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
  const bars: VixBar[] = [];
  while (bars.length < vixHistoryLimit) {
    const index = vixHistoryLimit - bars.length;
    const close = 16.4 + 3.2 * Math.sin(index / 7) + 1.1 * Math.cos(index / 3.4);
    const open = close * (1 + 0.012 * Math.sin(index * 0.7));
    bars.push({
      date: date.toISOString().slice(0, 10),
      open,
      close,
      high: Math.max(open, close) * 1.018,
      low: Math.min(open, close) * 0.982,
    });
    do date.setUTCDate(date.getUTCDate() - 1);
    while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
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

function vixPayload(source: VixData['source'], bars: VixBar[], stale?: true): VixData {
  const history = bars.slice(-vixHistoryLimit);
  const latest = history.at(-1);
  const previous = history.at(-2);
  if (!latest || !previous) throw new Error('VIX history needs two sessions.');
  const change = latest.close - previous.close;
  return {
    source,
    session: 'end of day',
    asOf: latest.date,
    close: latest.close,
    previousClose: previous.close,
    change,
    changePercent: change / previous.close,
    history,
    ...(stale ? { stale } : {}),
  };
}

export class VixService {
  private pending?: Promise<VixData>;

  constructor(private store: Store) {}

  daily(mode: MarketMode): Promise<VixData> {
    if (mode === 'sample') return Promise.resolve(vixPayload('Sample data', sampleVixBars()));
    if (this.pending) return this.pending;
    const work = this.load().finally(() => { this.pending = undefined; });
    this.pending = work;
    return work;
  }

  private async load(): Promise<VixData> {
    const saved = this.store.cachedVix();
    if (saved?.bars.length && Date.now() - saved.fetchedAt < vixFreshness) {
      return vixPayload('Cboe', saved.bars);
    }
    try {
      const persisted = this.store.saveVix(await fetchCboeVixHistory());
      const bars = persisted ?? this.store.cachedVix()?.bars;
      if (bars?.length) return vixPayload('Cboe', bars);
    } catch {
      // Fall through to stored history when Cboe is unavailable.
    }
    if (saved?.bars.length) return vixPayload('Cboe', saved.bars, true);
    throw new Error('Cboe could not load VIX history.');
  }
}
