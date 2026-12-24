import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { getBuildInfo } from './buildInfo.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, 'dist-single');

function pulsetaSingleFilePlugin(): Plugin {
  return {
    name: 'pulseta-singlefile',
    apply: 'build',
    closeBundle() {
      const indexHtmlPath = path.join(outDir, 'index.html');
      const assetsDir = path.join(outDir, 'assets');
      if (!fs.existsSync(indexHtmlPath)) return;

      let html = fs.readFileSync(indexHtmlPath, 'utf8');

      // Inline all compiled CSS assets (keep external Google Fonts <link> tags untouched)
      if (fs.existsSync(assetsDir)) {
        const assetFiles = fs.readdirSync(assetsDir);
        const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
        const combinedCss = cssFiles
          .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'))
          .join('\n');

        let cssInjected = false;
        html = html.replace(
          /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'][^"']*assets\/[^"']+\.css["'][^>]*\/?>/gi,
          () => {
            if (cssInjected) return '';
            cssInjected = true;
            return `<style>${combinedCss}</style>`;
          },
        );
        // Handle href appearing before rel
        html = html.replace(
          /<link\b[^>]*href=["'][^"']*assets\/[^"']+\.css["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
          () => {
            if (cssInjected) return '';
            cssInjected = true;
            return `<style>${combinedCss}</style>`;
          },
        );
        if (!cssInjected && combinedCss) {
          html = html.replace(/<\/head>/i, () => `<style>${combinedCss}</style>\n</head>`);
        }

        // Strip Vite's module <script> from <head> and inject the classic IIFE before </body>
        // so #root exists when React mounts (works both over HTTP and file://)
        const jsPath = path.join(assetsDir, 'app.js');
        if (fs.existsSync(jsPath)) {
          const js = fs.readFileSync(jsPath, 'utf8');
          const safeJs = js.replace(/<\/script/gi, '<\\/script');
          html = html.replace(
            /\s*<script\b[^>]*\bsrc=["'][^"']*assets\/app\.js["'][^>]*><\/script>/gi,
            '',
          );
          html = html.replace(/<\/body>/i, () => `  <script>${safeJs}</script>\n</body>`);
        }
      }

      const targetPath = path.join(outDir, 'pulseta.html');
      fs.writeFileSync(targetPath, html, 'utf8');

      // Remove intermediate files so dist-single/ contains only pulseta.html
      if (fs.existsSync(indexHtmlPath)) fs.rmSync(indexHtmlPath, { force: true });
      if (fs.existsSync(assetsDir)) fs.rmSync(assetsDir, { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __SINGLE_FILE__: JSON.stringify(true),
    __BUILD_INFO__: JSON.stringify(getBuildInfo(true)),
  },
  plugins: [react(), tailwindcss(), pulsetaSingleFilePlugin()],
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
