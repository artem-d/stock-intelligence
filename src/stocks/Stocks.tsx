import { useEffect, useRef, useState } from 'react';
import { ChartLine, RefreshCw } from 'lucide-react';
import type { MarketMode } from '../../market-mode';
import type { Forecast, StockData, Workspace, WorkspaceChange } from '../../shared/stock-contracts';
import PriceChart from './PriceChart';
import Watchlists from './Watchlists';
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

export default function Stocks({ mode, error: connectionError }: { mode: MarketMode; error: string }) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [workspaceError, setWorkspaceError] = useState('');
  const saving = useRef(false);
  const workspaceRevision = useRef(0);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<{ key: string; stock?: StockData; error?: string }>();
  const [refresh, setRefresh] = useState(0);
  const symbol = workspace?.selected?.symbol;
  const key = `${symbol}:${mode}:${refresh}`;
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
    stockRequest<StockData>(withMode('/stocks/' + encodeURIComponent(symbol), mode), { signal: controller.signal })
      .then(stock => { if (!controller.signal.aborted) setLoaded({ key, stock }); })
      .catch(error => { if (!controller.signal.aborted) setLoaded({ key, error: error.message }); });
    return () => controller.abort();
  }, [key, mode, symbol]);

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

  const last = stock?.bars.at(-1);
  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pb-12 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#25302b] py-6 sm:py-8">
        <div>
          <p className="mb-2 text-xs font-medium text-[#83ddb6]">U.S. equities · USD</p>
          <h1 className="text-3xl font-semibold text-[#e9f4ee]">Stock Intelligence</h1>
        </div>
        <button type="button" onClick={() => { setWorkspaceError(''); setRefresh(count => count + 1); }} disabled={busy}
          className="flex items-center gap-2 rounded-md border border-[#36483f] px-3 py-2 text-xs text-[#c6d6ce] hover:bg-[#24362f]">
          <RefreshCw size={14} aria-hidden="true" /> Reload
        </button>
      </header>
      {(workspaceError || connectionError) && <p role="alert" className="mt-4 text-sm text-amber-300">{workspaceError || connectionError}</p>}
      {workspace ? (
        <div className="grid gap-4 pt-5 md:grid-cols-[16rem_minmax(0,1fr)]">
          <Watchlists workspace={workspace} mode={mode} busy={busy} change={change} />
          <section className="min-w-0">
            <div className="mb-4 flex items-end justify-between gap-2">
              <div>
                <h2 className="text-xl font-semibold">{workspace.selected?.name ?? 'Choose a stock or ETF'}</h2>
                <p className="text-xs text-[#a2b4aa]">{symbol}{stock && ' · ' + stock.source}{last && ' · ' + last.date}</p>
              </div>
              {last && <p className="font-mono text-xl text-[#a4f0cd]">{money.format(last.close)}</p>}
            </div>
            {stock?.fallbackFrom && (
              <p role="status" className="mb-3 text-sm text-amber-300">
                {stock.fallbackFrom} could not load prices. Showing {stock.source}.
              </p>
            )}
            {stock?.stale && <p role="status" className="mb-3 text-sm text-amber-300">Showing saved prices through {last?.date}. Live refresh failed.</p>}
            {stock ? (
              <>
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                  {[
                    ['52-week high', stock.high], ['52-week low', stock.low],
                    ['Average close', stock.average], ['14-day ATR', stock.atr14],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-[#25302b] bg-[#111714] p-3">
                      <p className="text-xs text-[#a2b4aa]">{label}</p>
                      <p className="font-semibold text-[#e9f4ee]">{money.format(Number(value))}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-xl border border-[#25302b] bg-[#111714] p-3 sm:p-5">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <ChartLine size={16} className="text-[#83ddb6]" aria-hidden="true" /> Daily prices
                  </h3>
                  <PriceChart key={symbol} bars={stock.bars} />
                </div>
                <ForecastPanel key={`${symbol}:${mode}`} symbol={symbol!} mode={mode} />
              </>
            ) : (
              <p className="grid min-h-56 place-items-center rounded-xl border border-[#25302b] p-4 text-center text-sm text-[#a2b4aa]" role="status">
                {symbol ? result?.error ?? 'Loading daily prices…' : 'Open a search result or choose a symbol from a watchlist.'}
              </p>
            )}
          </section>
        </div>
      ) : !workspaceError && <p role="status" className="pt-5 text-sm">Opening the local workspace…</p>}
    </main>
  );
}
