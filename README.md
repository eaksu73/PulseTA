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
- **Hide / Show All Indicators:** Temporarily toggle all visible overlays, Volume Profile, and sub-panes off and back on without losing indicator configuration or chart zoom/pan position (split `Indicators N | Eye` control on desktop/tablet, `⋯` More sheet + restore pill on mobile).
- **Continuous Left-Edge Backfill:** Panning toward the left edge fetches older historical windows in place without recreating charts or jumping the viewport.
- **Symbol Comparison Overlay:** Overlay a second ticker normalized to percentage return on the left scale.
- **Recent & Trending Search:** Symbol search displays saved recent lookups (`localStorage`, removable per chip or clearable) alongside lazy-loaded live Yahoo Finance US trending tickers.
- **Build Info & Themes:** Version/commit badge under the PulseTA logo opens build details; toggle between Dark and Light themes (persisted in `localStorage`) and export active OHLCV bars to CSV.

### Responsive Mobile & Tablet Experience
- **Adaptive Layouts:** Docked side drawer on desktop (`>= 1024px`), overlay drawer with backdrop on tablet (`768–1023px`), and full-width views via a 6-tab bottom navigation bar (`Chart`, `Summary`, `Signals`, `Stats`, `Info`, `Watch`) on phone (`< 768px`).
- **Hybrid `ChartToolbar`:** Single row on wide desktop, compact 2-row layout with horizontal scroll strips on narrowed PC/tablet (`640–1023px`), and a phone action bar with pinned `⋯` More bottom sheet on `< 640px`.
- **Touch-First Ergonomics:** Pointer Events for drawing and range drag, preserved chart pan/zoom across mobile tabs, adaptive educational bottom sheets on touch devices, and safe-area inset handling.

### 44 Technical Indicators
All indicators support parameter editing, custom colors, and quick presets (**Trend**, **Momentum**, **Volatility**):

| Category | Count | Indicators |
| :--- | :---: | :--- |
| **Overlays** | 17 | SMA, EMA, WMA, VWMA, HMA, DEMA, TEMA, VWAP, Bollinger Bands (BB), Keltner Channels (KC), Donchian Channels (DC), Ichimoku, Parabolic SAR (PSAR), Supertrend (ST), Linear Regression Channel (LinReg), Moving Average Envelope (Env), Pivot Points (Pivots) |
| **Oscillators** | 16 | RSI, MACD, Stochastic (Stoch), StochRSI, CCI, Williams %R (W%R), ROC, Momentum (MOM), ADX, Awesome Oscillator (AO), TRIX, Ultimate Oscillator (UO), Aroon, Money Flow Index (MFI), Elder Ray, Chaikin Oscillator |
| **Volume** | 6 | Volume, Volume Profile (VP), On-Balance Volume (OBV), Accumulation/Distribution (A/D), Chaikin Money Flow (CMF), Force Index (FI) |
| **Volatility** | 5 | ATR, Historical Volatility (HV), Bollinger Band Width (BBW), Bollinger %B (%B), Ulcer Index (UI) |

### Analysis Drawer
- **Summary:** Stationary `2Y` daily **Technical Consensus** gauge aggregating 10 oscillators and 14 moving averages so ratings remain consistent when switching chart timeframes or panning. For equities, pairs directly with a **Wall Street Sentiment** comparison card (Buy/Hold/Sell counts, `1.0–5.0` consensus score, mean price target & upside %, top covering firms, Trading Central valuation, and `Full Analyst View →` shortcut).
- **Signals:** Automated **Support & Resistance Zones**, **Pivot Points** (Standard, Fibonacci, Camarilla, Woodie), and **Candlestick Pattern** detection with click-to-focus on the chart.
- **Stats:** **52-Week Range** bar plus 12 risk/return metrics: `Period Return`, `Ann. Return`, `Ann. Volatility`, `Max Drawdown`, `Sharpe (est.)`, `Green Bars`, `Best Bar`, `Worst Bar`, `Avg Volume`, `Rel. Volume`, `ATR (14) %`, and `Bars Analyzed`.
- **Info (Company Information, Analysts & Financials):** Organized into three sub-tabs:
  - **Overview:** Company bio, sector/industry, CEO, employees, upcoming earnings & ex-dividend dates, valuation & key metrics grid, profitability/growth bars, cash vs. debt health bar, and analyst consensus & price target range.
  - **Analysts:** Wall Street consensus score & **4-Month Consensus Trend** stacked SVG chart, **Independent Research** (**Trading Central** valuation + **Argus Research** ticker report excerpt), filterable firm-by-firm ratings (`By Firm` / `Actions`, `All / Buy / Hold / Sell / Major Banks`) linked to official firm research pages (42 institutions), **Top-Ranked Analysts** directory (10 notable analysts with firm, sector, and TipRanks profile links), and 9 per-ticker global analyst platform deep links (`Yahoo Analysis`, `TradingView`, `TipRanks`, `Stock Analysis`, `Seeking Alpha`, `MarketWatch`, `Zacks`, `Finviz`, `WSJ`).
  - **Financials:** Annual/quarterly Income Statement, Balance Sheet, and Cash Flow with interactive SVG grouped bar charts and compact sticky-column tables.
  - Includes an expandable **`FinancialsModal`** (full-width on desktop, sheet on mobile) covering **Income Statement**, **Balance Sheet**, **Cash Flow**, **Analysts**, and **Profile & Officers** with `YoY`/`QoQ` % changes and CSV export. Gracefully adapts for ETFs/funds and non-equity instruments (indices, crypto, forex).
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
Compiles TypeScript, builds static assets into `dist/`, and serves both the app and `/api/*` at `http://localhost:4173` (override port with `PORT`; set `HOST=0.0.0.0` to expose on your local LAN):
```bash
npm run build
npm start
```

### Preview Build
```bash
npm run preview
```

### Standalone Single-File HTML Build
Bundles the entire app (inline `<style>` CSS + classic IIFE `<script>` JS) into a single self-contained file at `dist-single/pulseta.html` (~750 kB raw / ~218 kB gzipped) with no server backend required:
```bash
npm run build:single
```
- **Zero backend, static & `file://` ready:** Serve `dist-single/pulseta.html` from any static HTTP server or open it directly via `file://`. Google Fonts `<link>` tags are preserved; all `localStorage` and `sessionStorage` writes are guarded for restricted contexts.
- **Public CORS proxy failover:** Live Yahoo Finance requests route through `proxy.cors.dev` → `api.allorigins.win/raw` → `api.codetabs.com` with sticky routing, `60s` cooldowns on failures (`401`/`403`/`429`/`5xx`/network/invalid JSON), and JSON shape validation.
- **Company financials & insights in standalone mode:** Fetches crumb-free Yahoo `fundamentals-timeseries` + `v1/finance/search` + `ws/insights/v1` through the proxy chain to render full annual/quarterly statements, derived valuation/profitability ratios, **Trading Central** fair-value valuation, **Argus Research** report excerpts, and global analyst platform deep links, while enriching company/fund bios directly from Wikipedia’s CORS-enabled API (`origin=*`, zero proxy). Fields requiring an authenticated Yahoo `quoteSummary` session (individual firm-by-firm rating history, 4-month consensus trend, executives, next earnings date, and analyst price targets) remain server-mode only.
- **Rate-limit friendly caching:** Uses memory + `sessionStorage` TTL caching, reuses active bars for `Technical Consensus` when on `2Y`/`1D`, and lazily loads Watchlist mini-quotes, Yahoo trending tickers, and Company Info only when opened.
- **Optional override:** Pass `?proxy=<encodedBaseUrl>` in the URL to prepend a custom CORS proxy URL.

---

## Market Data API

No API keys are required. Both **Server Mode** (`server/marketApi.mjs`, serving `/api/*`) and **Single-File Mode** (`src/services/browserMarketApi.ts`, using public CORS proxies with zero `/api/*` calls) share the same Yahoo Finance normalization, lookback clamping, and symbol sanitization helpers in `src/services/yahooCore.mjs` (with a client-side sample dataset fallback if live fetching fails).

### Server Mode Endpoints (`/api/*`)

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/chart` | Historical OHLCV bars and quote metadata (supports range/interval queries and `period1`/`period2` backfill windows) |
| `GET /api/search` | Ticker symbol search (`?q=...`) |
| `GET /api/trending` | Live Yahoo Finance US trending tickers |
| `GET /api/quotes` | Batch mini-quotes and 5-day sparklines for the watchlist (`?symbols=...`) |
| `GET /api/fundamentals` | Company profile, key metrics, analyst targets, and annual/quarterly financial statements (`?symbol=...&refresh=1`) |
| `GET /api/health` | Health check returning cache entry count and server timestamp |

---

## Project Structure

```text
.github/workflows/
  pages.yml                # GitHub Actions workflow deploying dist-single/pulseta.html to Pages
buildInfo.mjs              # Build metadata injector (version, commit, builtAt, mode)
vite.config.single.ts      # Single-file HTML build config (inlines CSS + IIFE JS, keeps Google Fonts)
server/
  index.mjs                # Standalone Node HTTP server serving dist/ and /api/* (PORT & HOST env vars)
  marketApi.mjs            # Yahoo Finance /api/* proxy, crumb cache, failover & TTL cache
src/
  App.tsx                  # Workspace layout, chart syncing, backfill, lazy fundamentals & state
  hooks/
    useViewport.ts         # Responsive breakpoint & touch detection hook
  components/
    TopBar.tsx             # Symbol search (recent + trending), build info, live quote header & toggles
    ChartToolbar.tsx       # Hybrid responsive toolbar, indicator visibility toggle & More sheet
    HorizontalScrollStrip.tsx # Wheel-friendly horizontal scroll strip with edge chevrons
    MobileBottomNav.tsx    # 6-tab phone bottom navigation bar
    DrawingRail.tsx        # Vertical (desktop/tablet) & horizontal (phone) drawing tool palette
    DrawingOverlay.tsx     # Pointer-event drawing & manual range selection overlay
    PeriodPerformanceBar.tsx # Moving visible-window performance readout
    MainChart.tsx          # Primary lightweight-charts canvas, overlays, markers & restore pill
    IndicatorPane.tsx      # Synchronized sub-pane charts with collision-safe axis ticks
    IndicatorsModal.tsx    # Catalog modal with search & trend/momentum/volatility presets
    IndicatorSettingsModal.tsx # Per-indicator parameter & color editor
    AnalysisDrawer.tsx     # Summary (+ Wall Street card), Signals, Stats, Info & Watchlist tabs
    CompanyPanel.tsx       # Company overview, Analysts & Financials sub-tabs
    AnalystsView.tsx       # Wall Street consensus, 4M trend, firm ratings, notable analysts & links
    FinancialsModal.tsx    # Full-view statements, Analysts table, officers & CSV export
    financialsHelpers.tsx  # Shared statement definitions & pure inline SVG grouped bar chart
    InfoTooltip.tsx        # Adaptive desktop popover / mobile educational bottom sheet
  data/
    analystDirectory.ts    # 42 global research firms, 10 notable analysts & platform deep links
  services/
    yahooCore.mjs          # Shared pure Yahoo chart/search/trending/fundamentals normalizers
    yahooCore.d.mts        # TypeScript declarations for yahooCore.mjs
    browserMarketApi.ts    # Browser Yahoo client with public CORS proxy failover & TTL cache
    marketApi.ts           # Mode-switching API facade (/api/* vs browserMarketApi) & sample fallback
  ta/
    registry.ts            # Metadata & parameter definitions for all 44 indicators
    math.ts                # Core TA math primitives & Heikin Ashi conversion
    indicators.ts          # Computation engine for all 44 indicators
    analysis.ts            # Technical consensus, S/R, pivots, risk stats & volume profile
    patterns.ts            # Candlestick pattern detector
    education.ts           # Educational copy for indicators, signals, patterns, stats & fundamentals
  types/
    market.ts              # Shared TypeScript interfaces
  utils/
    format.ts              # Price, percent, volume, compact money, ratios, date & CSV helpers
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus symbol search |
| `Shift + Drag` | Select a custom range on the chart |
| `Esc` | Exit active drawing tool / range selection / clear selection / close modals |
| Scroll / Drag | Zoom and pan synchronized chart panes |

---

## License

MIT License — see [LICENSE.md](LICENSE.md) for the PulseTA license and third-party open-source notices (`lightweight-charts`, `fancy-canvas`, `lucide-react`, `react`, `react-dom`, `tailwindcss`, `vite`, `typescript`, and fonts).
