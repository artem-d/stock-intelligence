import type { FastifyPluginAsync } from 'fastify';
import { marketMode } from '../../contracts/market-mode';
import { getBars, ROTATION_TICKERS, sourceName, STOCK_SYMBOLS, WATCHLIST } from './market';
import { rotationTrail } from './rotation';
import { ForecastBusyError, runForecast, stockIndicators } from './stocks';

export const marketApi: FastifyPluginAsync = async (api) => {
  api.get('/market', () => ({ source: sourceName(), watchlist: WATCHLIST }));

  api.get('/stocks/:symbol', async (request, reply) => {
    const symbol = (request.params as { symbol: string }).symbol;
    const mode = marketMode((request.query as { mode?: unknown }).mode);
    if (!STOCK_SYMBOLS.has(symbol)) return reply.code(404).send({ error: 'Unknown watchlist symbol.' });
    try {
      const { bars, ...priceSource } = await getBars(symbol, '1day', mode);
      const indicators = stockIndicators(bars);
      return {
        ...priceSource,
        currency: symbol.endsWith('.NS') ? 'INR' : 'USD',
        high: Math.max(...bars.map(bar => bar.high)),
        low: Math.min(...bars.map(bar => bar.low)),
        average: bars.reduce((sum, bar) => sum + bar.close, 0) / bars.length,
        history: indicators.slice(-30),
      };
    } catch (error) {
      return reply.code(502).send({ error: (error as Error).message });
    }
  });

  api.get('/stocks/:symbol/forecast', async (request, reply) => {
    const symbol = (request.params as { symbol: string }).symbol;
    if (!STOCK_SYMBOLS.has(symbol)) return reply.code(404).send({ error: 'Unknown watchlist symbol.' });
    let prices;
    try {
      prices = await getBars(symbol, '1day', marketMode((request.query as { mode?: unknown }).mode));
    } catch (error) {
      return reply.code(502).send({ error: (error as Error).message });
    }
    try {
      const { bars, ...priceSource } = prices;
      return { ...await runForecast(stockIndicators(bars)), ...priceSource };
    } catch (error) {
      if (error instanceof ForecastBusyError) return reply.code(429).send({ error: error.message });
      return reply.code(503).send({ error: 'Forecast unavailable. Run uv sync --locked to install the model dependencies.' });
    }
  });

  api.get('/rrg-data', async (request, reply) => {
    const query = request.query as { tickers?: unknown; benchmark?: unknown; mode?: unknown };
    const tickers = typeof query.tickers === 'string' ? [...new Set(query.tickers.split(','))] : [];
    const benchmark = query.benchmark;
    const mode = marketMode(query.mode);
    if (typeof benchmark !== 'string' || !ROTATION_TICKERS.includes(benchmark) ||
        !tickers.length || tickers.length > 11 || tickers.some(ticker => !ROTATION_TICKERS.includes(ticker))) {
      return reply.code(400).send({ error: 'Choose a supported rotation dataset.' });
    }
    const benchmarkRequest = getBars(benchmark, '1week', mode);
    const series = await Promise.allSettled([
      benchmarkRequest,
      ...tickers.map(ticker => getBars(ticker, '1week', mode)),
    ]);
    const [benchmarkResult, ...assets] = series;
    if (benchmarkResult.status === 'rejected') {
      return reply.code(502).send({ error: benchmarkResult.reason.message });
    }
    const { bars: benchmarkBars, ...benchmarkSource } = benchmarkResult.value;
    const data = assets.flatMap((result, index) => {
      if (result.status === 'rejected') return [];
      const { bars, ...priceSource } = result.value;
      const trail = rotationTrail(bars, benchmarkBars);
      return trail.length ? [{ ticker: tickers[index], data: trail, ...priceSource }] : [];
    });
    if (!data.length) return reply.code(502).send({ error: 'Insufficient weekly prices to calculate rotation.' });
    const plotted = new Set(data.map(item => item.ticker));
    return { data, benchmarkSource, missing: tickers.filter(ticker => !plotted.has(ticker)) };
  });
};
