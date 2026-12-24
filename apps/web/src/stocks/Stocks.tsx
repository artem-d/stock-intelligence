import { useEffect, useRef, useState } from 'react';
import { ChartLine, RefreshCw } from 'lucide-react';
import { barInterval, type BarInterval, type MarketMode } from '../../../../contracts/market-mode';
import type { Earnings, Forecast, StockData, VixData, Workspace, WorkspaceChange } from '../../../../contracts/stock-contracts';
import PriceChart, { ChartIntervalControl } from './PriceChart';
import VixContext from './VixContext';
import Watchlists from './Watchlists';
import { chartTime, formatChartTime } from './chart-time';
import { stockRequest, withMode } from './stock-client';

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
      setForecast(await stockRequest<Forecast>(withMode(`/stocks/${encodeURIComponent(symbol)}/forecast`, mode), { signal: controller.signal }));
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
const refreshInterval = 30_000;
const atrLabels: Record<BarInterval, string> = {
  '15m': '14-bar ATR', '1h': '14-hour ATR', '1d': '14-day ATR', '1w': '14-week ATR', '1m': '14-month ATR',
};

function sameBars(previous: StockData['bars'], next: StockData['bars']) {
  return previous.length === next.length && previous.every((bar, index) => {
    const other = next[index];
    return bar.date === other.date && bar.open === other.open && bar.close === other.close
      && bar.high === other.high && bar.low === other.low && bar.volume === other.volume;
  });
}

export default function Stocks({ mode, error: connectionError }: { mode: MarketMode; error: string }) {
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
  const reloadPrices = useRef<() => void>(null);
  const symbol = workspace?.selected?.symbol;
  const kind = workspace?.selected?.kind;
  const key = `${symbol}:${mode}:${interval}`;
  const atrLabel = atrLabels[interval];
  const result = loaded?.key === key ? loaded : undefined;
  const stock = result?.stock;

  useEffect(() => {
    const controller = new AbortController();
    const revision = workspaceRevision.current;
    stockRequest<Workspace>('/api/v1/workspace', { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted && revision === workspaceRevision.current) setWorkspace(next); })
      .catch(error => { if (!controller.signal.aborted && revision === workspaceRevision.current) setWorkspaceError(error.message); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    let pending = false;
    let lastCheck = 0;
    async function load() {
      if (pending) return;
      pending = true;
      lastCheck = Date.now();
      try {
        const next = await stockRequest<StockData>(withMode('/stocks/' + encodeURIComponent(symbol!), mode, interval), {
          signal: controller.signal, cache: 'no-cache',
        });
        if (!controller.signal.aborted) {
          setLoaded(current => {
            const prior = current?.key === key ? current.stock : undefined;
            return { key, stock: prior && sameBars(prior.bars, next.bars) ? { ...next, bars: prior.bars } : next };
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoaded(current => ({ key, stock: current?.key === key ? current.stock : undefined, error: (error as Error).message }));
        }
      } finally {
        pending = false;
      }
    }
    const poll = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const resume = () => {
      if (Date.now() - lastCheck >= refreshInterval) poll();
    };
    const timer = window.setInterval(poll, refreshInterval);
    document.addEventListener('visibilitychange', resume);
    reloadPrices.current = load;
    poll();
    return () => {
      controller.abort();
      reloadPrices.current = null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [key, mode, interval, symbol]);

  useEffect(() => {
    const controller = new AbortController();
    stockRequest<VixData>(withMode('/vix', mode), { signal: controller.signal, cache: 'no-cache' })
      .then(data => { if (!controller.signal.aborted) setVix({ key: mode, data }); })
      .catch(error => {
        if (!controller.signal.aborted) {
          setVix(current => ({ key: mode, data: current?.key === mode ? current.data : undefined, error: error.message }));
        }
      });
    return () => controller.abort();
  }, [mode, refresh]);

  useEffect(() => {
    if (!symbol || kind !== 'stock') return;
    const controller = new AbortController();
    const earningsKey = `${symbol}:${mode}`;
    stockRequest<Earnings>(withMode('/stocks/' + encodeURIComponent(symbol) + '/earnings', mode), { signal: controller.signal })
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
      const next = await stockRequest<Workspace>(withMode('/workspace', mode), {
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
    setInterval(next);
    localStorage.setItem('bar-interval', next);
  }

  const last = stock?.bars.at(-1);
  const previous = stock?.bars.at(-2);
  const priceChange = last && previous ? last.close - previous.close : undefined;
  const earningsResult = earnings?.key === `${symbol}:${mode}` ? earnings : undefined;
  const vixResult = vix?.key === mode ? vix : undefined;
  return (
    <main className="min-h-screen w-full px-4 pb-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-end gap-2 border-b border-[#25302b] py-2.5">
        {symbol && <span className="text-xs text-[#a2b4aa]" title="Checks the selected stock every 30 seconds while this tab is visible. Provider prices are cached for one minute.">Auto-check · 30s</span>}
        <button type="button" onClick={() => { setWorkspaceError(''); setRefresh(count => count + 1); reloadPrices.current?.(); }} disabled={busy}
          className="flex items-center gap-1.5 rounded-md border border-[#36483f] px-2 py-1 text-xs text-[#c6d6ce] hover:bg-[#24362f]">
          <RefreshCw size={12} aria-hidden="true" /> Reload
        </button>
      </div>
      {(workspaceError || connectionError) && <p role="alert" className="mt-4 text-sm text-amber-300">{workspaceError || connectionError}</p>}
      <div className="pt-3">
        <VixContext vix={vixResult?.data} error={vixResult?.error} />
      </div>
      {workspace ? (
        <div className="grid gap-3 pt-3 md:grid-cols-[15rem_minmax(0,1fr)]">
          <Watchlists workspace={workspace} mode={mode} busy={busy} change={change} />
          <section className="min-w-0">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h2 className="text-base font-semibold">{workspace.selected?.name ?? 'Choose a stock or ETF'}</h2>
                <p className="text-xs text-[#a2b4aa]">{symbol}{stock && ' · ' + stock.source}{last && ' · ' + formatChartTime(chartTime(last.date))}</p>
              </div>
              {last && <p className="flex items-baseline gap-2 font-mono text-sm font-semibold text-[#dbe9e5]">
                {money.format(last.close)}
                {priceChange !== undefined && previous && <span className={priceChange >= 0 ? 'text-[#83ddb6]' : 'text-[#f38e85]'}>
                  {changeFormat.format(priceChange)} ({percent.format(priceChange / previous.close)})
                </span>}
              </p>}
            </div>
            {stock?.fallbackFrom && (
              <p role="status" className="mb-3 text-sm text-amber-300">
                {stock.fallbackFrom} could not load prices. Showing {stock.source}.
              </p>
            )}
            {stock?.stale && <p role="status" className="mb-3 text-sm text-amber-300">Showing saved prices through {last ? formatChartTime(chartTime(last.date)) : ''}. Live refresh failed.</p>}
            {stock && result?.error && <p role="status" className="mb-2 text-xs text-amber-300">Price refresh failed. Showing the last loaded chart.</p>}
            {stock && (
              <dl className="mb-2 flex flex-wrap gap-x-5 gap-y-1 rounded-md border border-[#25302b] bg-[#111714] px-3 py-1.5 text-xs">
                {[
                  ['52-week high', stock.high], ['52-week low', stock.low],
                  ['Average close', stock.average], [atrLabel, stock.atr14],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline gap-1.5">
                    <dt className="text-[#a2b4aa]">{label}</dt>
                    <dd className="font-mono font-semibold text-[#e9f4ee]">{money.format(Number(value))}</dd>
                  </div>
                ))}
              </dl>
            )}
            {symbol ? (
              <div className="rounded-lg border border-[#2b363a] bg-[#121a1d] p-2 sm:p-3">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <ChartLine size={16} className="text-[#83ddb6]" aria-hidden="true" /> Price chart
                </h3>
                {stock ? (
                  <PriceChart key={key} bars={stock.bars} earnings={earningsResult?.history}
                    earningsError={earningsResult?.error} showEarnings={kind === 'stock'}
                    interval={interval} onIntervalChange={changeInterval} />
                ) : (
                  <>
                    <div className="mb-2">
                      <ChartIntervalControl interval={interval} onChange={changeInterval} />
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
      ) : !workspaceError && <p role="status" className="pt-5 text-sm">Opening the local workspace…</p>}
    </main>
  );
}
