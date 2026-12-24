import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, LogicalRange, SeriesType, Time } from 'lightweight-charts';
import { AlertCircle, RefreshCw } from 'lucide-react';
import type {
  ActiveIndicator,
  ChartPayload,
  ChartType,
  ComputedIndicator,
  DrawingObject,
  DrawingTool,
  IndicatorDef,
  MiniQuote,
  TimeRangeSelection,
} from './types/market';
import { fetchChartData, fetchMiniQuotes, generateSampleDataset } from './services/marketApi';
import { INDICATOR_MAP, getDefaultParams } from './ta/registry';
import { computeIndicator } from './ta/indicators';
import { detectCandlestickPatterns } from './ta/patterns';
import {
  computePeriodPerformance,
  computeRiskStats,
  computeTechnicalSummary,
  computeVolumeProfile,
  detectSupportResistance,
} from './ta/analysis';
import { exportBarsToCsv, formatRelativeTime } from './utils/format';
import { TopBar } from './components/TopBar';
import { ChartToolbar } from './components/ChartToolbar';
import { DrawingRail } from './components/DrawingRail';
import { PeriodPerformanceBar } from './components/PeriodPerformanceBar';
import { MainChart } from './components/MainChart';
import { IndicatorPane } from './components/IndicatorPane';
import { IndicatorsModal } from './components/IndicatorsModal';
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';
import { AnalysisDrawer, type AnalysisTabId } from './components/AnalysisDrawer';

const DEFAULT_INTERVAL: Record<string, string> = {
  '1d': '5m',
  '5d': '15m',
  '1mo': '1d',
  '3mo': '1d',
  '6mo': '1d',
  ytd: '1d',
  '1y': '1d',
  '2y': '1d',
  '5y': '1wk',
  '10y': '1wk',
  max: '1mo',
};

const DEFAULT_INDICATORS: ActiveIndicator[] = [
  { uid: 'def_ema20', id: 'ema', params: { period: 20, source: 'close' }, color: '#f59e0b', visible: true },
  { uid: 'def_sma50', id: 'sma', params: { period: 50, source: 'close' }, color: '#3b82f6', visible: true },
  { uid: 'def_rsi14', id: 'rsi', params: { period: 14 }, color: '#a78bfa', visible: true, paneHeight: 128 },
];

const DEFAULT_WATCHLIST = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'QQQ'];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [symbol, setSymbol] = useState<string>('^IXIC');
  const [range, setRange] = useState<string>('1y');
  const [interval, setIntervalState] = useState<string>('1d');
  const [chartType, setChartType] = useState<ChartType>('candlestick');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => readStorage('pulseta:theme', 'dark'));

  const [payload, setPayload] = useState<ChartPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [indicators, setIndicators] = useState<ActiveIndicator[]>(() =>
    readStorage('pulseta:indicators', DEFAULT_INDICATORS),
  );
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [editingUid, setEditingUid] = useState<string | null>(null);

  const [showPatterns, setShowPatterns] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() => readStorage('pulseta:drawerOpen', true));
  const [drawerTab, setDrawerTab] = useState<AnalysisTabId>('summary');
  const [focusTime, setFocusTime] = useState<number | null>(null);
  const [rangeSelectMode, setRangeSelectMode] = useState(false);
  const [timeSelection, setTimeSelection] = useState<TimeRangeSelection | null>(null);

  const [compareSymbol, setCompareSymbol] = useState<string | null>(null);
  const [comparePayload, setComparePayload] = useState<ChartPayload | null>(null);

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnet, setMagnet] = useState(false);
  const [drawingsBySymbol, setDrawingsBySymbol] = useState<Record<string, DrawingObject[]>>(() =>
    readStorage('pulseta:drawings', {}),
  );

  const [watchlist, setWatchlist] = useState<string[]>(() => readStorage('pulseta:watchlist', DEFAULT_WATCHLIST));
  const [watchlistQuotes, setWatchlistQuotes] = useState<MiniQuote[]>([]);
  const [resetSignal, setResetSignal] = useState(0);

  // Chart synchronization registry
  const chartsRef = useRef<
    Map<string, { chart: IChartApi; series: ISeriesApi<SeriesType> | null; valueByTime?: Map<number, number> }>
  >(new Map());
  const syncingRangeRef = useRef(false);
  const syncingCrosshairRef = useRef(false);
  const loadReqIdRef = useRef(0);

  const registerChart = useCallback(
    (
      id: string,
      chart: IChartApi | null,
      series: ISeriesApi<SeriesType> | null,
      valueByTime?: Map<number, number>,
    ) => {
      if (!chart) chartsRef.current.delete(id);
      else chartsRef.current.set(id, { chart, series, valueByTime });
    },
    [],
  );

  const handleLogicalRangeChange = useCallback((sourceId: string, rangeVal: LogicalRange | null) => {
    if (!rangeVal || syncingRangeRef.current) return;
    if (!Number.isFinite(rangeVal.from) || !Number.isFinite(rangeVal.to) || rangeVal.to <= rangeVal.from) return;
    syncingRangeRef.current = true;
    try {
      for (const [id, entry] of chartsRef.current.entries()) {
        if (id === sourceId) continue;
        try {
          entry.chart.timeScale().setVisibleLogicalRange(rangeVal);
        } catch {
          // ignore if chart unmounting
        }
      }
    } finally {
      syncingRangeRef.current = false;
    }
  }, []);

  const handleHoverTime = useCallback((sourceId: string, time: Time | null) => {
    if (syncingCrosshairRef.current) return;
    syncingCrosshairRef.current = true;
    try {
      const tNum = time != null ? Number(time) : null;
      for (const [id, entry] of chartsRef.current.entries()) {
        if (id === sourceId) continue;
        try {
          if (time == null || tNum == null || !Number.isFinite(tNum)) {
            entry.chart.clearCrosshairPosition();
          } else if (entry.series) {
            const val = entry.valueByTime?.get(tNum);
            if (val != null && Number.isFinite(val)) {
              entry.chart.setCrosshairPosition(val, time, entry.series);
            } else {
              entry.chart.clearCrosshairPosition();
            }
          }
        } catch {
          // ignore if chart unmounting
        }
      }
    } finally {
      syncingCrosshairRef.current = false;
    }
  }, []);

  // Theme application
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
    localStorage.setItem('pulseta:theme', JSON.stringify(theme));
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('pulseta:indicators', JSON.stringify(indicators));
  }, [indicators]);

  useEffect(() => {
    localStorage.setItem('pulseta:watchlist', JSON.stringify(watchlist));
  }, [watchlist]);

  useEffect(() => {
    localStorage.setItem('pulseta:drawings', JSON.stringify(drawingsBySymbol));
  }, [drawingsBySymbol]);

  useEffect(() => {
    localStorage.setItem('pulseta:drawerOpen', JSON.stringify(drawerOpen));
  }, [drawerOpen]);

  // Load main chart data (with race-condition guard for rapid ticker/timeframe switches)
  const loadChart = useCallback(
    async (sym: string, rng: string, iv: string, refresh = false) => {
      const reqId = ++loadReqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const data = await fetchChartData(sym, rng, iv, refresh);
        if (reqId === loadReqIdRef.current) {
          setFocusTime(null);
          setTimeSelection(null);
          setPayload(data);
        }
      } catch (err) {
        if (reqId === loadReqIdRef.current) {
          setError(err instanceof Error ? err.message : `Failed to load ${sym}`);
        }
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    loadChart(symbol, range, interval, false);
  }, [symbol, range, interval, loadChart]);

  // Load comparison ticker
  useEffect(() => {
    if (!compareSymbol) {
      setComparePayload(null);
      return;
    }
    let cancelled = false;
    fetchChartData(compareSymbol, range, interval, false)
      .then((d) => {
        if (!cancelled) setComparePayload(d);
      })
      .catch(() => {
        if (!cancelled) setComparePayload(null);
      });
    return () => {
      cancelled = true;
    };
  }, [compareSymbol, range, interval]);

  // Refresh watchlist quotes periodically
  useEffect(() => {
    if (!watchlist.length) {
      setWatchlistQuotes([]);
      return;
    }
    let cancelled = false;
    const run = async () => {
      const data = await fetchMiniQuotes(watchlist);
      if (!cancelled) setWatchlistQuotes(data);
    };
    run();
    const t = window.setInterval(run, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [watchlist]);

  const bars = payload?.bars || [];
  const quote = payload?.quote || null;

  // Compute all active indicators with per-uid structural caching so adding/removing
  // one indicator does NOT rebuild MainChart or sibling sub-panes.
  const computedCacheRef = useRef<Map<string, { sig: string; comp: ComputedIndicator }>>(new Map());
  const computedIndicators = useMemo(() => {
    const cache = computedCacheRef.current;
    const activeUids = new Set<string>();
    const out: ComputedIndicator[] = [];
    for (const cfg of indicators) {
      if (!cfg.visible) continue;
      activeUids.add(cfg.uid);
      const sig = `${cfg.id}|${cfg.color}|${JSON.stringify(cfg.params)}`;
      const hit = cache.get(cfg.uid);
      if (hit && hit.sig === sig && hit.comp._barsRef === bars) {
        out.push(hit.comp);
        continue;
      }
      const comp = computeIndicator(bars, cfg);
      if (comp) {
        const tagged = Object.assign(comp, { _barsRef: bars });
        cache.set(cfg.uid, { sig, comp: tagged });
        out.push(tagged);
      }
    }
    for (const uid of cache.keys()) {
      if (!activeUids.has(uid)) cache.delete(uid);
    }
    return out;
  }, [bars, indicators]);

  const prevOverlaysRef = useRef<ComputedIndicator[]>([]);
  const overlays = useMemo(() => {
    const next = computedIndicators.filter((c) => c.def.placement === 'main');
    const prev = prevOverlaysRef.current;
    if (prev.length === next.length && prev.every((item, i) => item === next[i])) {
      return prev;
    }
    prevOverlaysRef.current = next;
    return next;
  }, [computedIndicators]);

  const panes = useMemo(
    () => computedIndicators.filter((c) => c.def.placement === 'pane'),
    [computedIndicators],
  );
  const vpIndicator = useMemo(
    () => indicators.find((a) => a.id === 'vp' && a.visible) || null,
    [indicators],
  );
  const volumeProfile = useMemo(() => {
    if (!vpIndicator || !bars.length) return null;
    return computeVolumeProfile(bars, Number(vpIndicator.params.bins) || 28);
  }, [vpIndicator, bars]);

  const hasVolumePane = panes.some((p) => p.def.id === 'volume');

  // Automated TA Analytics
  const patterns = useMemo(() => detectCandlestickPatterns(bars), [bars]);
  const summary = useMemo(() => computeTechnicalSummary(bars), [bars]);
  const srLevels = useMemo(() => detectSupportResistance(bars), [bars]);
  const stats = useMemo(
    () =>
      computeRiskStats(
        bars,
        quote?.fiftyTwoWeekLow ?? null,
        quote?.fiftyTwoWeekHigh ?? null,
        payload?.isIntraday ?? false,
      ),
    [bars, quote, payload?.isIntraday],
  );

  // Selected timeframe performance (1D uses prior-day close baseline to match TopBar)
  const fullPeriodPerf = useMemo(() => {
    const labelMap: Record<string, string> = {
      '1d': '1D', '5d': '5D', '1mo': '1M', '3mo': '3M', '6mo': '6M',
      ytd: 'YTD', '1y': '1Y', '2y': '2Y', '5y': '5Y', '10y': '10Y', max: 'MAX',
    };
    return computePeriodPerformance(bars, {
      label: labelMap[range] || range.toUpperCase(),
      isCustom: false,
      isIntraday: payload?.isIntraday ?? false,
      baselinePrice: range === '1d' ? quote?.previousClose ?? null : null,
    });
  }, [bars, range, quote?.previousClose, payload?.isIntraday]);

  // Handlers
  const handleChangeRange = (nextRange: string) => {
    setRange(nextRange);
    setIntervalState(DEFAULT_INTERVAL[nextRange] || '1d');
  };

  const handleAddIndicator = (def: IndicatorDef) => {
    const uid = `${def.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setIndicators((prev) => [
      ...prev,
      {
        uid,
        id: def.id,
        params: getDefaultParams(def),
        color: def.defaultColor,
        visible: true,
        paneHeight: def.placement === 'pane' ? 128 : undefined,
      },
    ]);
  };

  const handleRemoveIndicator = (uid: string) => {
    setIndicators((prev) => prev.filter((a) => a.uid !== uid));
  };

  const handleSaveIndicator = (uid: string, params: Record<string, number | string>, color: string) => {
    setIndicators((prev) => prev.map((a) => (a.uid === uid ? { ...a, params, color } : a)));
  };

  const handleApplyPreset = (preset: 'trend' | 'momentum' | 'volatility' | 'clear') => {
    if (preset === 'clear') {
      setIndicators([]);
      return;
    }
    const stamp = Date.now();
    if (preset === 'trend') {
      setIndicators([
        { uid: `p_ema20_${stamp}`, id: 'ema', params: { period: 20, source: 'close' }, color: '#f59e0b', visible: true },
        { uid: `p_sma50_${stamp}`, id: 'sma', params: { period: 50, source: 'close' }, color: '#3b82f6', visible: true },
        { uid: `p_sma200_${stamp}`, id: 'sma', params: { period: 200, source: 'close' }, color: '#a855f7', visible: true },
        { uid: `p_st_${stamp}`, id: 'supertrend', params: { period: 10, mult: 3 }, color: '#10b981', visible: true },
        { uid: `p_adx_${stamp}`, id: 'adx', params: { period: 14 }, color: '#f59e0b', visible: true, paneHeight: 128 },
      ]);
    } else if (preset === 'momentum') {
      setIndicators([
        { uid: `p_ema21_${stamp}`, id: 'ema', params: { period: 21, source: 'close' }, color: '#06b6d4', visible: true },
        { uid: `p_rsi_${stamp}`, id: 'rsi', params: { period: 14 }, color: '#a78bfa', visible: true, paneHeight: 120 },
        { uid: `p_macd_${stamp}`, id: 'macd', params: { fast: 12, slow: 26, signal: 9 }, color: '#3b82f6', visible: true, paneHeight: 132 },
        { uid: `p_stoch_${stamp}`, id: 'stoch', params: { kPeriod: 14, kSmooth: 3, dPeriod: 3 }, color: '#38bdf8', visible: true, paneHeight: 120 },
      ]);
    } else {
      setIndicators([
        { uid: `p_bb_${stamp}`, id: 'bb', params: { period: 20, mult: 2, source: 'close' }, color: '#60a5fa', visible: true },
        { uid: `p_vp_${stamp}`, id: 'vp', params: { bins: 28 }, color: '#6366f1', visible: true },
        { uid: `p_atr_${stamp}`, id: 'atr', params: { period: 14 }, color: '#f97316', visible: true, paneHeight: 120 },
        { uid: `p_bbw_${stamp}`, id: 'bbw', params: { period: 20, mult: 2 }, color: '#38bdf8', visible: true, paneHeight: 112 },
      ]);
    }
    setIndicatorsOpen(false);
  };

  const currentDrawings = drawingsBySymbol[symbol] || [];
  const handleAddDrawing = (d: DrawingObject) => {
    setDrawingsBySymbol((prev) => ({
      ...prev,
      [symbol]: [...(prev[symbol] || []), d],
    }));
  };
  const handleUndoDrawing = () => {
    setDrawingsBySymbol((prev) => {
      const list = prev[symbol] || [];
      return { ...prev, [symbol]: list.slice(0, -1) };
    });
  };
  const handleClearDrawings = () => {
    setDrawingsBySymbol((prev) => ({ ...prev, [symbol]: [] }));
  };

  const toggleWatch = () => {
    setWatchlist((prev) => (prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [symbol, ...prev]));
  };

  const editingIndicator = editingUid ? indicators.find((a) => a.uid === editingUid) || null : null;

  const compareSeries = useMemo(() => {
    if (!compareSymbol || !comparePayload?.bars.length) return null;
    return { symbol: compareSymbol, color: '#f59e0b', bars: comparePayload.bars };
  }, [compareSymbol, comparePayload]);

  // Escape key returns to crosshair mode / cancels range select / clears selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeTool !== 'cursor') {
        setActiveTool('cursor');
      } else if (rangeSelectMode) {
        setRangeSelectMode(false);
      } else if (timeSelection) {
        setTimeSelection(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, rangeSelectMode, timeSelection]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-bg text-fg">
      <TopBar
        quote={quote}
        symbol={symbol}
        loading={loading}
        theme={theme}
        drawerOpen={drawerOpen}
        isWatched={watchlist.includes(symbol)}
        onSelectSymbol={(s) => setSymbol(s)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleDrawer={() => setDrawerOpen((v) => !v)}
        onToggleWatch={toggleWatch}
        onRefresh={() => loadChart(symbol, range, interval, true)}
      />

      <ChartToolbar
        range={range}
        interval={interval}
        chartType={chartType}
        activeIndicatorCount={indicators.filter((a) => a.visible).length}
        showPatterns={showPatterns}
        rangeSelectMode={rangeSelectMode}
        compareSymbol={compareSymbol}
        onChangeRange={handleChangeRange}
        onChangeInterval={(iv) => setIntervalState(iv)}
        onChangeChartType={setChartType}
        onOpenIndicators={() => setIndicatorsOpen(true)}
        onTogglePatterns={() => setShowPatterns((v) => !v)}
        onToggleRangeSelect={() => {
          setActiveTool('cursor');
          setRangeSelectMode((v) => !v);
        }}
        onSetCompare={(s) => setCompareSymbol(s)}
        onExportCsv={() => bars.length && exportBarsToCsv(symbol, range, interval, bars)}
        onResetView={() => setResetSignal((n) => n + 1)}
      />

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <DrawingRail
          activeTool={activeTool}
          magnet={magnet}
          drawingCount={currentDrawings.length}
          onSelectTool={(t) => {
            setRangeSelectMode(false);
            setActiveTool(t);
          }}
          onToggleMagnet={() => setMagnet((m) => !m)}
          onUndo={handleUndoDrawing}
          onClearAll={handleClearDrawings}
        />

        {/* Charts Column */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
          <PeriodPerformanceBar
            performance={fullPeriodPerf}
            hasSelection={Boolean(timeSelection)}
            currency={quote?.currency || 'USD'}
            priceHint={quote?.priceHint ?? 2}
            intraday={payload?.isIntraday ?? false}
            loading={loading}
            rangeSelectMode={rangeSelectMode}
            onClearSelection={() => setTimeSelection(null)}
            onOpenStats={() => {
              setDrawerOpen(true);
              setDrawerTab('stats');
            }}
          />
          {/* Error Banner */}
          {error && (
            <div className="absolute top-3 right-20 z-30 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-bear/15 border border-bear/40 text-xs backdrop-blur-md shadow-lg">
              <AlertCircle className="w-4 h-4 text-bear shrink-0" />
              <span className="text-fg">{error}</span>
              <button
                type="button"
                onClick={() => loadChart(symbol, range, interval, true)}
                className="px-2 py-0.5 rounded bg-surface hover:bg-surface-hover text-fg font-medium"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPayload(generateSampleDataset(symbol));
                }}
                className="px-2 py-0.5 rounded bg-accent text-white font-medium"
              >
                Load sample
              </button>
            </div>
          )}

          {/* Subtle loading indicator */}
          {loading && (
            <div className="absolute top-0 left-0 right-0 h-[2px] z-30 bg-accent/20 overflow-hidden">
              <div className="h-full w-1/3 bg-accent animate-pulse" />
            </div>
          )}

          {bars.length > 0 ? (
            <>
              <MainChart
                symbol={quote?.symbol || symbol}
                bars={bars}
                chartType={chartType}
                theme={theme}
                intraday={payload?.isIntraday ?? false}
                priceHint={quote?.priceHint ?? 2}
                showTimeAxis={panes.length === 0}
                showVolumeOverlay={!hasVolumePane}
                overlays={overlays}
                patterns={patterns}
                showPatterns={showPatterns}
                focusTime={focusTime}
                volumeProfile={volumeProfile}
                compare={compareSeries}
                activeTool={activeTool}
                rangeSelectMode={rangeSelectMode}
                timeSelection={timeSelection}
                magnet={magnet}
                drawings={currentDrawings}
                onAddDrawing={handleAddDrawing}
                onToolComplete={() => setActiveTool('cursor')}
                onTimeSelectionChange={setTimeSelection}
                onRangeSelectComplete={() => setRangeSelectMode(false)}
                onConfigureIndicator={(uid) => setEditingUid(uid)}
                onRemoveIndicator={handleRemoveIndicator}
                onClearCompare={() => setCompareSymbol(null)}
                registerChart={registerChart}
                onLogicalRangeChange={handleLogicalRangeChange}
                onHoverTime={handleHoverTime}
                resetSignal={resetSignal}
              />

              {/* Synchronized Sub-Panes */}
              {panes.map((pane, idx) => (
                <IndicatorPane
                  key={pane.uid}
                  indicator={pane}
                  bars={bars}
                  theme={theme}
                  height={
                    Math.min(
                      160,
                      Math.max(100, indicators.find((a) => a.uid === pane.uid)?.paneHeight || 124),
                    )
                  }
                  showTimeAxis={idx === panes.length - 1}
                  intraday={payload?.isIntraday ?? false}
                  registerChart={registerChart}
                  onLogicalRangeChange={handleLogicalRangeChange}
                  onHoverTime={handleHoverTime}
                  onConfigure={(uid) => setEditingUid(uid)}
                  onRemove={handleRemoveIndicator}
                />
              ))}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-fg-subtle">
              {loading ? (
                <>
                  <RefreshCw className="w-6 h-6 animate-spin text-accent" />
                  <span className="text-xs">Loading live market data for {symbol}…</span>
                </>
              ) : (
                <span className="text-xs">No chart bars available. Try searching another ticker or retry.</span>
              )}
            </div>
          )}
        </main>

        <AnalysisDrawer
          open={drawerOpen}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          quote={quote}
          bars={bars}
          summary={summary}
          patterns={patterns}
          srLevels={srLevels}
          stats={stats}
          watchlistQuotes={watchlistQuotes}
          activeSymbol={symbol}
          onClose={() => setDrawerOpen(false)}
          onFocusPattern={(t) => {
            setShowPatterns(true);
            setFocusTime(t);
          }}
          onSelectSymbol={(s) => setSymbol(s)}
          onRemoveWatch={(s) => setWatchlist((prev) => prev.filter((x) => x !== s))}
        />
      </div>

      {/* Minimal Bottom Status Strip */}
      <footer className="h-[24px] shrink-0 px-3 bg-surface border-t border-border flex items-center justify-between text-[10px] text-fg-subtle select-none">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${payload?.source.includes('Sample') ? 'bg-warn' : 'bg-bull'}`} />
            {payload ? `${payload.source}${payload.cached ? ' (cached)' : ' · Live'}` : 'Connecting…'}
          </span>
          {payload && <span>Updated {formatRelativeTime(payload.fetchedAt)}</span>}
          {bars.length > 0 && <span className="font-mono">{bars.length} bars</span>}
          {activeTool !== 'cursor' && (
            <span className="text-accent font-medium">
              Drawing: {activeTool} (Esc to cancel)
            </span>
          )}
        </div>
        <div className="hidden sm:flex items-center gap-3">
          <span>
            {INDICATOR_MAP.size} indicators ready
          </span>
          <span>
            <kbd className="font-mono">/</kbd> search · Scroll to zoom · Drag to pan
          </span>
        </div>
      </footer>

      <IndicatorsModal
        open={indicatorsOpen}
        active={indicators}
        onClose={() => setIndicatorsOpen(false)}
        onAdd={handleAddIndicator}
        onRemove={handleRemoveIndicator}
        onConfigure={(uid) => setEditingUid(uid)}
        onApplyPreset={handleApplyPreset}
      />

      <IndicatorSettingsModal
        indicator={editingIndicator}
        onClose={() => setEditingUid(null)}
        onSave={handleSaveIndicator}
      />
    </div>
  );
}

export default App;
