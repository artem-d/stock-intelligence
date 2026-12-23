import { existsSync } from 'node:fs';
import path from 'node:path';
import { apiDist, readConfig } from './config.js';
import { buildApp } from './app.js';

const config = readConfig();
const production = process.argv.includes('--production');
if (production && !existsSync(path.join(apiDist, 'index.js'))) {
  throw new Error('Run npm run build before npm start.');
}
const app = await buildApp(config, { production });

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

await app.listen({ host: '127.0.0.1', port: config.port });
console.log('Stock Analyzer is running at http://127.0.0.1:' + config.port);
