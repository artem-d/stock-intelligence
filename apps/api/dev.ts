import path from 'node:path';
import { createServer } from 'vite';
import { readConfig, webRoot } from './config';
import { buildApp } from './app';

const config = readConfig();
const app = await buildApp(config);
await app.listen({ host: '127.0.0.1', port: 0 });
const address = app.server.address();
if (!address || typeof address === 'string') throw new Error('The local API did not bind a loopback port.');

process.env.PORT = String(config.port);
process.env.API_PORT = String(address.port);

const vite = await createServer({
  configFile: path.join(webRoot, 'vite.config.ts'),
  root: webRoot,
  server: {
    host: '127.0.0.1',
    port: config.port,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:' + address.port, changeOrigin: false },
    },
  },
});
await vite.listen();
console.log('Stock Analyzer is running at http://127.0.0.1:' + config.port);

const shutdown = async () => {
  await vite.close();
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
