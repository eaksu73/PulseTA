import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createMarketDataMiddleware } from './server/marketApi.mjs';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'pulseta-market-api',
      configureServer(server) {
        server.middlewares.use(createMarketDataMiddleware());
      },
      configurePreviewServer(server) {
        server.middlewares.use(createMarketDataMiddleware());
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
});
