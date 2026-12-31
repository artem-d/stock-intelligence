import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { MarketMode } from '../../../../contracts/market-mode';
import type { StockData, VixData } from '../../../../contracts/api-contracts';
import {
  availableVixRanges, rangeStartDate, vixChartIntervals, vixChartRange, type ChartRange, type VixChartRange,
} from '../../../../contracts/chart';
import PriceChart from './PriceChart';
import { apiRequest, withMode } from './api-client';

const closeFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const changeFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });

const tooltips = {
  close: 'The VIX close from the latest completed session. This is an end-of-day value, not a live quote.',
  change: 'The latest close minus the previous session’s close, also shown as a percent of that previous close.',
  history: 'Recent daily VIX closes. The sparkline and dates show the latest sessions in that history.',
  date: 'The session date of the latest published close.',
  sample: 'Sample mode uses a synthetic VIX series for offline exploration. It is not Cboe data.',
  cboe: 'Live values come from Cboe’s public daily VIX history.',
  chart: 'Cboe publishes VIX as end-of-day bars. The chart uses the daily interval and the ranges that history covers.',
} as const;

function Tooltip({ id, text, children }: { id: string; text: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex max-w-full">
      <span tabIndex={0} aria-describedby={id}
        className="cursor-help border-b border-dotted border-[#4d635a] outline-none focus-visible:border-[#83ddb6]">
        {children}
      </span>
      <span id={id} role="tooltip"
        className="pointer-events-none invisible absolute top-full left-0 z-30 mt-1 w-56 rounded-md border border-[#3b4a4d] bg-[#1e2a2e] p-2 text-xs font-normal text-[#becdce] shadow-lg group-hover:visible group-focus-within:visible">
        {text}
      </span>
    </span>
  );
}

function sparkline(history: VixData['history']) {
  const width = 96;
  const height = 22;
  const closes = history.map(bar => bar.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  return history.map((bar, index) => {
    const x = history.length === 1 ? width / 2 : (index / (history.length - 1)) * width;
    const y = height - ((bar.close - min) / span) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function chartBars(history: VixData['history']): StockData['bars'] {
  return history.map(bar => ({ ...bar, volume: null }));
}

function coversHeld(range: ChartRange, heldRange?: ChartRange) {
  if (!heldRange) return false;
  if (range === 'MAX') return heldRange === 'MAX';
  if (heldRange === 'MAX') return true;
  const end = new Date();
  return rangeStartDate(heldRange, end) <= rangeStartDate(range, end);
}

export default function VixContext({ vix, error, mode, reloadToken, onFetchingChange }: {
  vix?: VixData; error?: string; mode: MarketMode; reloadToken: number;
  onFetchingChange: (fetching: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [range, setRange] = useState<VixChartRange>(() => vixChartRange(localStorage.getItem('vix-chart-range')));
  const [chart, setChart] = useState<{ key: string; data?: VixData; error?: string }>();
  const held = useRef<{ mode: MarketMode; reloadToken: number; data: VixData; range: ChartRange }>(undefined);
  const fetchingChange = useRef(onFetchingChange);
  fetchingChange.current = onFetchingChange;
  const ranges = vix ? availableVixRanges(vix.historyStart, vix.asOf) : [];
  const selectedRange = ranges.includes(range) ? range : (ranges.includes('3M') ? '3M' : ranges.at(-1) ?? '3M');

  useEffect(() => {
    if (!ranges.length || ranges.includes(range)) return;
    const next = ranges.includes('3M') ? '3M' : ranges.at(-1)!;
    setRange(next);
    localStorage.setItem('vix-chart-range', next);
  }, [range, ranges]);

  useEffect(() => {
    if (!expanded || !vix) return;
    const controller = new AbortController();
    const key = `${mode}:${selectedRange}:${reloadToken}`;
    const cached = held.current;
    if (cached && cached.mode === mode && cached.reloadToken === reloadToken
      && coversHeld(selectedRange, cached.range)) {
      setChart({ key, data: cached.data });
      return;
    }
    let counted = true;
    fetchingChange.current(true);
    apiRequest<VixData>(withMode('/vix', mode, '1d', selectedRange), { signal: controller.signal, cache: 'no-cache' })
      .then(data => {
        if (controller.signal.aborted) return;
        held.current = { mode, reloadToken, data, range: selectedRange };
        setChart({ key, data });
      })
      .catch(loadError => {
        if (!controller.signal.aborted) {
          setChart(current => ({
            key, data: current?.data ?? (held.current?.mode === mode ? held.current.data : undefined),
            error: (loadError as Error).message,
          }));
        }
      })
      .finally(() => {
        if (!counted) return;
        counted = false;
        fetchingChange.current(false);
      });
    return () => {
      controller.abort();
      if (!counted) return;
      counted = false;
      fetchingChange.current(false);
    };
  }, [expanded, mode, reloadToken, selectedRange, vix]);

  function changeRange(next: ChartRange) {
    const selected = vixChartRange(next);
    setRange(selected);
    localStorage.setItem('vix-chart-range', selected);
  }

  const chartResult = chart?.key === `${mode}:${selectedRange}:${reloadToken}` ? chart : undefined;
  const chartData = chartResult?.data ?? (held.current?.mode === mode ? held.current.data : undefined);
  const bars = useMemo(() => chartData ? chartBars(chartData.history) : [], [chartData]);

  if (!vix && !error) {
    return (
      <section aria-label="Daily VIX" className="mb-2 inline-flex max-w-full rounded-md border border-[#25302b] bg-[#111714] px-2.5 py-1.5">
        <p role="status" className="text-xs text-[#a2b4aa]">Loading end-of-day VIX…</p>
      </section>
    );
  }
  if (!vix) {
    return (
      <section aria-label="Daily VIX" className="mb-2 inline-flex max-w-full flex-col rounded-md border border-[#25302b] bg-[#111714] px-2.5 py-1.5">
        <h2 className="text-xs font-semibold">VIX</h2>
        <p role="status" className="mt-0.5 text-xs text-amber-300">{error}</p>
      </section>
    );
  }
  const risen = vix.change >= 0;
  const sample = vix.source === 'Sample data';
  const history = vix.history.slice(-8);
  return (
    <section aria-label="Daily VIX" className={`mb-2 max-w-full rounded-md border border-[#25302b] bg-[#111714] px-2.5 py-1.5 ${expanded ? 'w-full' : 'inline-flex flex-col'}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="text-xs font-semibold">VIX</h2>
        <p className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-xs font-semibold text-[#dbe9e5]">
          <Tooltip id="vix-close" text={tooltips.close}>{closeFormat.format(vix.close)}</Tooltip>
          <span className={risen ? 'text-[#f38e85]' : 'text-[#83ddb6]'}>
            <Tooltip id="vix-change" text={tooltips.change}>
              {changeFormat.format(vix.change)} ({percent.format(vix.changePercent)})
            </Tooltip>
          </span>
        </p>
        <p className="flex flex-wrap items-baseline gap-x-1 text-[11px] text-[#a2b4aa]">
          <Tooltip id="vix-source" text={sample ? tooltips.sample : tooltips.cboe}>{vix.source}</Tooltip>
          <span aria-hidden="true">·</span>
          <Tooltip id="vix-date" text={tooltips.date}>{vix.asOf}</Tooltip>
        </p>
        <Tooltip id="vix-history" text={tooltips.history}>
          <span className="inline-flex items-center gap-2">
            <svg viewBox="0 0 96 22" className="h-5 w-24 text-[#83ddb6]" role="img" aria-label={`VIX history through ${vix.asOf}`}>
              <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={sparkline(vix.history)} />
            </svg>
            <ol className="flex gap-2 overflow-x-auto text-[10px] text-[#a2b4aa]">
              {history.map(bar => (
                <li key={bar.date} className="shrink-0 font-mono">
                  <span className="block leading-none">{bar.date.slice(5)}</span>
                  <span className="text-[#e9f4ee]">{closeFormat.format(bar.close)}</span>
                </li>
              ))}
            </ol>
          </span>
        </Tooltip>
        <button type="button" aria-expanded={expanded} aria-controls="vix-chart"
          onClick={() => setExpanded(open => !open)}
          className="ml-auto inline-flex items-center gap-1 rounded border border-[#354247] px-2 py-1 text-xs text-[#c6d6ce] hover:bg-[#28363a]">
          {expanded ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>
      {sample && <p className="mt-1 text-[11px] text-amber-200">{tooltips.sample}</p>}
      {vix.stale && <p role="status" className="mt-1 text-[11px] text-amber-300">Showing saved VIX through {vix.asOf}. Live refresh failed.</p>}
      {error && <p role="status" className="mt-1 text-[11px] text-amber-300">VIX refresh failed. Showing the last loaded close.</p>}
      {expanded && (
        <div id="vix-chart" className="mt-2 rounded-lg border border-[#2b363a] bg-[#121a1d] p-2 sm:p-3">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">VIX chart</h3>
            <p className="font-mono text-sm font-semibold text-[#dbe9e5]">
              {closeFormat.format(vix.close)}
              <span className={`ml-2 ${risen ? 'text-[#f38e85]' : 'text-[#83ddb6]'}`}>
                {changeFormat.format(vix.change)} ({percent.format(vix.changePercent)})
              </span>
            </p>
          </div>
          <p className="mb-2 text-[11px] text-[#a2b4aa]">
            <Tooltip id="vix-chart-limit" text={tooltips.chart}>End-of-day daily bars from {vix.source}</Tooltip>
          </p>
          {chartData ? (
            <PriceChart bars={bars} showEarnings={false}
              interval="1d" range={selectedRange} extendedHours={false}
              onIntervalChange={() => undefined} onRangeChange={changeRange} onExtendedHoursChange={() => undefined}
              ranges={ranges} intervals={vixChartIntervals} showExtendedHours={false} minBarSpacing={0.02}
              quote={{
                name: 'Cboe Volatility Index',
                ticker: 'VIX',
                source: chartData.source,
                time: chartData.asOf,
                price: closeFormat.format(chartData.close),
                change: `${changeFormat.format(chartData.change)} (${percent.format(chartData.changePercent)})`,
                changePositive: chartData.change < 0,
              }} />
          ) : (
            <p className="grid min-h-56 place-items-center p-4 text-center text-sm text-[#a2b4aa]" role="status">
              {chartResult?.error ?? 'Loading VIX history…'}
            </p>
          )}
          {chartData && chartResult?.error && (
            <p role="status" className="mt-2 text-xs text-amber-300">VIX chart refresh failed. Showing the last loaded history.</p>
          )}
        </div>
      )}
    </section>
  );
}
