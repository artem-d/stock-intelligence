import { readConfig } from './config';
import { buildApp } from './app';

const config = readConfig();
const production = process.argv.includes('--production');
const app = await buildApp(config, { production });

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

await app.listen({ host: '127.0.0.1', port: config.port });
console.log('Stock Analyzer is running at http://127.0.0.1:' + config.port);
