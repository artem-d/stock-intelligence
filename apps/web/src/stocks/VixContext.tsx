import type { ReactNode } from 'react';
import type { VixData } from '../../../../contracts/api-contracts';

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

export default function VixContext({ vix, error }: { vix?: VixData; error?: string }) {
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
    <section aria-label="Daily VIX" className="mb-2 inline-flex max-w-full flex-col rounded-md border border-[#25302b] bg-[#111714] px-2.5 py-1.5">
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
      </div>
      {sample && <p className="mt-1 text-[11px] text-amber-200">{tooltips.sample}</p>}
      {vix.stale && <p role="status" className="mt-1 text-[11px] text-amber-300">Showing saved VIX through {vix.asOf}. Live refresh failed.</p>}
      {error && <p role="status" className="mt-1 text-[11px] text-amber-300">VIX refresh failed. Showing the last loaded close.</p>}
    </section>
  );
}
