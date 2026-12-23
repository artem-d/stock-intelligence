import { OpenAPIRegistry, OpenApiGeneratorV31, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import express, { type ErrorRequestHandler, type Request, type Router } from 'express';
import { z } from 'zod';
import { marketMode } from '../market-mode';
import { intervalFromQuery } from './market';
import {
  changeSchema, earningsSchema, forecastSchema, instrumentSchema, searchQuery, stockQuery,
  stockSchema, symbolParams, workspaceSchema,
} from '../shared/stock-contracts';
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

function isLocalWrite(request: Request) {
  const host = request.get('host')?.toLowerCase();
  const origin = request.get('origin');
  return (!origin || origin === 'http://' + host)
    && request.get('sec-fetch-site') !== 'cross-site';
}

export function stockApi(store: StockStore, data: StockDataService): Router {
  const api = express.Router();
  const document = apiDocument();
  api.get('/openapi.json', (_req, res) => res.json(document));
  api.get('/workspace', (_req, res) => res.json(store.workspace()));
  api.post('/workspace', (req, res, next) => {
    if (!isLocalWrite(req)) return res.status(403).json({ error: 'Use the local app to change watchlists.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Send a JSON workspace action.' });
    next();
  }, express.json({ limit: '8kb' }), async (req, res) => {
    const change = changeSchema.safeParse(req.body);
    const query = stockQuery.safeParse(req.query);
    if (!change.success || !query.success) return res.status(400).json({ error: 'Invalid workspace action.' });
    let listing;
    if (change.data.action === 'open' || change.data.action === 'add') {
      // A symbol is validated by the server, including results found online. Sample mode uses saved instruments only.
      try {
        listing = await data.resolve(change.data.symbol, marketMode(query.data.mode));
      } catch {
        return res.status(502).json({ error: 'Instrument search is temporarily unavailable.' });
      }
      if (!listing) return res.status(404).json({ error: 'Unknown U.S. stock or ETF.' });
      change.data.symbol = listing.symbol;
    }
    const result = store.apply(change.data, listing);
    if (!result) return res.status(404).json({ error: 'Watchlist no longer exists.' });
    res.json(result);
  });

  api.get('/instruments', async (req, res) => {
    const query = searchQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Enter a ticker or company name up to 80 characters.' });
    res.json(await data.search(query.data.q, marketMode(query.data.mode)));
  });

  api.get('/stocks/:symbol/earnings', async (req, res) => {
    const params = symbolParams.safeParse(req.params);
    const query = stockQuery.safeParse(req.query);
    if (!params.success || !query.success) return res.status(400).json({ error: 'Invalid symbol or data source.' });
    const mode = marketMode(query.data.mode);
    try {
      const listing = await data.resolve(params.data.symbol, mode);
      if (!listing) return res.status(404).json({ error: 'Unknown U.S. stock or ETF.' });
      return res.json(await data.earnings(listing, mode));
    } catch {
      return res.status(502).json({ error: 'Earnings history is temporarily unavailable.' });
    }
  });

  for (const forecast of [false, true]) {
    api.get('/stocks/:symbol' + (forecast ? '/forecast' : ''), async (req, res) => {
      const params = symbolParams.safeParse(req.params);
      const query = stockQuery.safeParse(req.query);
      if (!params.success || !query.success) return res.status(400).json({ error: 'Invalid symbol or data source.' });
      const mode = marketMode(query.data.mode);
      const interval = forecast ? '1day' : intervalFromQuery(query.data.interval);
      let listing;
      try {
        listing = await data.resolve(params.data.symbol, mode);
      } catch {
        return res.status(502).json({ error: 'Instrument search is temporarily unavailable.' });
      }
      if (!listing) return res.status(404).json({ error: 'Unknown U.S. stock or ETF.' });
      let prices;
      try {
        prices = await data.prices(listing, mode, interval);
      } catch (error) {
        const message = error instanceof Error && error.message.endsWith(`could not load ${listing.symbol}.`)
          ? error.message : 'Could not load stock history.';
        return res.status(502).json({ error: message });
      }
      const { bars, ...source } = prices;
      const recent = bars.slice(interval === '15min' ? -bars.length : interval === '1hour' || interval === '1day' ? -252 : interval === '1week' ? -52 : -12);
      if (forecast) {
        try {
          return res.json({ ...await runForecast(stockIndicators(bars.slice(-252))), ...source });
        } catch (error) {
          if (error instanceof ForecastBusyError) return res.status(429).json({ error: error.message });
          return res.status(503).json({ error: 'Forecast unavailable. Run uv sync --locked to install the model dependencies.' });
        }
      }
      res.json({
        ...source, instrument: publicListing(listing), bars, currency: 'USD',
        high: Math.max(...recent.map(bar => bar.high)), low: Math.min(...recent.map(bar => bar.low)),
        average: recent.reduce((sum, bar) => sum + bar.close, 0) / recent.length,
        atr14: stockIndicators(recent).at(-1)!.atr14,
      });
    });
  }

  const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status === 400 || error.status === 413 ? error.status : 500;
    res.status(status).json({ error: status === 500 ? 'The local workspace could not complete the request.' : 'Invalid JSON request.' });
  };
  api.use(handleError);
  return api;
}
