import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest } from 'fastify';
import { marketMode } from '../../contracts/market-mode.js';
import { intervalFromQuery } from './market.js';
import {
  changeSchema, earningsSchema, errorSchema, forecastSchema, marketQuery, marketSchema,
  resultsSchema, rotationQuery, rotationSchema, searchQuery, stockQuery, stockSchema,
  symbolParams, vixSchema, workspaceSchema,
} from '../../contracts/stock-contracts.js';
import { type StockStore } from './stock-store.js';
import { StockDataService, publicListing } from './stock-data.js';
import { type VixDataService } from './vix.js';
import { getBars, ROTATION_TICKERS, sourceName, WATCHLIST, type MarketConfig } from './market.js';
import { rotationTrail } from './rotation.js';
import { ForecastBusyError, runForecast, stockIndicators } from './stocks.js';

function header(request: FastifyRequest, name: string) {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function isLocalWrite(request: FastifyRequest) {
  const host = header(request, 'host')?.toLowerCase();
  const origin = header(request, 'origin');
  return (!origin || origin === 'http://' + host)
    && header(request, 'sec-fetch-site') !== 'cross-site';
}

function isJson(request: FastifyRequest) {
  const type = header(request, 'content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  return type === 'application/json';
}

const errors = {
  400: errorSchema, 403: errorSchema, 404: errorSchema, 413: errorSchema, 415: errorSchema,
  429: errorSchema, 502: errorSchema, 503: errorSchema,
};

export const stockApi: FastifyPluginAsyncZod<{
  store: StockStore; data: StockDataService; vix: VixDataService; market: MarketConfig; python: string;
}> = async (api, { store, data, vix, market, python }) => {
  api.get('/openapi.json', { schema: { hide: true } }, () => api.swagger());
  api.get('/market', { schema: { response: { 200: marketSchema } } }, () => ({
    source: sourceName(market), watchlist: WATCHLIST,
  }));
  api.get('/workspace', { schema: { response: { 200: workspaceSchema } } }, () => store.workspace());
  api.get('/vix', {
    schema: { querystring: marketQuery, response: { 200: vixSchema, 400: errorSchema, 502: errorSchema } },
  }, async (request, reply) => {
    try {
      return await vix.vix(marketMode(request.query.mode));
    } catch {
      return reply.code(502).send({ error: 'VIX history is temporarily unavailable.' });
    }
  });
  api.post('/workspace', {
    bodyLimit: 8 * 1024,
    schema: {
      querystring: stockQuery, body: changeSchema,
      response: { 200: workspaceSchema, ...errors },
    },
  }, async (request, reply) => {
    if (!isLocalWrite(request)) return reply.code(403).send({ error: 'Use the local app to change watchlists.' });
    if (!isJson(request)) return reply.code(415).send({ error: 'Send a JSON workspace action.' });
    const change = request.body;
    const query = request.query;
    let listing;
    if (change.action === 'open' || change.action === 'add') {
      try {
        listing = await data.resolve(change.symbol, marketMode(query.mode));
      } catch {
        return reply.code(502).send({ error: 'Instrument search is temporarily unavailable.' });
      }
      if (!listing) return reply.code(404).send({ error: 'Unknown U.S. stock or ETF.' });
      change.symbol = listing.symbol;
    }
    const result = store.apply(change, listing);
    if (!result) return reply.code(404).send({ error: 'Watchlist no longer exists.' });
    return result;
  });

  api.get('/instruments', {
    schema: { querystring: searchQuery, response: { 200: resultsSchema, 400: errorSchema } },
  }, async (request) => data.search(request.query.q, marketMode(request.query.mode)));

  api.get('/stocks/:symbol/earnings', {
    schema: { params: symbolParams, querystring: stockQuery, response: { 200: earningsSchema, ...errors } },
  }, async (request, reply) => {
    const mode = marketMode(request.query.mode);
    try {
      const listing = await data.resolve(request.params.symbol, mode);
      if (!listing) return reply.code(404).send({ error: 'Unknown U.S. stock or ETF.' });
      return data.earnings(listing, mode);
    } catch {
      return reply.code(502).send({ error: 'Earnings history is temporarily unavailable.' });
    }
  });

  for (const forecast of [false, true]) {
    api.get('/stocks/:symbol' + (forecast ? '/forecast' : ''), {
      schema: {
        params: symbolParams, querystring: stockQuery,
        response: { 200: forecast ? forecastSchema : stockSchema, ...errors },
      },
    }, async (request, reply) => {
      const mode = marketMode(request.query.mode);
      const interval = forecast ? '1day' : intervalFromQuery(request.query.interval);
      let listing;
      try {
        listing = await data.resolve(request.params.symbol, mode);
      } catch {
        return reply.code(502).send({ error: 'Instrument search is temporarily unavailable.' });
      }
      if (!listing) return reply.code(404).send({ error: 'Unknown U.S. stock or ETF.' });
      let prices;
      try {
        prices = await data.prices(listing, mode, interval);
      } catch (error) {
        const message = error instanceof Error && error.message.endsWith(`could not load ${listing.symbol}.`)
          ? error.message : 'Could not load stock history.';
        return reply.code(502).send({ error: message });
      }
      const { bars, ...source } = prices;
      const recent = bars.slice(interval === '15min' ? -bars.length : interval === '1hour' || interval === '1day' ? -252 : interval === '1week' ? -52 : -12);
      if (forecast) {
        try {
          return { ...await runForecast(python, stockIndicators(bars.slice(-252))), ...source };
        } catch (error) {
          if (error instanceof ForecastBusyError) return reply.code(429).send({ error: error.message });
          return reply.code(503).send({ error: 'Forecast unavailable. Run uv sync --locked to install the model dependencies.' });
        }
      }
      return {
        ...source, instrument: publicListing(listing), bars, currency: 'USD' as const,
        high: Math.max(...recent.map(bar => bar.high)), low: Math.min(...recent.map(bar => bar.low)),
        average: recent.reduce((sum, bar) => sum + bar.close, 0) / recent.length,
        atr14: stockIndicators(recent).at(-1)!.atr14,
      };
    });
  }

  api.get('/rrg-data', {
    schema: { querystring: rotationQuery, response: { 200: rotationSchema, 400: errorSchema, 502: errorSchema } },
  }, async (request, reply) => {
    const tickers = [...new Set(request.query.tickers.split(','))];
    const benchmark = request.query.benchmark;
    const mode = marketMode(request.query.mode);
    if (!tickers.length || tickers.length > 11 || tickers.some(ticker => !ROTATION_TICKERS.includes(ticker))) {
      return reply.code(400).send({ error: 'Choose a supported rotation dataset.' });
    }
    const series = await Promise.allSettled([
      getBars(market, benchmark, '1week', mode),
      ...tickers.map(ticker => getBars(market, ticker, '1week', mode)),
    ]);
    const [benchmarkResult, ...assets] = series;
    if (benchmarkResult.status === 'rejected') {
      return reply.code(502).send({ error: benchmarkResult.reason.message });
    }
    const { bars: benchmarkBars, ...benchmarkSource } = benchmarkResult.value;
    const rows = assets.flatMap((result, index) => {
      if (result.status === 'rejected') return [];
      const { bars, ...priceSource } = result.value;
      const trail = rotationTrail(bars, benchmarkBars);
      return trail.length ? [{ ticker: tickers[index], data: trail, ...priceSource }] : [];
    });
    if (!rows.length) return reply.code(502).send({ error: 'Insufficient weekly prices to calculate rotation.' });
    const plotted = new Set(rows.map(item => item.ticker));
    return { data: rows, benchmarkSource, missing: tickers.filter(ticker => !plotted.has(ticker)) };
  });
};
