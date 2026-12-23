import type { LiveProvider, MarketMode, PriceSource } from '../../contracts/market-mode';
import { symbolSchema, type Earnings, type Instrument } from '../../contracts/stock-contracts';
import { providerBars, sampleBars, sourceName, stockPriceFreshness, usMarketMic, yahoo, type Bar, type Interval } from './market';
import { StockStore, type Listing } from './stock-store';

const freshness = 15 * 60_000;
const publicListing = ({ symbol, name, kind }: Listing): Instrument => ({ symbol, name, kind });

export class StockDataService {
  private searches = new Map<string, { expires: number; listings: Promise<Listing[]> }>();
  private pendingPrices = new Map<string, Promise<PriceSource & { bars: Bar[]; stale?: true }>>();
  private earningsCache = new Map<string, { expires: number; result: Promise<Earnings> }>();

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

  prices(listing: Listing, mode: MarketMode, interval: Interval = '1day'): Promise<PriceSource & { bars: Bar[]; stale?: true }> {
    if (mode === 'sample') return Promise.resolve({ source: 'Sample data', bars: sampleBars(listing.symbol, interval, true) });
    const key = JSON.stringify([listing.symbol, mode, interval]);
    const request = this.pendingPrices.get(key);
    if (request) return request;
    const work = this.loadPrices(listing, mode, interval).finally(() => this.pendingPrices.delete(key));
    this.pendingPrices.set(key, work);
    return work;
  }

  earnings(listing: Listing, mode: MarketMode): Promise<Earnings> {
    if (mode === 'sample') {
      const bars = listing.kind === 'stock' ? sampleBars(listing.symbol, '1day', true) : [];
      return Promise.resolve({
        source: 'Sample data',
        events: bars.filter((_, i) => (bars.length - i) % 63 === 20).map(({ date }, i) => ({
          date, eps: Number((0.69 + i * 0.17).toFixed(2)), currency: 'USD',
        })),
      });
    }
    if (listing.kind === 'etf') return Promise.resolve({ source: 'Yahoo Finance', events: [] });
    const cached = this.earningsCache.get(listing.yahoo);
    if (cached && cached.expires > Date.now()) return cached.result;
    if (this.earningsCache.size >= 100) this.earningsCache.delete(this.earningsCache.keys().next().value!);
    const result: Promise<Earnings> = yahoo.quoteSummary(listing.yahoo, { modules: ['earnings'] }, {
      fetchOptions: { signal: AbortSignal.timeout(8_000) },
    }).then(({ earnings }) => {
      const events = new Map<string, Earnings['events'][number]>();
      const currency = earnings?.financialCurrency;
      for (const quarter of earnings?.earningsChart?.quarterly ?? []) {
        const reported = quarter.reportedDate;
        if (!(reported instanceof Date) || !Number.isFinite(reported.getTime()) || reported.getTime() > Date.now()) continue;
        // This is the release date, not the fiscal quarter end or an estimated date.
        const date = reported.toISOString().slice(0, 10);
        const eps = typeof quarter.actual === 'number' && Number.isFinite(quarter.actual) ? quarter.actual : null;
        if (!events.has(date) || eps !== null) {
          events.set(date, { date, eps, currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined });
        }
      }
      return { source: 'Yahoo Finance', events: [...events.values()].sort((a, b) => a.date.localeCompare(b.date)) };
    });
    const entry = { expires: Date.now() + 6 * 60 * 60_000, result };
    this.earningsCache.set(listing.yahoo, entry);
    void result.catch(() => { entry.expires = Date.now() + 2 * 60_000; });
    return result;
  }

  private async loadPrices(listing: Listing, mode: MarketMode, interval: Interval): Promise<PriceSource & { bars: Bar[]; stale?: true }> {
    const primary = mode === 'yahoo' ? 'Yahoo Finance' : sourceName();
    const backup: LiveProvider = primary === 'Yahoo Finance' ? 'Twelve Data' : 'Yahoo Finance';
    const providers: LiveProvider[] = this.hasTwelveData ? [primary, backup] : [primary];
    const sourceFields = (source: LiveProvider): PriceSource =>
      source === primary ? { source } : { source, fallbackFrom: primary };

    for (const source of providers) {
      const saved = this.store.cachedBars(listing.symbol, source, interval);
      if (saved?.bars.length && Date.now() - saved.fetchedAt < stockPriceFreshness) {
        return { ...sourceFields(source), bars: saved.bars };
      }
      let bars;
      try {
        const ticker = source === 'Yahoo Finance' ? listing.yahoo : listing.twelve;
        bars = await providerBars(source, ticker, interval, true, listing.mic);
      } catch {
        continue;
      }
      const persisted = this.store.saveBars(listing, source, bars, interval);
      if (persisted) return { ...sourceFields(source), bars: persisted };
    }
    const mostRecent = [primary, backup].map(source => ({ source, cached: this.store.cachedBars(listing.symbol, source, interval) }))
      .filter(item => item.cached?.bars.length).sort((a, b) =>
      b.cached!.bars.at(-1)!.date.localeCompare(a.cached!.bars.at(-1)!.date)
      || b.cached!.fetchedAt - a.cached!.fetchedAt)[0];
    if (mostRecent?.cached) return { ...sourceFields(mostRecent.source), bars: mostRecent.cached.bars, stale: true };
    throw new Error(`${providers.join(' and ')} could not load ${listing.symbol}.`);
  }
}

export { publicListing };
