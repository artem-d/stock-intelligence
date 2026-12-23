import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { MarketMode } from '../../../../contracts/market-mode';
import type { Instrument, Workspace, WorkspaceChange } from '../../../../contracts/stock-contracts';
import { stockRequest, withMode } from './stock-client';

const control = 'rounded-md border border-[#36483f] px-2.5 py-1 text-xs text-[#c6d6ce] hover:bg-[#24362f] disabled:opacity-40';
const field = 'min-w-0 rounded-md border border-[#36483f] bg-[#17231e] px-2.5 py-1.5 text-sm text-[#e9f4ee]';

export default function Watchlists({ workspace, mode, busy, change }: {
  workspace: Workspace;
  mode: MarketMode;
  busy: boolean;
  change: (action: WorkspaceChange) => Promise<boolean>;
}) {
  const { activeId, lists, selected } = workspace;
  const active = lists.find(list => list.id === activeId);
  const [edit, setEdit] = useState<'create' | 'rename' | 'delete'>();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<number>();
  const [result, setResult] = useState<{ key: string; instruments: Instrument[]; limited?: boolean; error?: string }>();
  const term = query.trim();
  const key = mode + ':' + term;
  const matches = result?.key === key ? result : undefined;
  const targetList = lists.find(list => list.id === target) ?? active ?? lists[0];

  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      stockRequest<{ instruments: Instrument[]; limited?: boolean }>(
        withMode('/instruments?q=' + encodeURIComponent(term), mode), { signal: controller.signal },
      ).then(data => setResult({ key, ...data })).catch(error => {
        if (!controller.signal.aborted) setResult({ key, instruments: [], error: error.message });
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, mode, term]);

  async function submitEdit() {
    if (!edit) return;
    const action = edit === 'create' ? { action: edit, name } as const
      : active && (edit === 'rename' ? { action: edit, id: active.id, name } : { action: edit, id: active.id }) as WorkspaceChange;
    if (action && await change(action)) setEdit(undefined);
  }

  return (
    <aside className="self-start rounded-xl border border-[#25302b] bg-[#111714] p-3">
      <label className="block text-sm font-semibold" htmlFor="stock-search">Find a stock or ETF</label>
      <input id="stock-search" className={field + ' mt-2 w-full'} placeholder="Ticker or company name" maxLength={80}
        value={query} onChange={event => setQuery(event.target.value)} />
      {term && (
        <div className="mt-2 border-b border-[#25302b] pb-3">
          <p role="status" className="mb-2 text-xs text-[#a2b4aa]">
            {matches?.error || (matches?.limited ? 'Showing saved symbols while live search is unavailable.'
              : !matches ? 'Searching…' : matches.instruments.length === 0 ? 'No matching symbols.' : '')}
          </p>
          {matches && matches.instruments.length > 0 && (
            <>
              {lists.length > 1 && (
                <label className="flex items-center gap-1 text-xs">
                  Add to
                  <select className={field + ' flex-1'} value={targetList?.id ?? ''} onChange={event => setTarget(Number(event.target.value))}>
                    {lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
                  </select>
                </label>
              )}
              <ul className="mt-2 max-h-56 overflow-auto">
                {matches.instruments.map(item => (
                  <li key={item.symbol} className="flex items-center gap-1">
                    <button type="button" className="min-w-0 flex-1 rounded px-2 py-1 text-left text-xs hover:bg-[#24362f]"
                      disabled={busy} onClick={async () => {
                        if (await change({ action: 'open', symbol: item.symbol })) setQuery('');
                      }}>
                      <span className="block font-mono font-semibold">{item.symbol}</span>
                      <span className="block truncate text-[#a2b4aa]">{item.name}</span>
                    </button>
                    {targetList && (
                      <button type="button" className={control}
                        aria-label={`Add ${item.symbol} to ${targetList.name}`}
                        disabled={busy || targetList.instruments.some(saved => saved.symbol === item.symbol)}
                        onClick={() => void change({ action: 'add', id: targetList.id, symbol: item.symbol })}><Plus size={14} /></button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-2">
        <label htmlFor="active-watchlist" className="text-sm font-semibold">Watchlists</label>
        <button type="button" className={control} disabled={busy} onClick={() => { setName(''); setEdit('create'); }}>New list</button>
      </div>
      {active && (
        <div className="mt-2 flex flex-wrap gap-1">
          <select id="active-watchlist" className={field + ' w-full'} value={active.id} disabled={busy}
            onChange={event => { setEdit(undefined); setTarget(undefined); void change({ action: 'switch', id: Number(event.target.value) }); }}>
            {lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
          </select>
          <button type="button" className={control} disabled={busy}
            onClick={() => { setName(active.name); setEdit('rename'); }}>Rename</button>
          <button type="button" className={control} disabled={busy} onClick={() => setEdit('delete')}>Delete list</button>
        </div>
      )}
      {edit && (
        <form className="mt-2 grid gap-2" onSubmit={event => { event.preventDefault(); void submitEdit(); }}>
          {edit === 'delete' ? <p className="text-xs text-[#a2b4aa]">Delete “{active?.name}”?</p> : (
            <label className="grid gap-1 text-xs">
              Watchlist name
              <input className={field + ' w-full'} required maxLength={60} autoFocus value={name}
                onChange={event => setName(event.target.value)} />
            </label>
          )}
          <div className="flex gap-2">
            <button type="submit" className={control} disabled={busy || (edit !== 'delete' && !name.trim())}>
              {edit === 'delete' ? 'Confirm delete' : edit === 'create' ? 'Create' : 'Save'}
            </button>
            <button type="button" className={control} onClick={() => setEdit(undefined)}>Cancel</button>
          </div>
        </form>
      )}
      {active?.instruments.length ? (
        <ul className="mt-3">
          {active.instruments.map(item => (
            <li key={item.symbol} className="flex items-center gap-1">
              <button type="button" disabled={busy} aria-pressed={selected?.symbol === item.symbol}
                className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[#24362f] aria-pressed:bg-[#24362f] aria-pressed:text-[#a4f0cd]"
                onClick={() => void change({ action: 'open', symbol: item.symbol })}>
                <span className="block font-mono font-semibold">{item.symbol}</span>
                <span className="block truncate text-[#a2b4aa]">{item.name}</span>
              </button>
              <button type="button" className={control} disabled={busy}
                aria-label={`Remove ${item.symbol} from ${active.name}`}
                onClick={() => void change({ action: 'remove', id: active.id, symbol: item.symbol })}><X size={13} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-xs text-[#a2b4aa]">{active ? 'Search for symbols to add to this list.' : 'Create a watchlist to save symbols.'}</p>}
    </aside>
  );
}
