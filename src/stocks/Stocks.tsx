import { useEffect, useState } from 'react';
import { ArrowUpRight, ChartLine, RefreshCw } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MarketMode, PriceSource } from '../../market-mode';

type History = { date: string; close: number; ma7: number; atr14: number };
type Stock = PriceSource & { history: History[]; high: number; low: number; average: number; currency: string };
type Forecast = Partial<PriceSource> & { trend?: string; asOf?: string; error?: string };

const names: Record<string, string> = {
  AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', AMZN: 'Amazon', GOOGL: 'Alphabet',
  META: 'Meta Platforms', TSLA: 'Tesla', JPM: 'JPMorgan Chase', V: 'Visa',
  LLY: 'Eli Lilly', XOM: 'ExxonMobil', COST: 'Costco Wholesale',
};

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error);
  return payload;
}

export default function Stocks({ market, mode, error: connectionError }: {
  market?: { watchlist: string[] };
  mode: MarketMode;
  error: string;
}) {
  const [selected, setSelected] = useState<string>();
  const symbol = selected ?? market?.watchlist[0];
  const [loaded, setLoaded] = useState<{ request: string; stock: Stock }>();
  const [forecast, setForecast] = useState<Forecast>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [forecastAttempt, setForecastAttempt] = useState(0);
  const request = `${symbol}:${mode}:${refresh}`;
  const stock = loaded?.request === request ? loaded.stock : undefined;

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    setError('');
    getJson<Stock>('/api/stocks/' + symbol + '?mode=' + mode, controller.signal)
      .then(stock => {
        if (!controller.signal.aborted) setLoaded({ request, stock });
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [symbol, mode, request]);

  useEffect(() => {
    setForecast(undefined);
    if (!forecastAttempt || !symbol || !stock) return;
    const controller = new AbortController();
    getJson<Forecast>('/api/stocks/' + symbol + '/forecast?mode=' + mode, controller.signal)
      .then(forecast => {
        if (!controller.signal.aborted) setForecast(forecast);
      })
      .catch(error => {
        if (!controller.signal.aborted) setForecast({ error: error.message });
      });
    return () => controller.abort();
  }, [forecastAttempt, symbol, mode, stock]);

  const latest = stock?.history.at(-1);
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: stock?.currency ?? 'USD' });
  const formatPrice = (value: number | undefined) => value === undefined ? '—' : money.format(value);

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pb-12 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#25302b] py-6 sm:py-8">
        <div>
          <p className="mb-2 text-xs font-medium text-[#83ddb6]">U.S. equities · USD</p>
          <h1 className="text-3xl font-semibold tracking-tight text-[#e9f4ee]">Stock Intelligence</h1>
        </div>
        <button type="button" onClick={() => setRefresh(count => count + 1)}
          className="flex items-center gap-2 rounded-md border border-[#36483f] px-3 py-2 text-xs text-[#c6d6ce] hover:bg-[#24362f]">
          <RefreshCw size={14} aria-hidden="true" /> Reload
        </button>
      </header>

      <div className="grid gap-4 pt-5 md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="rounded-xl border border-[#25302b] bg-[#111714] p-3">
          <h2 className="px-2 pb-2 text-sm font-medium text-[#c6d6ce]">Watchlist</h2>
          <div className="grid grid-cols-2 gap-1 md:grid-cols-1">
            {market?.watchlist.map(item => {
              return <button key={item} type="button" aria-pressed={symbol === item}
                onClick={() => { setSelected(item); setForecastAttempt(0); }}
                className="flex min-w-0 items-center justify-between rounded-lg px-2 py-2 text-left text-[#a2b4aa] hover:bg-[#202e28] aria-pressed:bg-[#24362f] aria-pressed:text-[#a4f0cd]">
                <span className="min-w-0">
                  <span className="block truncate font-mono text-xs font-semibold">{item}</span>
                  <span className="block truncate text-xs">{names[item]}</span>
                </span>
                {symbol === item && <ArrowUpRight className="shrink-0" size={14} aria-hidden="true" />}
              </button>;
            })}
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{symbol && names[symbol]}</h2>
              <p className="text-xs text-[#a2b4aa]">{symbol}{stock && ' · ' + stock.source}</p>
            </div>
            <p className="font-mono text-xl text-[#a4f0cd]">{formatPrice(latest?.close)}</p>
          </div>
          {stock?.fallbackFrom && (
            <p role="status" className="mb-4 text-sm text-amber-300">
              Using {stock.source} as a fallback after {stock.fallbackFrom} could not load prices.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {[
              ['52-week high', stock?.high], ['52-week low', stock?.low],
              ['Average close', stock?.average], ['14-day ATR', latest?.atr14],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-[#25302b] bg-[#111714] p-3 sm:p-4">
                <p className="text-xs text-[#a2b4aa]">{label}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#e9f4ee] sm:text-base">
                  {formatPrice(typeof value === 'number' ? value : undefined)}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-[#25302b] bg-[#111714] p-3 sm:p-5">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <ChartLine size={16} className="text-[#83ddb6]" aria-hidden="true" /> Last 30 trading sessions
            </h3>
            {stock ? (
              <div className="h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stock.history} margin={{ left: 4, right: 18, top: 8 }}>
                    <CartesianGrid stroke="#25302b" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={date => date.slice(5)} stroke="#a2b4aa" tick={{ fontSize: 11 }} minTickGap={20} />
                    <YAxis domain={['auto', 'auto']} stroke="#a2b4aa" tick={{ fontSize: 11 }} width={72}
                      tickFormatter={value => money.format(value).replace(/\.00$/, '')} />
                    <Tooltip formatter={value => formatPrice(typeof value === 'number' ? value : undefined)}
                      contentStyle={{ background: '#17231e', borderColor: '#36483f', borderRadius: 8 }} />
                    <Line dot={false} type="monotone" dataKey="close" name="Close" stroke="#83ddb6" strokeWidth={2} />
                    <Line dot={false} type="monotone" dataKey="ma7" name="7-day moving average" stroke="#edbd7d" strokeDasharray="4 4" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="grid min-h-56 place-items-center p-4 text-center text-sm text-[#a2b4aa]" role="status">
                {connectionError || (error ? error + ' Try another data source.' : 'Loading daily prices…')}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#25302b] bg-[#111714] p-4">
            <div>
              <h3 className="text-sm font-semibold">Next-session forecast</h3>
              <p className="mt-1 text-xs text-[#a2b4aa]" role="status">
                {forecast?.error ?? (stock && forecast?.trend ? `${forecast.trend} · ${forecast.source} prices through ${forecast.asOf}${forecast.fallbackFrom ? ` · fallback from ${forecast.fallbackFrom}` : ''}`
                  : forecastAttempt ? 'Training XGBoost model…' : 'Experimental XGBoost model')}
              </p>
            </div>
            <button type="button" disabled={!stock || (forecastAttempt > 0 && !forecast)} onClick={() => setForecastAttempt(attempt => attempt + 1)}
              className="rounded-md bg-[#a4f0cd] px-3 py-2 text-xs font-semibold text-[#11251c] disabled:opacity-40">
              Run forecast
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
