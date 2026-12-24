import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ChartNoAxesCombined, Grid2X2, Orbit, RefreshCw } from 'lucide-react';
import { marketMode, type MarketMode } from '../../../contracts/market-mode';
import './index.css';

const Stocks = lazy(() => import('./stocks/Stocks'));
const Rotation = lazy(() => import('./rotation/Rotation'));
const Sectors = lazy(() => import('./sectors/Sectors'));

const tabs = [
  { id: 'stocks', label: 'Stock Intelligence', icon: ChartNoAxesCombined },
  { id: 'rotation', label: 'Rotation Graphs', icon: Orbit },
  { id: 'sectors', label: 'Sector Dashboard', icon: Grid2X2 },
] as const;

function activePage() {
  return tabs.find(tab => '#' + tab.id === window.location.hash)?.id ?? 'stocks';
}

const autoCheckOptions = [
  { ms: 5_000, label: '5s' },
  { ms: 30_000, label: '30s' },
  { ms: 60_000, label: '1m' },
] as const;

function autoCheckMs(value: string | null) {
  const parsed = Number(value);
  return autoCheckOptions.some(option => option.ms === parsed) ? parsed : 30_000;
}

function App() {
  const [page, setPage] = useState(activePage);
  const [mode, setMode] = useState(() => marketMode(localStorage.getItem('market-mode')));
  const [autoCheck, setAutoCheck] = useState(() => autoCheckMs(localStorage.getItem('auto-check-ms')));
  const [reloadToken, setReloadToken] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [market, setMarket] = useState<{ source: string }>();
  const [error, setError] = useState('');
  const selectorMode = mode === 'market' && market?.source === 'Yahoo Finance' ? 'yahoo' : mode;

  useEffect(() => {
    const onNavigate = () => {
      setPage(activePage());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onNavigate);
    return () => window.removeEventListener('hashchange', onNavigate);
  }, []);

  useEffect(() => {
    fetch('/api/v1/market')
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(setMarket)
      .catch(() => setError('Could not connect to the local market server.'));
  }, []);

  function changeMode(value: MarketMode) {
    setMode(value);
    localStorage.setItem('market-mode', value);
  }

  function changeAutoCheck(value: string) {
    const next = autoCheckMs(value);
    setAutoCheck(next);
    localStorage.setItem('auto-check-ms', String(next));
  }

  return (
    <>
      <div className="sticky top-0 z-20 border-b border-[#2b3732] bg-[#101715]">
        <div className="flex w-full flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3 sm:px-6">
          <a href="#stocks" className="flex items-center gap-2.5 font-semibold text-[#e9f4ee]">
            <Activity size={19} className="text-[#83ddb6]" aria-hidden="true" />
            Stock Analyzer
          </a>
          <nav aria-label="Dashboards" className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto">
            {tabs.map(({ id, label, icon: Icon }) => (
              <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}
                className="flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm text-[#a2b4aa] hover:bg-[#202e28] hover:text-white aria-[current=page]:bg-[#24362f] aria-[current=page]:text-[#a4f0cd]">
                <Icon size={15} aria-hidden="true" /> {label}
              </a>
            ))}
          </nav>
          {page !== 'sectors' && <div className="ml-auto flex flex-wrap items-center gap-3">
            {page === 'stocks' && <>
              <label className="flex items-center gap-2 text-xs text-[#a2b4aa]">
                Auto-check
                <select className="rounded-md border border-[#36483f] bg-[#17231e] px-2 py-1.5 text-[#e9f4ee]"
                  value={autoCheck} onChange={event => changeAutoCheck(event.target.value)}
                  title="Checks the selected stock while this tab is visible. Provider prices are cached for one minute.">
                  {autoCheckOptions.map(option => <option key={option.ms} value={option.ms}>{option.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => setReloadToken(count => count + 1)} aria-label="Reload" aria-busy={fetching}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-[#36483f] bg-[#17231e] text-[#c6d6ce] hover:bg-[#24362f]">
                <RefreshCw size={16} aria-hidden="true" className={fetching ? 'animate-spin' : undefined} />
              </button>
            </>}
            <label className="flex items-center gap-2 text-xs text-[#a2b4aa]">
              Preferred data source
              <select className="rounded-md border border-[#36483f] bg-[#17231e] px-2 py-1.5 text-[#e9f4ee]"
                value={selectorMode} onChange={event => changeMode(marketMode(event.target.value))}>
                {market?.source !== 'Yahoo Finance' && <option value="market">{market?.source ?? 'Market data'}</option>}
                <option value="yahoo">Yahoo Finance</option>
                <option value="sample">Sample data</option>
              </select>
            </label>
          </div>}
        </div>
      </div>
      {mode === 'sample' && page !== 'sectors' && (
        <p role="status" className="border-b border-amber-200/20 bg-[#251e12] px-4 py-2 text-center text-xs text-amber-200">
          Sample mode · Synthetic market data for exploring the dashboard
        </p>
      )}
      <Suspense fallback={<p role="status" className="p-6 text-sm text-[#a2b4aa]">Loading dashboard…</p>}>
        {page === 'stocks' && <Stocks mode={mode} error={error} autoCheckMs={autoCheck} reloadToken={reloadToken} onFetchingChange={setFetching} />}
        {page === 'rotation' && <Rotation mode={mode} />}
        {page === 'sectors' && <Sectors />}
      </Suspense>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
