import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { readConfig, webRoot } from './config.js';
import { buildApp } from './app.js';

const config = readConfig();
let app: Awaited<ReturnType<typeof buildApp>> | undefined;
let vite: ViteDevServer | undefined;
let stopping = false;

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try { await vite?.close(); } catch { /* already closed */ }
  try { await app?.close(); } catch { /* already closed */ }
  process.exit(code);
}

process.once('SIGINT', () => { void shutdown(0); });
process.once('SIGTERM', () => { void shutdown(0); });
process.once('uncaughtException', error => {
  console.error(error);
  void shutdown(1);
});
process.once('unhandledRejection', error => {
  console.error(error);
  void shutdown(1);
});

try {
  app = await buildApp(config);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  if (!address || typeof address === 'string') throw new Error('The local API did not bind a loopback port.');

  process.env.PORT = String(config.port);
  process.env.API_PORT = String(address.port);

  vite = await createServer({
    configFile: path.join(webRoot, 'vite.config.ts'),
    root: webRoot,
  });
  vite.httpServer?.once('error', error => {
    console.error(error);
    void shutdown(1);
  });
  app.server.once('error', error => {
    console.error(error);
    void shutdown(1);
  });
  await vite.listen();
  console.log('Stock Analyzer is running at http://127.0.0.1:' + config.port);
} catch (error) {
  console.error(error);
  await shutdown(1);
}
