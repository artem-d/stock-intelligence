import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import express from 'express';
import { marketMode } from '../market-mode';
import { configureMarket, getBars, ROTATION_TICKERS, sourceName, STOCK_SYMBOLS, WATCHLIST } from './market';
import { rotationTrail } from './rotation';
import { configureForecast, ForecastBusyError, runForecast, stockIndicators } from './stocks';
import { readConfig } from './config';
import { stockApi } from './stock-api';
import { StockDataService } from './stock-data';
import { StockStore } from './stock-store';

const config = readConfig();
configureMarket(config);
configureForecast(config.python);

const app = express();
const httpServer = createHttpServer(app);
const { port } = config;
const production = process.argv.includes('--production');
const stockStore = new StockStore(config.database, WATCHLIST);
const hosts = new Set(['127.0.0.1', 'localhost'].flatMap(host => port === 80 ? [host, host + ':80'] : [host + ':' + port]));
app.use('/api', (req, res, next) => {
  if (!hosts.has(req.get('host')?.toLowerCase() ?? '')) return res.status(403).json({ error: 'Use the app on localhost.' });
  next();
});
app.use('/api/v1', stockApi(stockStore, new StockDataService(stockStore, Boolean(config.twelveDataKey))));
httpServer.once('close', () => stockStore.close());

app.get('/api/market', (_req, res) => res.json({ source: sourceName(), watchlist: WATCHLIST }));

app.get('/api/stocks/:symbol', async (req, res) => {
  const symbol = req.params.symbol;
  const mode = marketMode(req.query.mode);
  if (!STOCK_SYMBOLS.has(symbol)) return res.status(404).json({ error: 'Unknown watchlist symbol.' });
  try {
    const { bars, ...priceSource } = await getBars(symbol, '1day', mode);
    const indicators = stockIndicators(bars);
    res.json({
      ...priceSource,
      currency: symbol.endsWith('.NS') ? 'INR' : 'USD',
      high: Math.max(...bars.map(bar => bar.high)),
      low: Math.min(...bars.map(bar => bar.low)),
      average: bars.reduce((sum, bar) => sum + bar.close, 0) / bars.length,
      history: indicators.slice(-30),
    });
  } catch (error) {
    res.status(502).json({ error: (error as Error).message });
  }
});

app.get('/api/stocks/:symbol/forecast', async (req, res) => {
  const symbol = req.params.symbol;
  if (!STOCK_SYMBOLS.has(symbol)) return res.status(404).json({ error: 'Unknown watchlist symbol.' });
  let prices;
  try {
    prices = await getBars(symbol, '1day', marketMode(req.query.mode));
  } catch (error) {
    return res.status(502).json({ error: (error as Error).message });
  }
  try {
    const { bars, ...priceSource } = prices;
    res.json({ ...await runForecast(stockIndicators(bars)), ...priceSource });
  } catch (error) {
    if (error instanceof ForecastBusyError) return res.status(429).json({ error: error.message });
    res.status(503).json({ error: 'Forecast unavailable. Run uv sync --python 3.12 to install the model dependencies.' });
  }
});

app.get('/api/rrg-data', async (req, res) => {
  const tickers = typeof req.query.tickers === 'string' ? [...new Set(req.query.tickers.split(','))] : [];
  const benchmark = req.query.benchmark;
  const mode = marketMode(req.query.mode);
  if (typeof benchmark !== 'string' || !ROTATION_TICKERS.includes(benchmark) ||
      !tickers.length || tickers.length > 11 || tickers.some(ticker => !ROTATION_TICKERS.includes(ticker))) {
    return res.status(400).json({ error: 'Choose a supported rotation dataset.' });
  }
  const benchmarkRequest = getBars(benchmark, '1week', mode);
  const series = await Promise.allSettled([
    benchmarkRequest,
    ...tickers.map(ticker => getBars(ticker, '1week', mode)),
  ]);
  const [benchmarkResult, ...assets] = series;
  if (benchmarkResult.status === 'rejected') {
    return res.status(502).json({ error: benchmarkResult.reason.message });
  }
  const { bars: benchmarkBars, ...benchmarkSource } = benchmarkResult.value;
  const data = assets.flatMap((result, index) => {
    if (result.status === 'rejected') return [];
    const { bars, ...priceSource } = result.value;
    const trail = rotationTrail(bars, benchmarkBars);
    return trail.length ? [{ ticker: tickers[index], data: trail, ...priceSource }] : [];
  });
  if (!data.length) return res.status(502).json({ error: 'Insufficient weekly prices to calculate rotation.' });
  const plotted = new Set(data.map(item => item.ticker));
  res.json({ data, benchmarkSource, missing: tickers.filter(ticker => !plotted.has(ticker)) });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown endpoint.' }));

if (production) {
  const dist = path.resolve('dist');
  if (!existsSync(path.join(dist, 'index.html'))) throw new Error('Run npm run build before npm start.');
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, ws: { server: httpServer } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

httpServer.listen(port, '127.0.0.1', () => console.log('Stock Analyzer is running at http://127.0.0.1:' + port));
