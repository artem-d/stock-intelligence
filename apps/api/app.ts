import { existsSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyError } from 'fastify';
import swagger from '@fastify/swagger';
import fastifyStatic from '@fastify/static';
import {
  hasZodFastifySchemaValidationErrors, jsonSchemaTransform, serializerCompiler, validatorCompiler,
} from 'fastify-type-provider-zod';
import { type AppConfig, webDist } from './config.js';
import { WATCHLIST } from './market.js';
import { stockApi } from './stock-api.js';
import { StockDataService } from './stock-data.js';
import { StockStore } from './stock-store.js';
import { VixDataService } from './vix.js';

function localHosts(port: number) {
  return new Set(['127.0.0.1', 'localhost'].flatMap(host => port === 80 ? [host, host + ':80'] : [host + ':' + port]));
}

function isApiUrl(url: string) {
  return url === '/api' || url.startsWith('/api/') || url.startsWith('/api?');
}

function validationMessage(url: string) {
  if (url.startsWith('/api/v1/workspace')) return 'Invalid workspace action.';
  if (url.startsWith('/api/v1/instruments')) return 'Enter a ticker or company name up to 80 characters.';
  if (url.startsWith('/api/v1/rrg-data')) return 'Choose a supported rotation dataset.';
  if (url.startsWith('/api/v1/vix')) return 'Invalid data source.';
  return 'Invalid symbol or data source.';
}

export async function buildApp(config: AppConfig, options: { production?: boolean } = {}) {
  const production = Boolean(options.production);
  const market = { credits: config.credits, twelveDataKey: config.twelveDataKey };
  const store = new StockStore(config.database, WATCHLIST);
  const data = new StockDataService(store, market);
  const vix = new VixDataService(store);
  const hosts = localHosts(config.port);
  const app = Fastify({ bodyLimit: 8 * 1024, logger: false });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(swagger, {
    openapi: {
      info: { title: 'Stock Analyzer', version: '1.0.0' },
      servers: [{ url: '/api/v1' }],
    },
    transform: jsonSchemaTransform,
  });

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
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send({ error: validationMessage(request.url) });
    }
    const status = error.statusCode ?? 500;
    if (status === 415 && request.url.startsWith('/api/v1/workspace')) {
      return reply.code(415).send({ error: 'Send a JSON workspace action.' });
    }
    if (status === 400 || status === 413) {
      return reply.code(status).send({ error: 'Invalid JSON request.' });
    }
    return reply.code(500).send({ error: 'The local workspace could not complete the request.' });
  });

  await app.register(stockApi, { prefix: '/api/v1', store, data, vix, market, python: config.python });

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
