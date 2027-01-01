import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createAuthMiddleware } from './server/authApi.mjs';
import { createMarketDataMiddleware } from './server/marketApi.mjs';
import { getBuildInfo } from './buildInfo.mjs';

export default defineConfig({
  define: {
    __SINGLE_FILE__: JSON.stringify(false),
    __BUILD_INFO__: JSON.stringify(getBuildInfo(false)),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'pulseta-market-api',
      configureServer(server) {
        server.middlewares.use(createAuthMiddleware());
        server.middlewares.use(createMarketDataMiddleware());
      },
      configurePreviewServer(server) {
        server.middlewares.use(createAuthMiddleware());
        server.middlewares.use(createMarketDataMiddleware());
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
});
