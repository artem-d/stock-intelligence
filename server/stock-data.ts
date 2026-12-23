import type { LiveProvider, MarketMode, PriceSource } from '../market-mode';
import { symbolSchema, type Instrument } from '../shared/stock-contracts';
import { providerBars, sampleBars, sourceName, usMarketMic, yahoo, type Bar } from './market';
import { StockStore, type Listing } from './stock-store';

const freshness = 15 * 60_000;
const publicListing = ({ symbol, name, kind }: Listing): Instrument => ({ symbol, name, kind });

export class StockDataService {
  private searches = new Map<string, { expires: number; listings: Promise<Listing[]> }>();
  private pendingPrices = new Map<string, Promise<PriceSource & { bars: Bar[]; stale?: true }>>();

  constructor(private store: StockStore, private hasTwelveData: boolean) {}

  private lookup(query: string): Promise<Listing[]> {
    const key = query.toUpperCase();
    const cached = this.searches.get(key);
    if (cached && cached.expires > Date.now()) return cached.listings;
    if (this.searches.size >= 100) this.searches.delete(this.searches.keys().next().value!);
    const lookupQuery = /^[A-Z]+\.[A-Z]$/.test(key) ? key.replace('.', '-') : query;
    const listings = yahoo.search(lookupQuery, { quotesCount: 20, newsCount: 0 }, {
      fetchOptions: { signal: AbortSignal.timeout(8000) },
    }).then(result => result.quotes.flatMap((quote): Listing[] => {
      if (!quote.isYahooFinance || (quote.quoteType !== 'EQUITY' && quote.quoteType !== 'ETF')) return [];
      const mic = usMarketMic(quote.exchange);
      if (!mic) return [];
      const symbol = quote.symbol.replace(/^([A-Z]+)-([A-Z])$/, '$1.$2');
      if (!symbolSchema.safeParse(symbol).success) return [];
      return [{
        symbol, name: quote.longname || quote.shortname || symbol,
        kind: quote.quoteType === 'ETF' ? 'etf' : 'stock',
        yahoo: quote.symbol, twelve: symbol, mic,
      }];
    })).catch(() => {
      this.searches.delete(key);
      throw new Error('Yahoo Finance search is temporarily unavailable.');
    });
    this.searches.set(key, { expires: Date.now() + freshness, listings });
    return listings;
  }

  async search(query: string, mode: MarketMode) {
    const local = this.store.findListings(query);
    if (mode === 'sample') return { instruments: local };
    try {
      const remote = await this.lookup(query);
      const unique = new Map(remote.map(listing => [listing.symbol, publicListing(listing)]));
      for (const item of local) if (!unique.has(item.symbol)) unique.set(item.symbol, item);
      const exact = query.toUpperCase().replace(/^([A-Z]+)-([A-Z])$/, '$1.$2');
      const results = [...unique.values()].sort((a, b) => Number(b.symbol === exact) - Number(a.symbol === exact));
      return { instruments: results.slice(0, 15) };
    } catch {
      return { instruments: local, limited: true };
    }
  }

  async resolve(symbol: string, mode: MarketMode) {
    const canonical = symbol.replace(/^([A-Z]+)-([A-Z])$/, '$1.$2');
    const local = this.store.listing(canonical);
    if (local || mode === 'sample') return local;
    return (await this.lookup(canonical)).find(item => item.symbol === canonical);
  }

  prices(listing: Listing, mode: MarketMode): Promise<PriceSource & { bars: Bar[]; stale?: true }> {
    if (mode === 'sample') return Promise.resolve({ source: 'Sample data', bars: sampleBars(listing.symbol, '1day', true) });
    const key = JSON.stringify([listing.symbol, mode]);
    const request = this.pendingPrices.get(key);
    if (request) return request;
    const work = this.loadPrices(listing, mode).finally(() => this.pendingPrices.delete(key));
    this.pendingPrices.set(key, work);
    return work;
  }

  private async loadPrices(listing: Listing, mode: MarketMode): Promise<PriceSource & { bars: Bar[]; stale?: true }> {
    const primary = mode === 'yahoo' ? 'Yahoo Finance' : sourceName();
    const backup: LiveProvider = primary === 'Yahoo Finance' ? 'Twelve Data' : 'Yahoo Finance';
    const providers: LiveProvider[] = this.hasTwelveData ? [primary, backup] : [primary];
    const sourceFields = (source: LiveProvider): PriceSource =>
      source === primary ? { source } : { source, fallbackFrom: primary };

    for (const source of providers) {
      const saved = this.store.cachedBars(listing.symbol, source);
      if (saved?.bars.length && Date.now() - saved.fetchedAt < freshness) {
        return { ...sourceFields(source), bars: saved.bars };
      }
      let bars;
      try {
        const ticker = source === 'Yahoo Finance' ? listing.yahoo : listing.twelve;
        bars = await providerBars(source, ticker, '1day', true, listing.mic);
      } catch {
        continue;
      }
      const persisted = this.store.saveBars(listing, source, bars);
      if (persisted) return { ...sourceFields(source), bars: persisted };
    }
    const mostRecent = [primary, backup].map(source => ({ source, cached: this.store.cachedBars(listing.symbol, source) }))
      .filter(item => item.cached?.bars.length).sort((a, b) =>
      b.cached!.bars.at(-1)!.date.localeCompare(a.cached!.bars.at(-1)!.date)
      || b.cached!.fetchedAt - a.cached!.fetchedAt)[0];
    if (mostRecent?.cached) return { ...sourceFields(mostRecent.source), bars: mostRecent.cached.bars, stale: true };
    throw new Error(`${providers.join(' and ')} could not load ${listing.symbol}.`);
  }
}

export { publicListing };
