import { useEffect, useRef, useState } from 'react';
import { ChartLine } from 'lucide-react';
import { barInterval, type BarInterval, type MarketMode } from '../../../../contracts/market-mode';
import {
  chartRange, intervalServesRange, rangeStartDate, sensibleInterval, sessionKind, type ChartRange,
} from '../../../../contracts/chart';
import type { Earnings, Forecast, StockData, VixData, Workspace, WorkspaceChange } from '../../../../contracts/api-contracts';
import PriceChart, { ChartIntervalControl } from './PriceChart';
import VixContext from './VixContext';
import Watchlists from './Watchlists';
import { chartTime, formatChartTime } from './chart-time';
import { apiRequest, withMode } from './api-client';

function ForecastPanel({ symbol, mode }: { symbol: string; mode: MarketMode }) {
  const [forecast, setForecast] = useState<Forecast>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function run() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setForecast(undefined);
    setMessage('');
    try {
      setForecast(await apiRequest<Forecast>(withMode(`/stocks/${encodeURIComponent(symbol)}/forecast`, mode), { signal: controller.signal }));
    } catch (error) {
      if (!controller.signal.aborted) setMessage((error as Error).message);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#25302b] bg-[#111714] p-4">
      <div>
        <h3 className="text-sm font-semibold">Next-session forecast</h3>
        <p className="mt-1 text-xs text-[#a2b4aa]" role="status">
          {message || (busy ? 'Training XGBoost model…' : forecast?.error ?? (forecast?.trend
            ? `${forecast.trend} · ${forecast.stale ? 'Saved ' : ''}${forecast.source} prices through ${forecast.asOf}${forecast.fallbackFrom ? ` · fallback from ${forecast.fallbackFrom}` : ''}`
            : 'Experimental XGBoost model'))}
        </p>
      </div>
      <button type="button" disabled={busy} onClick={() => void run()}
        className="rounded-md bg-[#a4f0cd] px-3 py-2 text-xs font-semibold text-[#11251c] disabled:opacity-40">Run forecast</button>
    </div>
  );
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const changeFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', signDisplay: 'exceptZero' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const atrLabels: Record<BarInterval, string> = {
  '1min': '14-bar ATR', '5min': '14-bar ATR', '15m': '14-bar ATR', '30m': '14-bar ATR',
  '1h': '14-hour ATR', '4h': '14-bar ATR', '1d': '14-day ATR', '1w': '14-week ATR', '1m': '14-month ATR',
};

function mergeBars(previous: StockData['bars'], next: StockData['bars']) {
  const bars = new Map(previous.map(bar => [bar.date, bar]));
  for (const bar of next) bars.set(bar.date, bar);
  return [...bars.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function coversHeld(bars: StockData['bars'], range: ChartRange, heldRange?: ChartRange) {
  if (!bars.length) return false;
  if (range === 'MAX') return heldRange === 'MAX';
  if (heldRange === 'MAX') return true;
  const last = bars.at(-1)!.date;
  const end = new Date(last.length > 10 ? last : last + 'T00:00:00Z');
  const cutoff = rangeStartDate(range, end).toISOString();
  if (heldRange && rangeStartDate(heldRange, end) <= rangeStartDate(range, end)) return true;
  return bars[0].date <= cutoff || bars[0].date.slice(0, 10) <= cutoff.slice(0, 10);
}

function visibleBars(bars: StockData['bars'], extendedHours: boolean) {
  if (extendedHours) return bars;
  return bars.filter(bar => bar.date.length <= 10 || sessionKind(bar.date) === 'regular');
}

function sameBars(previous: StockData['bars'], next: StockData['bars']) {
  return previous.length === next.length && previous.every((bar, index) => {
    const other = next[index];
    return bar.date === other.date && bar.open === other.open && bar.close === other.close
      && bar.high === other.high && bar.low === other.low && bar.volume === other.volume;
  });
}

export default function Stocks({ mode, error: connectionError, autoCheckMs, reloadToken, onFetchingChange }: {
  mode: MarketMode; error: string; autoCheckMs: number; reloadToken: number;
  onFetchingChange: (fetching: boolean) => void;
}) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [workspaceError, setWorkspaceError] = useState('');
  const saving = useRef(false);
  const workspaceRevision = useRef(0);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<{ key: string; stock?: StockData; error?: string }>();
  const [earnings, setEarnings] = useState<{ key: string; history?: Earnings; error?: string }>();
  const [vix, setVix] = useState<{ key: string; data?: VixData; error?: string }>();
  const [refresh, setRefresh] = useState(0);
  const [interval, setInterval] = useState<BarInterval>(() => barInterval(localStorage.getItem('bar-interval')));
  const [range, setRange] = useState<ChartRange>(() => chartRange(localStorage.getItem('chart-range')));
  const [extendedHours, setExtendedHours] = useState(() => localStorage.getItem('extended-hours') !== '0');
  const reloadPrices = useRef<() => void>(null);
  const inflight = useRef(0);
  const held = useRef(new Map<string, StockData>());
  const heldRange = useRef(new Map<string, ChartRange>());
  const symbol = workspace?.selected?.symbol;
  const kind = workspace?.selected?.kind;
  const key = `${symbol}:${mode}:${interval}`;
  const atrLabel = atrLabels[interval];
  const result = loaded?.key === key ? loaded : undefined;
  const stock = result?.stock ? { ...result.stock, bars: visibleBars(result.stock.bars, extendedHours) } : undefined;
  const providerKind = mode === 'sample' ? 'sample' : mode === 'yahoo' ? 'yahoo' : 'market';

  function beginFetch() {
    inflight.current++;
    onFetchingChange(true);
  }

  function endFetch() {
    inflight.current = Math.max(0, inflight.current - 1);
    if (!inflight.current) onFetchingChange(false);
  }

  useEffect(() => () => onFetchingChange(false), [onFetchingChange]);

  useEffect(() => {
    const controller = new AbortController();
    const revision = workspaceRevision.current;
    beginFetch();
    apiRequest<Workspace>('/api/v1/workspace', { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted && revision === workspaceRevision.current) setWorkspace(next); })
      .catch(error => { if (!controller.signal.aborted && revision === workspaceRevision.current) setWorkspaceError(error.message); })
      .finally(() => endFetch());
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    let pending = false;
    let lastCheck = 0;
    async function load(force = false) {
      if (pending) return;
      const cached = held.current.get(key);
      if (!force && cached && coversHeld(cached.bars, range, heldRange.current.get(key))) {
        setLoaded({ key, stock: cached });
        return;
      }
      pending = true;
      lastCheck = Date.now();
      beginFetch();
      try {
        const next = await apiRequest<StockData>(withMode('/stocks/' + encodeURIComponent(symbol!), mode, interval, range, true), {
          signal: controller.signal, cache: 'no-cache',
        });
        if (!controller.signal.aborted) {
          const prior = held.current.get(key);
          const stock = prior ? { ...next, bars: mergeBars(prior.bars, next.bars) } : next;
          held.current.set(key, stock);
          const previousRange = heldRange.current.get(key);
          if (!previousRange || range === 'MAX' || rangeStartDate(range, new Date()) < rangeStartDate(previousRange, new Date())) {
            heldRange.current.set(key, range);
          }
          setLoaded(current => {
            const previous = current?.key === key ? current.stock : undefined;
            return { key, stock: previous && sameBars(previous.bars, stock.bars) ? { ...stock, bars: previous.bars } : stock };
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoaded(current => ({ key, stock: current?.key === key ? current.stock : held.current.get(key), error: (error as Error).message }));
        }
      } finally {
        pending = false;
        endFetch();
      }
    }
    const poll = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    const resume = () => {
      if (Date.now() - lastCheck >= autoCheckMs) poll();
    };
    const timer = window.setInterval(poll, autoCheckMs);
    document.addEventListener('visibilitychange', resume);
    reloadPrices.current = () => { void load(true); };
    void load();
    return () => {
      controller.abort();
      reloadPrices.current = null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [key, mode, interval, symbol, autoCheckMs, range]);

  useEffect(() => {
    const controller = new AbortController();
    beginFetch();
    apiRequest<VixData>(withMode('/vix', mode), { signal: controller.signal, cache: 'no-cache' })
      .then(data => { if (!controller.signal.aborted) setVix({ key: mode, data }); })
      .catch(error => {
        if (!controller.signal.aborted) {
          setVix(current => ({ key: mode, data: current?.key === mode ? current.data : undefined, error: error.message }));
        }
      })
      .finally(() => endFetch());
    return () => controller.abort();
  }, [mode, refresh]);

  useEffect(() => {
    if (!symbol || kind !== 'stock') return;
    const controller = new AbortController();
    const earningsKey = `${symbol}:${mode}`;
    apiRequest<Earnings>(withMode('/stocks/' + encodeURIComponent(symbol) + '/earnings', mode), { signal: controller.signal })
      .then(history => { if (!controller.signal.aborted) setEarnings({ key: earningsKey, history }); })
      .catch(error => { if (!controller.signal.aborted) setEarnings({ key: earningsKey, error: error.message }); });
    return () => controller.abort();
  }, [kind, mode, symbol]);

  async function change(action: WorkspaceChange) {
    if (saving.current) return false;
    saving.current = true;
    workspaceRevision.current++;
    setBusy(true);
    setWorkspaceError('');
    try {
      const next = await apiRequest<Workspace>(withMode('/workspace', mode), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
      });
      setWorkspace(next);
      return true;
    } catch (error) {
      setWorkspaceError((error as Error).message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function changeInterval(value: string) {
    const next = barInterval(value);
    if (!intervalServesRange(next, range, providerKind)) return;
    setInterval(next);
    localStorage.setItem('bar-interval', next);
  }

  function changeRange(next: ChartRange) {
    setRange(next);
    localStorage.setItem('chart-range', next);
    const auto = sensibleInterval(next, providerKind);
    setInterval(auto);
    localStorage.setItem('bar-interval', auto);
  }

  function changeExtendedHours(next: boolean) {
    setExtendedHours(next);
    localStorage.setItem('extended-hours', next ? '1' : '0');
  }

  function reload() {
    setWorkspaceError('');
    setRefresh(count => count + 1);
    reloadPrices.current?.();
  }

  useEffect(() => {
    if (!reloadToken) return;
    reload();
  }, [reloadToken]);

  useEffect(() => {
    if (!intervalServesRange(interval, range, providerKind)) {
      const next = sensibleInterval(range, providerKind);
      setInterval(next);
      localStorage.setItem('bar-interval', next);
    }
  }, [interval, range, providerKind]);

  const last = stock?.bars.at(-1);
  const previous = stock?.bars.at(-2);
  const priceChange = last && previous ? last.close - previous.close : undefined;
  const earningsResult = earnings?.key === `${symbol}:${mode}` ? earnings : undefined;
  const vixResult = vix?.key === mode ? vix : undefined;
  return (
    <main className="min-h-screen w-full px-4 pb-12 sm:px-6">
      {(workspaceError || connectionError) && <p role="alert" className="pt-3 text-sm text-amber-300">{workspaceError || connectionError}</p>}
      {workspace ? (
        <div className="grid gap-3 pt-3 md:grid-cols-[15rem_minmax(0,1fr)]">
          <Watchlists workspace={workspace} mode={mode} busy={busy} change={change} />
          <section className="min-w-0">
            <VixContext vix={vixResult?.data} error={vixResult?.error} mode={mode} reloadToken={refresh}
              onFetchingChange={fetching => fetching ? beginFetch() : endFetch()} />
            {stock?.fallbackFrom && (
              <p role="status" className="mb-3 text-sm text-amber-300">
                {stock.fallbackFrom} could not load prices. Showing {stock.source}.
              </p>
            )}
            {stock?.stale && <p role="status" className="mb-3 text-sm text-amber-300">Showing saved prices through {last ? formatChartTime(chartTime(last.date)) : ''}. Live refresh failed.</p>}
            {stock && result?.error && <p role="status" className="mb-2 text-xs text-amber-300">Price refresh failed. Showing the last loaded chart.</p>}
            {symbol ? (
              <div className="rounded-lg border border-[#2b363a] bg-[#121a1d] p-2 sm:p-3">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <ChartLine size={16} className="text-[#83ddb6]" aria-hidden="true" /> Price chart
                </h3>
                {stock ? (
                  <PriceChart key={key} bars={stock.bars} earnings={earningsResult?.history}
                    earningsError={earningsResult?.error} showEarnings={kind === 'stock'}
                    interval={interval} range={range} extendedHours={extendedHours}
                    onIntervalChange={changeInterval} onRangeChange={changeRange} onExtendedHoursChange={changeExtendedHours}
                    quote={{
                      name: workspace.selected?.name ?? symbol,
                      ticker: symbol,
                      source: stock.source,
                      time: last ? formatChartTime(chartTime(last.date)) : undefined,
                      price: last ? money.format(last.close) : undefined,
                      change: priceChange !== undefined && previous
                        ? `${changeFormat.format(priceChange)} (${percent.format(priceChange / previous.close)})`
                        : undefined,
                      changePositive: priceChange !== undefined ? priceChange >= 0 : undefined,
                      stats: [
                        { label: '52-week high', value: money.format(stock.high) },
                        { label: '52-week low', value: money.format(stock.low) },
                        { label: 'Average close', value: money.format(stock.average) },
                        { label: atrLabel, value: money.format(stock.atr14) },
                      ],
                    }} />
                ) : (
                  <>
                    <div className="mb-2">
                      <ChartIntervalControl interval={interval} range={range} onChange={changeInterval} />
                    </div>
                    <p className="grid min-h-56 place-items-center p-4 text-center text-sm text-[#a2b4aa]" role="status">
                      {result?.error ?? 'Loading prices…'}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <p className="grid min-h-56 place-items-center rounded-xl border border-[#25302b] p-4 text-center text-sm text-[#a2b4aa]" role="status">
                Open a search result or choose a symbol from a watchlist.
              </p>
            )}
            {stock && <ForecastPanel key={`${symbol}:${mode}`} symbol={symbol!} mode={mode} />}
          </section>
        </div>
      ) : (
        <>
          <div className="pt-3">
            <VixContext vix={vixResult?.data} error={vixResult?.error} mode={mode} reloadToken={refresh}
              onFetchingChange={fetching => fetching ? beginFetch() : endFetch()} />
          </div>
          {!workspaceError && <p role="status" className="pt-5 text-sm">Opening the local workspace…</p>}
        </>
      )}
    </main>
  );
}
