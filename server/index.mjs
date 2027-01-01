import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthMiddleware } from './authApi.mjs';
import { createMarketDataMiddleware } from './marketApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const authMiddleware = createAuthMiddleware();
const apiMiddleware = createMarketDataMiddleware();

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath.startsWith('/api/auth/') || urlPath === '/api/workspace') {
    return authMiddleware(req, res, () => {
      res.writeHead(404);
      res.end('Not found');
    });
  }
  if (urlPath.startsWith('/api/')) {
    return apiMiddleware(req, res, () => {
      res.writeHead(404);
      res.end('Not found');
    });
  }

  let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, host, () => {
  console.log(`PulseTA server running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (bind: ${host})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    authMiddleware.close?.();
    server.close(() => process.exit(0));
  });
}
