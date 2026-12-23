import { OpenAPIRegistry, OpenApiGeneratorV31, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { marketMode } from '../../contracts/market-mode';
import { intervalFromQuery } from './market';
import {
  changeSchema, earningsSchema, forecastSchema, instrumentSchema, searchQuery, stockQuery,
  stockSchema, symbolParams, workspaceSchema,
} from '../../contracts/stock-contracts';
import { type StockStore } from './stock-store';
import { StockDataService, publicListing } from './stock-data';
import { ForecastBusyError, runForecast, stockIndicators } from './stocks';

const errorSchema = z.object({ error: z.string() });
const resultsSchema = z.object({ instruments: z.array(instrumentSchema), limited: z.boolean().optional() });

function apiDocument() {
  extendZodWithOpenApi(z);
  const registry = new OpenAPIRegistry();
  const json = (schema: z.ZodType) => ({ 'application/json': { schema } });
  registry.registerPath({ method: 'get', path: '/workspace', responses: {
    200: { description: 'Saved watchlists and selection', content: json(workspaceSchema) },
  } });
  registry.registerPath({ method: 'post', path: '/workspace', request: { query: stockQuery, body: { required: true, content: json(changeSchema) } },
    responses: {
      200: { description: 'Updated watchlists and selection', content: json(workspaceSchema) },
      400: { description: 'Invalid action', content: json(errorSchema) },
      403: { description: 'Request must originate from the local app', content: json(errorSchema) },
      404: { description: 'Unknown instrument or watchlist', content: json(errorSchema) },
      415: { description: 'JSON required', content: json(errorSchema) },
      413: { description: 'Action payload is too large', content: json(errorSchema) },
      502: { description: 'Instrument search unavailable', content: json(errorSchema) },
    },
  });
  registry.registerPath({ method: 'get', path: '/instruments', request: { query: searchQuery }, responses: {
    200: { description: 'Matching U.S. stocks and ETFs', content: json(resultsSchema) },
    400: { description: 'Invalid search query', content: json(errorSchema) },
  } });
  for (const [suffix, schema] of [['', stockSchema], ['/forecast', forecastSchema]] as const) {
    registry.registerPath({ method: 'get', path: '/stocks/{symbol}' + suffix, request: { params: symbolParams, query: stockQuery },
      responses: {
        200: { description: suffix ? 'Next-session forecast' : 'Price history for the selected interval', content: json(schema) },
        400: { description: 'Invalid symbol or query', content: json(errorSchema) },
        404: { description: 'Unknown instrument', content: json(errorSchema) },
        502: { description: 'Price or search provider unavailable', content: json(errorSchema) },
        ...(suffix ? {
          429: { description: 'Forecast already running', content: json(errorSchema) },
          503: { description: 'Forecast unavailable', content: json(errorSchema) },
        } : {}),
      },
    });
  }
  registry.registerPath({ method: 'get', path: '/stocks/{symbol}/earnings', request: { params: symbolParams, query: stockQuery },
    responses: {
      200: { description: 'Historical earnings release dates and reported EPS when available', content: json(earningsSchema) },
      400: { description: 'Invalid symbol or query', content: json(errorSchema) },
      404: { description: 'Unknown instrument', content: json(errorSchema) },
      502: { description: 'Earnings provider unavailable', content: json(errorSchema) },
    },
  });
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0', info: { title: 'Stock Analyzer', version: '1.0.0' }, servers: [{ url: '/api/v1' }],
  });
}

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

export const stockApi: FastifyPluginAsync<{ store: StockStore; data: StockDataService }> = async (api, { store, data }) => {
  const document = apiDocument();
  api.get('/openapi.json', () => document);
  api.get('/workspace', () => store.workspace());
  api.post('/workspace', {
    bodyLimit: 8 * 1024,
  }, async (request, reply) => {
    if (!isLocalWrite(request)) return reply.code(403).send({ error: 'Use the local app to change watchlists.' });
    if (!isJson(request)) return reply.code(415).send({ error: 'Send a JSON workspace action.' });
    const change = changeSchema.safeParse(request.body);
    const query = stockQuery.safeParse(request.query);
    if (!change.success || !query.success) return reply.code(400).send({ error: 'Invalid workspace action.' });
    let listing;
    if (change.data.action === 'open' || change.data.action === 'add') {
      // A symbol is validated by the server, including results found online. Sample mode uses saved instruments only.
      try {
        listing = await data.resolve(change.data.symbol, marketMode(query.data.mode));
      } catch {
        return reply.code(502).send({ error: 'Instrument search is temporarily unavailable.' });
      }
      if (!listing) return reply.code(404).send({ error: 'Unknown U.S. stock or ETF.' });
      change.data.symbol = listing.symbol;
    }
    const result = store.apply(change.data, listing);
    if (!result) return reply.code(404).send({ error: 'Watchlist no longer exists.' });
    return result;
  });

  api.get('/instruments', async (request, reply) => {
    const query = searchQuery.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'Enter a ticker or company name up to 80 characters.' });
    return data.search(query.data.q, marketMode(query.data.mode));
  });

  api.get('/stocks/:symbol/earnings', async (request, reply) => {
    const params = symbolParams.safeParse(request.params);
    const query = stockQuery.safeParse(request.query);
    if (!params.success || !query.success) return reply.code(400).send({ error: 'Invalid symbol or data source.' });
    const mode = marketMode(query.data.mode);
    try {
      const listing = await data.resolve(params.data.symbol, mode);
      if (!listing) return reply.code(404).send({ error: 'Unknown U.S. stock or ETF.' });
      return data.earnings(listing, mode);
    } catch {
      return reply.code(502).send({ error: 'Earnings history is temporarily unavailable.' });
    }
  });

  for (const forecast of [false, true]) {
    api.get('/stocks/:symbol' + (forecast ? '/forecast' : ''), async (request, reply) => {
      const params = symbolParams.safeParse(request.params);
      const query = stockQuery.safeParse(request.query);
      if (!params.success || !query.success) return reply.code(400).send({ error: 'Invalid symbol or data source.' });
      const mode = marketMode(query.data.mode);
      const interval = forecast ? '1day' : intervalFromQuery(query.data.interval);
      let listing;
      try {
        listing = await data.resolve(params.data.symbol, mode);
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
          return { ...await runForecast(stockIndicators(bars.slice(-252))), ...source };
        } catch (error) {
          if (error instanceof ForecastBusyError) return reply.code(429).send({ error: error.message });
          return reply.code(503).send({ error: 'Forecast unavailable. Run uv sync --locked to install the model dependencies.' });
        }
      }
      return {
        ...source, instrument: publicListing(listing), bars, currency: 'USD',
        high: Math.max(...recent.map(bar => bar.high)), low: Math.min(...recent.map(bar => bar.low)),
        average: recent.reduce((sum, bar) => sum + bar.close, 0) / recent.length,
        atr14: stockIndicators(recent).at(-1)!.atr14,
      };
    });
  }
};
