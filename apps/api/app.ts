import { existsSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyError } from 'fastify';
import fastifyStatic from '@fastify/static';
import { type AppConfig, webDist } from './config';
import { configureMarket, WATCHLIST } from './market';
import { marketApi } from './market-api';
import { stockApi } from './stock-api';
import { StockDataService } from './stock-data';
import { StockStore } from './stock-store';
import { configureForecast } from './stocks';

function localHosts(port: number) {
  return new Set(['127.0.0.1', 'localhost'].flatMap(host => port === 80 ? [host, host + ':80'] : [host + ':' + port]));
}

function isApiUrl(url: string) {
  return url === '/api' || url.startsWith('/api/') || url.startsWith('/api?');
}

export async function buildApp(config: AppConfig, options: { production?: boolean } = {}) {
  const production = Boolean(options.production);
  configureMarket(config);
  configureForecast(config.python);

  const store = new StockStore(config.database, WATCHLIST);
  const data = new StockDataService(store, Boolean(config.twelveDataKey));
  const hosts = localHosts(config.port);
  const app = Fastify({ bodyLimit: 8 * 1024 });

  app.addHook('onClose', async () => {
    store.close();
  });

  app.addHook('onRequest', async (request, reply) => {
    if (!isApiUrl(request.url)) return;
    if (!hosts.has(request.headers.host?.toLowerCase() ?? '')) {
      return reply.code(403).send({ error: 'Use the app on localhost.' });
    }
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (reply.sent) return;
    const status = error.statusCode ?? 500;
    if (status === 415 && request.url.startsWith('/api/v1/workspace')) {
      return reply.code(415).send({ error: 'Send a JSON workspace action.' });
    }
    if (status === 400 || status === 413) {
      return reply.code(status).send({ error: 'Invalid JSON request.' });
    }
    return reply.code(500).send({ error: 'The local workspace could not complete the request.' });
  });

  await app.register(marketApi, { prefix: '/api' });
  await app.register(stockApi, { prefix: '/api/v1', store, data });

  if (production) {
    if (!existsSync(path.join(webDist, 'index.html'))) throw new Error('Run npm run build before npm start.');
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
  }

  app.setNotFoundHandler((request, reply) => {
    if (isApiUrl(request.url) || !production) {
      return reply.code(404).send({ error: 'Unknown endpoint.' });
    }
    return reply.sendFile('index.html');
  });

  return app;
}
