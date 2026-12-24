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
      <span tabIndex={0} title={text} aria-describedby={id}
        className="cursor-help border-b border-dotted border-[#4d635a] outline-none focus-visible:border-[#83ddb6]">
        {children}
      </span>
      <span id={id} role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-1 w-56 rounded-md border border-[#3b4a4d] bg-[#1e2a2e] p-2 text-xs font-normal text-[#becdce] shadow-lg group-hover:visible group-focus-within:visible">
        {text}
      </span>
    </span>
  );
}

function sparkline(history: VixData['history']) {
  const width = 220;
  const height = 44;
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
      <section aria-label="Daily VIX" className="mb-3 rounded-lg border border-[#25302b] bg-[#111714] px-3 py-2">
        <p role="status" className="text-xs text-[#a2b4aa]">Loading end-of-day VIX…</p>
      </section>
    );
  }
  if (!vix) {
    return (
      <section aria-label="Daily VIX" className="mb-3 rounded-lg border border-[#25302b] bg-[#111714] px-3 py-2">
        <h2 className="text-sm font-semibold">VIX</h2>
        <p role="status" className="mt-1 text-xs text-amber-300">{error}</p>
      </section>
    );
  }
  const risen = vix.change >= 0;
  const sample = vix.source === 'Sample data';
  return (
    <section aria-label="Daily VIX" className="mb-3 rounded-lg border border-[#25302b] bg-[#111714] px-3 py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 className="text-sm font-semibold">VIX</h2>
            <p className="flex flex-wrap items-baseline gap-x-1 text-xs text-[#a2b4aa]">
              <Tooltip id="vix-session" text={tooltips.close}>End of day</Tooltip>
              <span aria-hidden="true">·</span>
              <Tooltip id="vix-source" text={sample ? tooltips.sample : tooltips.cboe}>{vix.source}</Tooltip>
              <span aria-hidden="true">·</span>
              <Tooltip id="vix-date" text={tooltips.date}>{vix.asOf}</Tooltip>
            </p>
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-2 font-mono text-sm font-semibold text-[#dbe9e5]">
            <Tooltip id="vix-close" text={tooltips.close}>{closeFormat.format(vix.close)}</Tooltip>
            <span className={risen ? 'text-[#f38e85]' : 'text-[#83ddb6]'}>
              <Tooltip id="vix-change" text={tooltips.change}>
                {changeFormat.format(vix.change)} ({percent.format(vix.changePercent)})
              </Tooltip>
            </span>
          </p>
          {sample && <p className="mt-1 text-xs text-amber-200">{tooltips.sample}</p>}
          {vix.stale && <p role="status" className="mt-1 text-xs text-amber-300">Showing saved VIX through {vix.asOf}. Live refresh failed.</p>}
          {error && <p role="status" className="mt-1 text-xs text-amber-300">VIX refresh failed. Showing the last loaded close.</p>}
        </div>
        <Tooltip id="vix-history" text={tooltips.history}>
          <svg viewBox="0 0 220 44" className="h-11 w-52 text-[#83ddb6]" role="img" aria-label={`VIX history through ${vix.asOf}`}>
            <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={sparkline(vix.history)} />
          </svg>
        </Tooltip>
      </div>
      <ol className="mt-2 flex gap-3 overflow-x-auto pb-1 text-[11px] text-[#a2b4aa]" title={tooltips.history}>
        {vix.history.slice(-8).map(bar => (
          <li key={bar.date} className="shrink-0 font-mono">
            <span className="block">{bar.date}</span>
            <span className="text-[#e9f4ee]">{closeFormat.format(bar.close)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
