import type { VixData } from '../../../../contracts/stock-contracts';

const closeFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const changeFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });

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
  const up = vix.change >= 0;
  return (
    <section aria-label="Daily VIX" className="mb-3 rounded-lg border border-[#25302b] bg-[#111714] px-3 py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 className="text-sm font-semibold">VIX</h2>
            <p className="text-xs text-[#a2b4aa]">
              End of day · {vix.source} · {vix.asOf}
            </p>
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-2 font-mono text-sm font-semibold text-[#dbe9e5]">
            {closeFormat.format(vix.close)}
            <span className={up ? 'text-[#f38e85]' : 'text-[#83ddb6]'}>
              {changeFormat.format(vix.change)} ({percent.format(vix.changePercent)})
            </span>
          </p>
          {vix.stale && <p role="status" className="mt-1 text-xs text-amber-300">Showing saved VIX through {vix.asOf}. Live refresh failed.</p>}
          {error && <p role="status" className="mt-1 text-xs text-amber-300">VIX refresh failed. Showing the last loaded close.</p>}
        </div>
        <svg viewBox="0 0 220 44" className="h-11 w-52 text-[#83ddb6]" role="img" aria-label={`VIX history through ${vix.asOf}`}>
          <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={sparkline(vix.history)} />
        </svg>
      </div>
      <ol className="mt-2 flex gap-3 overflow-x-auto pb-1 text-[11px] text-[#a2b4aa]">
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
