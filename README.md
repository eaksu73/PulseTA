# PulseTA

**PulseTA** is a web-based stock technical analysis workspace built with React 19, TypeScript, Tailwind CSS v4, and TradingView's `lightweight-charts` v5. It pairs multi-pane interactive charting with 44 built-in indicators, automated signal analysis, drawing tools, and educational tooltips—and runs either with its built-in Node.js market data proxy or as a standalone single-file HTML bundle (`dist-single/pulseta.html`) with no backend required.

> **Live Demo (Standalone Single-File App):** https://eaksu73.github.io/PulseTA/ ([direct `pulseta.html`](https://eaksu73.github.io/PulseTA/pulseta.html)) — auto-deployed via GitHub Pages from `dist-single/pulseta.html`.

---

## Features

### Charting & Navigation
- **7 Chart Types:** Candlestick, Heikin Ashi, Hollow Candles, OHLC Bar, Line, Area, and Baseline.
- **Default Landing View:** Opens on the NASDAQ Composite (`^IXIC`, `1Y` / `1D`).
- **Timeframes & Intervals:** Ranges `1D`, `5D`, `1M`, `3M`, `6M`, `YTD`, `1Y`, `2Y`, `5Y`, `10Y`, `MAX` and intervals from `1m` up to `3mo`.
- **Synchronized Multi-Pane View:** Crosshair position and logical zoom/pan ranges stay synced between the main chart and all active indicator sub-panes.
- **Continuous Left-Edge Backfill:** Panning toward the left edge fetches older historical windows in place without recreating charts or jumping the viewport.
- **Symbol Comparison Overlay:** Overlay a second ticker normalized to percentage return on the left scale.
- **CSV Export & Themes:** Export active OHLCV bars to CSV and toggle between Dark and Light themes (persisted in `localStorage`).

### 44 Technical Indicators
All indicators support parameter editing, custom colors, and quick presets (**Trend**, **Momentum**, **Volatility**):

| Category | Count | Indicators |
| :--- | :---: | :--- |
| **Overlays** | 17 | SMA, EMA, WMA, VWMA, HMA, DEMA, TEMA, VWAP, Bollinger Bands (BB), Keltner Channels (KC), Donchian Channels (DC), Ichimoku, Parabolic SAR (PSAR), Supertrend (ST), Linear Regression Channel (LinReg), Moving Average Envelope (Env), Pivot Points (Pivots) |
| **Oscillators** | 16 | RSI, MACD, Stochastic (Stoch), StochRSI, CCI, Williams %R (W%R), ROC, Momentum (MOM), ADX, Awesome Oscillator (AO), TRIX, Ultimate Oscillator (UO), Aroon, Money Flow Index (MFI), Elder Ray, Chaikin Oscillator |
| **Volume** | 6 | Volume, Volume Profile (VP), On-Balance Volume (OBV), Accumulation/Distribution (A/D), Chaikin Money Flow (CMF), Force Index (FI) |
| **Volatility** | 5 | ATR, Historical Volatility (HV), Bollinger Band Width (BBW), Bollinger %B (%B), Ulcer Index (UI) |

### Analysis Drawer
- **Summary:** Stationary `2Y` daily **Technical Consensus** gauge aggregating 10 oscillators and 14 moving averages so ratings remain consistent when switching chart timeframes or panning.
- **Signals:** Automated **Support & Resistance Zones**, **Pivot Points** (Standard, Fibonacci, Camarilla, Woodie), and **Candlestick Pattern** detection with click-to-focus on the chart.
- **Stats:** **52-Week Range** bar plus 12 risk/return metrics: `Period Return`, `Ann. Return`, `Ann. Volatility`, `Max Drawdown`, `Sharpe (est.)`, `Green Bars`, `Best Bar`, `Worst Bar`, `Avg Volume`, `Rel. Volume`, `ATR (14) %`, and `Bars Analyzed`.
- **Watchlist:** Live mini-quotes with sparklines, saved in `localStorage`.

### Performance & Range Analysis
- **Moving-Window Performance Bar (`PeriodPerformanceBar`):** Tracks return, dollar change, range high/low, and max drawdown across the currently visible chart window as you pan and zoom.
- **Manual Range Selection:** Activate via the toolbar `Range` button or `Shift + Drag` on the chart to inspect custom span metrics without affecting the visible-window summary bar.

### Drawing Tools
Persisted per symbol in `localStorage`:
- Trendline, Ray, Horizontal Level, Vertical Line, Parallel Channel, Rectangle Zone, Fibonacci Retracement, and Price/Bar Range Measure.
- **OHLC Magnet Snap**, Undo, and Clear All controls.

### Educational Tooltips
Non-invasive hover and click-to-pin tooltips explain all **44 indicators** (on-chart chips, sub-pane headers, catalog rows, and settings modal) as well as every Analysis Drawer section, oscillator/MA signal rule, candlestick pattern, and risk metric.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, `lightweight-charts` v5, `lucide-react`
- **Backend / Proxy:** Node.js HTTP server (`server/index.mjs`) and market data middleware (`server/marketApi.mjs`)
- **Single-File Packaging:** `vite.config.single.ts` inlining compiled Tailwind CSS and a classic IIFE JS bundle into one standalone HTML file (`dist-single/pulseta.html`)

---

## Getting Started

### Prerequisites
- **Node.js 18+** (uses built-in `fetch` and `node:http`)

### Install
```bash
npm install
```

### Development
Runs the Vite dev server at `http://localhost:5173` with live `/api/*` market data middleware attached:
```bash
npm run dev
```

### Production Build & Start
Compiles TypeScript, builds static assets into `dist/`, and serves both the app and `/api/*` at `http://localhost:4173` (override port with `PORT`):
```bash
npm run build
npm start
```

### Preview Build
```bash
npm run preview
```

### Standalone Single-File HTML Build
Bundles the entire app (inline `<style>` CSS + classic IIFE `<script>` JS) into a single self-contained file at `dist-single/pulseta.html` (~669 kB raw / ~200 kB gzipped) with no server backend required:
```bash
npm run build:single
```
- **Zero backend, static & `file://` ready:** Serve `dist-single/pulseta.html` from any static HTTP server or open it directly via `file://`. Google Fonts `<link>` tags are preserved; all `localStorage` writes are guarded for restricted contexts.
- **Public CORS proxy failover:** Live Yahoo Finance requests route through `proxy.cors.dev` → `api.allorigins.win/raw` → `api.codetabs.com` with sticky routing, `60s` cooldowns on failures (`401`/`403`/`429`/`5xx`/network/invalid JSON), and JSON shape validation.
- **Rate-limit friendly caching:** Uses memory + `sessionStorage` TTL caching, reuses active bars for `Technical Consensus` when on `2Y`/`1D`, and lazily loads Watchlist mini-quotes (max concurrency `2`) when the **Watch** tab is opened.
- **Optional override:** Pass `?proxy=<encodedBaseUrl>` in the URL to prepend a custom CORS proxy URL.

---

## Market Data API

No API keys are required. Both **Server Mode** (`server/marketApi.mjs`, serving `/api/*`) and **Single-File Mode** (`src/services/browserMarketApi.ts`, using public CORS proxies with zero `/api/*` calls) share the same Yahoo Finance normalization, lookback clamping, and symbol sanitization helpers in `src/services/yahooCore.mjs` (with a client-side sample dataset fallback if live fetching fails).

### Server Mode Endpoints (`/api/*`)

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/chart` | Historical OHLCV bars and quote metadata (supports range/interval queries and `period1`/`period2` backfill windows) |
| `GET /api/search` | Ticker symbol search (`?q=...`) |
| `GET /api/quotes` | Batch mini-quotes and 5-day sparklines for the watchlist (`?symbols=...`) |
| `GET /api/health` | Health check returning cache entry count and server timestamp |

---

## Project Structure

```text
.github/workflows/
  pages.yml                # GitHub Actions workflow deploying dist-single/pulseta.html to Pages
vite.config.single.ts      # Single-file HTML build config (inlines CSS + IIFE JS, keeps Google Fonts)
server/
  index.mjs                # Standalone Node HTTP server serving dist/ and /api/*
  marketApi.mjs            # Yahoo Finance /api/* proxy, failover, Stooq fallback & TTL cache
src/
  App.tsx                  # Workspace layout, chart syncing, backfill & state
  components/
    TopBar.tsx             # Symbol search, live quote header, theme & drawer toggles
    ChartToolbar.tsx       # Ranges, intervals, chart types, indicators, range & compare
    DrawingRail.tsx        # Left drawing tool palette, magnet, undo & clear
    DrawingOverlay.tsx     # SVG drawing & manual range selection overlay
    PeriodPerformanceBar.tsx # Moving visible-window performance readout
    MainChart.tsx          # Primary lightweight-charts canvas, overlays & markers
    IndicatorPane.tsx      # Synchronized sub-pane charts with collision-safe axis ticks
    IndicatorsModal.tsx    # Catalog modal with search & trend/momentum/volatility presets
    IndicatorSettingsModal.tsx # Per-indicator parameter & color editor
    AnalysisDrawer.tsx     # Summary, Signals, Stats & Watchlist tabs
    InfoTooltip.tsx        # Portal-based hover/click-to-pin educational tooltips
  services/
    yahooCore.mjs          # Shared pure Yahoo chart/search/quote normalization & lookback limits
    yahooCore.d.mts        # TypeScript declarations for yahooCore.mjs
    browserMarketApi.ts    # Browser Yahoo client with public CORS proxy failover & TTL cache
    marketApi.ts           # Mode-switching API facade (/api/* vs browserMarketApi) & sample fallback
  ta/
    registry.ts            # Metadata & parameter definitions for all 44 indicators
    math.ts                # Core TA math primitives & Heikin Ashi conversion
    indicators.ts          # Computation engine for all 44 indicators
    analysis.ts            # Technical consensus, S/R, pivots, risk stats & volume profile
    patterns.ts            # Candlestick pattern detector
    education.ts           # Educational copy for indicators, signals, patterns & stats
  types/
    market.ts              # Shared TypeScript interfaces
  utils/
    format.ts              # Price, percent, volume, date, currency & CSV helpers
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus symbol search |
| `Shift + Drag` | Select a custom range on the chart |
| `Esc` | Exit active drawing tool / range selection / clear selection |
| Scroll / Drag | Zoom and pan synchronized chart panes |
