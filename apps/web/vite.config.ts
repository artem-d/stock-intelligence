import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const apiPort = process.env.API_PORT ?? '3002';
const port = Number(process.env.PORT ?? 3001);

export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:' + apiPort, changeOrigin: false },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
