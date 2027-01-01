import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, LogicalRange, SeriesType, Time } from 'lightweight-charts';
import { AlertCircle, Bell, RefreshCw, Undo2, X } from 'lucide-react';
import type {
  ActiveIndicator,
  Bar,
  ChartPayload,
  ChartType,
  ComputedIndicator,
  DivergenceSignal,
  DrawingObject,
  DrawingTool,
  FundamentalsPayload,
  IndicatorDef,
  MiniQuote,
  PatternMatch,
  PivotMethod,
  TechnicalSummary,
  TimeRangeSelection,
} from './types/market';
import type { AuthUser, PriceAlert, SavedLayout, WorkspaceSnapshot } from './types/workspace';
import {
  IS_SINGLE_FILE,
  fetchChartData,
  fetchChartWindow,
  fetchFundamentals,
  fetchMiniQuotes,
  generateSampleDataset,
  getBackfillChunkSeconds,
  mergeBars,
} from './services/marketApi';
import {
  changeAccountPassword,
  fetchAuthMe,
  fetchWorkspace,
  loginAccount,
  logoutAccount,
  registerAccount,
  saveWorkspace,
} from './services/authApi';
import { clampIntervalForRange, getWarmupLookbackSeconds } from './services/yahooCore.mjs';
import { INDICATOR_MAP, getDefaultParams } from './ta/registry';
import { computeIndicator } from './ta/indicators';
import { computeRsi } from './ta/math';
import { detectCandlestickPatterns } from './ta/patterns';
import {
  computeBenchmarkComparison,
  computePeriodPerformance,
  computePivotLevels,
  computeRiskStats,
  computeSqueezeReadiness,
  computeTechnicalSummary,
  computeVolumeProfile,
  detectConfluenceZones,
  detectDivergences,
  detectSupportResistance,
  resampleBarsToMonthly,
  resampleBarsToWeekly,
} from './ta/analysis';
import { exportBarsToCsv, formatRelativeTime } from './utils/format';
import { decodeWorkspaceShareHash, encodeWorkspaceShareHash } from './utils/workspaceUrl';
import { evaluateAlertsForSymbol, formatAlertLabel } from './utils/alerts';
import {
  addPinnedDivergence,
  addPinnedPattern,
  computeTabHistoryAction,
  enterSignalInspection,
  patternKey,
  popViewHistory,
  pushViewHistory,
  removePinnedDivergence,
  removePinnedPattern,
  resolveVisibleDivergences,
  shiftLogicalRange,
  shiftViewHistory,
  type IndicatorUndoSnapshot,
  type LogicalViewRange,
  type PulsetaHistoryState,
  type SignalInspectionSnapshot,
  type SignalInspectionState,
  type ViewHistoryEntry,
  type ViewportCommand,
} from './utils/viewHistory';
import { TopBar } from './components/TopBar';
import { ChartToolbar } from './components/ChartToolbar';
import { DrawingRail } from './components/DrawingRail';
import { DrawingPropertiesPopover } from './components/DrawingPropertiesPopover';
import { AlertsPopover } from './components/AlertsPopover';
import { AuthModal } from './components/AuthModal';
import { PeriodPerformanceBar } from './components/PeriodPerformanceBar';
import { MainChart, type PlottedPriceLine } from './components/MainChart';
import { IndicatorPane } from './components/IndicatorPane';
import { IndicatorsModal } from './components/IndicatorsModal';
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';
import { AnalysisDrawer, type AnalysisTabId, type DrawerTextSize } from './components/AnalysisDrawer';
import type { CompanySubTabId, OpenFinancialsModalOptions } from './components/CompanyPanel';
import { FinancialsModal, type FinancialsModalTabId } from './components/FinancialsModal';
import { MobileBottomNav, type MobileTabId } from './components/MobileBottomNav';
import { useViewport } from './hooks/useViewport';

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

const INDICATOR_COLOR_CYCLE = [
  '#3b82f6', '#f59e0b', '#a855f7', '#06b6d4', '#22c55e',
  '#ec4899', '#ef4444', '#14b8a6', '#eab308', '#94a3b8',
];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors in restricted file:// or private browsing contexts
  }
}

function getInitialSymbolFromUrl(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get('symbol')?.trim().toUpperCase();
    if (raw && /^[A-Z0-9^.=_-]{1,20}$/.test(raw)) return raw;
  } catch {
    // ignore URL parsing errors
  }
  return '^IXIC';
}

function getInitialSharedState() {
  try {
    return decodeWorkspaceShareHash(window.location.hash);
  } catch {
    return null;
  }
}

export function App() {
  const { isCompact, isPhone, isMobile, isTablet, isDesktop, isWideDesktop, isTouch } = useViewport();
  const initialSharedRef = useRef(getInitialSharedState());
  const hadUrlSymbolRef = useRef(
    Boolean(
      (() => {
        try {
          return new URLSearchParams(window.location.search).get('symbol')?.trim();
        } catch {
          return '';
        }
      })(),
    ),
  );

  const [symbol, setSymbol] = useState<string>(
    () => initialSharedRef.current?.symbol || getInitialSymbolFromUrl(),
  );
  const [range, setRange] = useState<string>(() => initialSharedRef.current?.range || '1y');
  const [interval, setIntervalState] = useState<string>(
    () => initialSharedRef.current?.interval || '1d',
  );
  const [chartType, setChartType] = useState<ChartType>(
    () => initialSharedRef.current?.chartType || 'candlestick',
  );
  const [priceScaleMode, setPriceScaleMode] = useState<'linear' | 'log'>(
    () => initialSharedRef.current?.priceScaleMode || readStorage('pulseta:priceScale', 'linear'),
  );
  const [theme, setTheme] = useState<'dark' | 'light'>(() => readStorage('pulseta:theme', 'dark'));

  const [payload, setPayload] = useState<ChartPayload | null>(null);
  const [initialStartTime, setInitialStartTime] = useState<number | null>(null);
  const [consensusBars, setConsensusBars] = useState<ChartPayload['bars']>([]);
  const [consensusRefreshKey, setConsensusRefreshKey] = useState(0);
  const [summaryTf, setSummaryTf] = useState<'daily' | 'weekly'>('daily');
  const [mtfIntraday, setMtfIntraday] = useState<{
    s15m: TechnicalSummary | null;
    s1h: TechnicalSummary | null;
    loading: boolean;
  }>({ s15m: null, s1h: null, loading: false });
  const mtfCacheRef = useRef<Map<string, { s15m: TechnicalSummary | null; s1h: TechnicalSummary | null }>>(new Map());
  const [benchmarks, setBenchmarks] = useState<{ spy: Bar[]; qqq: Bar[]; loading: boolean }>({
    spy: [],
    qqq: [],
    loading: false,
  });
  const benchmarkCacheRef = useRef<Map<string, { spy: Bar[]; qqq: Bar[] }>>(new Map());
  const [loadedDatasetKey, setLoadedDatasetKey] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [hasMoreLeft, setHasMoreLeft] = useState<boolean>(true);
  const [visibleRange, setVisibleRange] = useState<{ from: number; to: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [indicators, setIndicators] = useState<ActiveIndicator[]>(
    () => initialSharedRef.current?.indicators || readStorage('pulseta:indicators', DEFAULT_INDICATORS),
  );
  const [indicatorsHidden, setIndicatorsHidden] = useState<boolean>(() =>
    readStorage('pulseta:indicatorsHidden', false),
  );
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [editingUid, setEditingUid] = useState<string | null>(null);

  const [showPatterns, setShowPatterns] = useState(false);
  const [showEvents, setShowEvents] = useState<boolean>(
    () => initialSharedRef.current?.showEvents ?? readStorage('pulseta:showEvents', true),
  );
  const [plotSrOnChart, setPlotSrOnChart] = useState(false);
  const [plotDivergencesOnChart, setPlotDivergencesOnChart] = useState(false);
  const [plotPivotsOnChart, setPlotPivotsOnChart] = useState<PivotMethod | null>(null);
  const [plotAnalystTargetsOnChart, setPlotAnalystTargetsOnChart] = useState(false);
  const [desktopDrawerOpen, setDesktopDrawerOpen] = useState<boolean>(() => readStorage('pulseta:drawerOpen', true));
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileTabId>('chart');
  const [drawToolsOpen, setDrawToolsOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<AnalysisTabId>('summary');
  const [drawerWidthPref, setDrawerWidthPref] = useState<number>(() => readStorage('pulseta:drawerWidth', 380));
  const [drawerTextSizePref, setDrawerTextSizePref] = useState<DrawerTextSize>(() =>
    readStorage('pulseta:drawerTextSize', 'comfortable'),
  );
  const [inspection, setInspection] = useState<SignalInspectionState | null>(null);
  const [pinnedDivergences, setPinnedDivergences] = useState<DivergenceSignal[]>([]);
  const [pinnedPatterns, setPinnedPatterns] = useState<PatternMatch[]>([]);
  const [viewportCommand, setViewportCommand] = useState<ViewportCommand | null>(null);
  const viewportCmdSeqRef = useRef<number>(0);
  const [viewHistory, setViewHistory] = useState<ViewHistoryEntry[]>([]);
  const [restoreSignalsScroll, setRestoreSignalsScroll] = useState<{ seq: number; top: number } | null>(null);
  const restoreScrollSeqRef = useRef<number>(0);
  const prevFirstBarRef = useRef<{ datasetKey: string; firstTime: number } | null>(null);
  const navDepthRef = useRef<number>(0);
  const pendingSilentPopRef = useRef<number>(0);
  const [rangeSelectMode, setRangeSelectMode] = useState(false);
  const [timeSelection, setTimeSelection] = useState<TimeRangeSelection | null>(null);

  const [compareSymbol, setCompareSymbol] = useState<string | null>(
    () => initialSharedRef.current?.compareSymbol ?? null,
  );
  const [comparePayload, setComparePayload] = useState<ChartPayload | null>(null);
  const [compareNormalized, setCompareNormalized] = useState<boolean>(
    () => initialSharedRef.current?.compareNormalized ?? readStorage('pulseta:compareNormalized', true),
  );

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnet, setMagnet] = useState(false);
  const [drawingsBySymbol, setDrawingsBySymbol] = useState<Record<string, DrawingObject[]>>(() => {
    const base = readStorage<Record<string, DrawingObject[]>>('pulseta:drawings', {});
    const shared = initialSharedRef.current;
    if (shared?.drawings?.length) {
      return { ...base, [shared.symbol]: shared.drawings };
    }
    return base;
  });
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [selectedDrawingAnchor, setSelectedDrawingAnchor] = useState<{ x: number; y: number } | null>(null);
  const [pendingUndo, setPendingUndo] = useState<
    | { kind: 'drawings'; symbol: string; items: DrawingObject[] }
    | { kind: 'indicators'; snapshot: IndicatorUndoSnapshot }
    | null
  >(null);

  const [watchlist, setWatchlist] = useState<string[]>(() => readStorage('pulseta:watchlist', DEFAULT_WATCHLIST));
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readStorage('pulseta:recentSearches', []));
  const [savedLayouts, setSavedLayouts] = useState<SavedLayout[]>(() => readStorage('pulseta:savedLayouts', []));
  const [alertsBySymbol, setAlertsBySymbol] = useState<Record<string, PriceAlert[]>>(() =>
    readStorage('pulseta:alerts', {}),
  );
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsAnchorRect, setAlertsAnchorRect] = useState<DOMRect | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() =>
    readStorage('pulseta:notificationsEnabled', false),
  );
  const [toast, setToast] = useState<{ id: number; kind: 'info' | 'alert' | 'undo'; text: string; subText?: string } | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const shareTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Per-user authentication & workspace persistence (guest mode stays 100% functional)
  const [authAvailable, setAuthAvailable] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const hydratingWorkspaceRef = useRef(false);
  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;

  const [watchlistQuotes, setWatchlistQuotes] = useState<MiniQuote[]>([]);
  const [resetSignal, setResetSignal] = useState(0);

  // Lazy-loaded Company Info & Financials state (fetched only when Info tab or FinancialsModal opens)
  const [fundamentals, setFundamentals] = useState<FundamentalsPayload | null>(null);
  const [fundamentalsLoading, setFundamentalsLoading] = useState(false);
  const [fundamentalsError, setFundamentalsError] = useState<string | null>(null);
  const [financialsModalOpen, setFinancialsModalOpen] = useState(false);
  const [financialsModalTab, setFinancialsModalTab] = useState<FinancialsModalTabId>('income');
  const [financialsModalPeriodType, setFinancialsModalPeriodType] = useState<'annual' | 'quarterly'>('annual');
  const [financialsModalAnalystsViewMode, setFinancialsModalAnalystsViewMode] = useState<'latest' | 'all'>('latest');
  const [companySubTab, setCompanySubTab] = useState<CompanySubTabId>('overview');
  const fundamentalsCacheRef = useRef<Map<string, FundamentalsPayload>>(new Map());
  const fundamentalsReqIdRef = useRef(0);

  // Chart synchronization registry (tagged with datasetKey to prevent cross-timeframe range leaks)
  const chartsRef = useRef<
    Map<
      string,
      {
        chart: IChartApi;
        series: ISeriesApi<SeriesType> | null;
        valueByTime?: Map<number, number>;
        datasetKey?: string;
      }
    >
  >(new Map());
  const syncingRangeRef = useRef(false);
  const syncingCrosshairRef = useRef(false);
  const loadReqIdRef = useRef(0);
  const datasetGenRef = useRef(0);
  const hasMoreLeftRef = useRef(true);
  const isFetchingLeftRef = useRef(false);
  const isFetchingRightRef = useRef(false);
  const lastRightFetchRef = useRef(0);
  const lastLeftFetchRef = useRef(0);
  const emptyLeftStreakRef = useRef(0);
  const leftDebounceRef = useRef<number | null>(null);
  const visibleRangeRafRef = useRef<number | null>(null);
  const userInteractedRef = useRef(false);
  const payloadRef = useRef<ChartPayload | null>(null);
  const compareSymbolRef = useRef<string | null>(null);
  const symbolRef = useRef(symbol);
  const intervalRef = useRef(interval);

  // datasetKey updates strictly when a NEW initial payload arrives (never during loading or backfill)
  const datasetKey = loadedDatasetKey;
  const datasetKeyRef = useRef(datasetKey);
  datasetKeyRef.current = datasetKey;

  useEffect(() => {
    payloadRef.current = payload;
  }, [payload]);

  useEffect(() => {
    compareSymbolRef.current = compareSymbol;
    symbolRef.current = symbol;
    intervalRef.current = interval;
  }, [compareSymbol, symbol, interval]);

  const backfillLeft = useCallback(async () => {
    const cur = payloadRef.current;
    if (!cur || !cur.bars.length || !hasMoreLeftRef.current || isFetchingLeftRef.current) return;
    if (cur.source.includes('Sample')) return;

    const gen = datasetGenRef.current;
    const sym = symbolRef.current;
    const iv = intervalRef.current;
    const oldestTime = cur.bars[0].time;
    const chunkSec = getBackfillChunkSeconds(iv) * (emptyLeftStreakRef.current > 0 ? 3 : 1);
    const period2 = oldestTime - 1;
    const period1 = Math.max(1, period2 - chunkSec);

    isFetchingLeftRef.current = true;
    lastLeftFetchRef.current = Date.now();
    setLoadingHistory(true);
    try {
      const cmpSym = compareSymbolRef.current;
      const [mainChunk, cmpChunk] = await Promise.all([
        fetchChartWindow(sym, iv, period1, period2),
        cmpSym ? fetchChartWindow(cmpSym, iv, period1, period2).catch(() => null) : Promise.resolve(null),
      ]);

      if (gen !== datasetGenRef.current) return;

      if (!mainChunk.bars.length) {
        if (mainChunk.hasMoreLeft === false || emptyLeftStreakRef.current >= 1) {
          hasMoreLeftRef.current = false;
          setHasMoreLeft(false);
        } else {
          emptyLeftStreakRef.current += 1;
        }
        return;
      }

      emptyLeftStreakRef.current = 0;
      let added = 0;
      setPayload((prev) => {
        if (!prev || gen !== datasetGenRef.current) return prev;
        const merged = mergeBars(prev.bars, mainChunk.bars);
        added = merged.prependedCount;
        const nextMore = mainChunk.hasMoreLeft !== false;
        hasMoreLeftRef.current = nextMore && (added > 0 || prev.bars.length < 5000);
        setHasMoreLeft(hasMoreLeftRef.current);
        return added > 0 ? { ...prev, bars: merged.bars, fetchedAt: Date.now() } : prev;
      });

      if (added === 0 && mainChunk.hasMoreLeft === false) {
        hasMoreLeftRef.current = false;
        setHasMoreLeft(false);
      }

      if (cmpChunk && cmpChunk.bars.length > 0 && cmpSym === compareSymbolRef.current) {
        setComparePayload((prev) => {
          if (!prev) return prev;
          const merged = mergeBars(prev.bars, cmpChunk.bars);
          return merged.prependedCount > 0 ? { ...prev, bars: merged.bars } : prev;
        });
      }
    } catch {
      // Keep quiet on transient backfill error; next pan attempt will retry
    } finally {
      if (gen === datasetGenRef.current) {
        isFetchingLeftRef.current = false;
        setLoadingHistory(false);
      }
    }
  }, []);

  const refreshRightEdge = useCallback(async () => {
    const cur = payloadRef.current;
    if (!cur || !cur.bars.length || isFetchingRightRef.current) return;
    if (cur.source.includes('Sample')) return;
    const minWait = cur.isIntraday ? 60_000 : 300_000;
    if (Date.now() - lastRightFetchRef.current < minWait) return;

    const gen = datasetGenRef.current;
    const sym = symbolRef.current;
    const iv = intervalRef.current;
    const newestTime = cur.bars[cur.bars.length - 1].time;
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec <= newestTime + 30) return;

    isFetchingRightRef.current = true;
    lastRightFetchRef.current = Date.now();
    try {
      const chunk = await fetchChartWindow(sym, iv, newestTime, nowSec, true);
      if (gen !== datasetGenRef.current || !chunk.bars.length) return;
      setPayload((prev) => {
        if (!prev || gen !== datasetGenRef.current) return prev;
        const merged = mergeBars(prev.bars, chunk.bars);
        return {
          ...prev,
          bars: merged.bars,
          quote: chunk.quote ? { ...prev.quote, ...chunk.quote } : prev.quote,
          fetchedAt: Date.now(),
        };
      });
    } catch {
      // silent right-edge refresh failure
    } finally {
      if (gen === datasetGenRef.current) isFetchingRightRef.current = false;
    }
  }, []);

  const handleLogicalRangeChange = useCallback(
    (sourceId: string, rangeVal: LogicalRange | null, sourceDatasetKey?: string) => {
      if (!rangeVal || syncingRangeRef.current) return;
      if (!Number.isFinite(rangeVal.from) || !Number.isFinite(rangeVal.to) || rangeVal.to <= rangeVal.from) return;
      // Ignore range events from charts still displaying a previous symbol/range/interval
      if (sourceDatasetKey && sourceDatasetKey !== datasetKeyRef.current) return;

      syncingRangeRef.current = true;
      try {
        for (const [id, entry] of chartsRef.current.entries()) {
          if (id === sourceId) continue;
          if (entry.datasetKey && entry.datasetKey !== datasetKeyRef.current) continue;
          try {
            entry.chart.timeScale().setVisibleLogicalRange(rangeVal);
          } catch {
            // ignore if chart unmounting
          }
        }
      } finally {
        syncingRangeRef.current = false;
      }

      // Throttle moving-window readout updates via rAF for smooth 60fps panning
      if (visibleRangeRafRef.current == null) {
        visibleRangeRafRef.current = requestAnimationFrame(() => {
          visibleRangeRafRef.current = null;
          setVisibleRange({ from: Math.round(rangeVal.from), to: Math.round(rangeVal.to) });
        });
      }

      // Only trigger lazy historical backfill after a real user pan/wheel gesture (never on initial load/fitContent!)
      const curBars = payloadRef.current?.bars;
      if (userInteractedRef.current && curBars && curBars.length > 0) {
        const cooldownOk = Date.now() - lastLeftFetchRef.current > 450;
        if (rangeVal.from < 8 && hasMoreLeftRef.current && !isFetchingLeftRef.current && cooldownOk) {
          if (leftDebounceRef.current != null) window.clearTimeout(leftDebounceRef.current);
          leftDebounceRef.current = window.setTimeout(() => {
            leftDebounceRef.current = null;
            backfillLeft();
          }, 160);
        } else if (rangeVal.to > curBars.length - 5 && !isFetchingRightRef.current) {
          refreshRightEdge();
        }
      }
    },
    [backfillLeft, refreshRightEdge],
  );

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
    if (!authUserRef.current) writeStorage('pulseta:theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:indicators', indicators);
  }, [indicators]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:indicatorsHidden', indicatorsHidden);
  }, [indicatorsHidden]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:watchlist', watchlist);
  }, [watchlist]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:recentSearches', recentSearches);
  }, [recentSearches]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:savedLayouts', savedLayouts);
  }, [savedLayouts]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:alerts', alertsBySymbol);
  }, [alertsBySymbol]);

  useEffect(() => {
    writeStorage('pulseta:notificationsEnabled', notificationsEnabled);
  }, [notificationsEnabled]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:drawings', drawingsBySymbol);
  }, [drawingsBySymbol]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:drawerOpen', desktopDrawerOpen);
  }, [desktopDrawerOpen]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:drawerWidth', drawerWidthPref);
  }, [drawerWidthPref]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:drawerTextSize', drawerTextSizePref);
  }, [drawerTextSizePref]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:priceScale', priceScaleMode);
  }, [priceScaleMode]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:showEvents', showEvents);
  }, [showEvents]);

  useEffect(() => {
    if (!authUserRef.current) writeStorage('pulseta:compareNormalized', compareNormalized);
  }, [compareNormalized]);

  const showToast = useCallback(
    (kind: 'info' | 'alert' | 'undo', text: string, subText?: string, durationMs = 4200) => {
      if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
      if (kind !== 'undo') setPendingUndo(null);
      setToast({ id: Date.now(), kind, text, subText });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        if (kind === 'undo') setPendingUndo(null);
      }, durationMs);
    },
    [],
  );

  useEffect(() => {
    if (initialSharedRef.current) {
      showToast('info', 'Loaded shared chart setup', `${initialSharedRef.current.symbol} · ${initialSharedRef.current.range.toUpperCase()}`);
    }
    return () => {
      if (shareTimerRef.current != null) window.clearTimeout(shareTimerRef.current);
      if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    };
  }, [showToast]);

  const buildWorkspaceSnapshot = useCallback((): WorkspaceSnapshot => {
    return {
      version: 1,
      symbol,
      range,
      interval,
      chartType,
      priceScaleMode,
      theme,
      indicators,
      indicatorsHidden,
      watchlist,
      recentSearches,
      drawingsBySymbol,
      showEvents,
      compareSymbol,
      compareNormalized,
      drawerOpen: desktopDrawerOpen,
      drawerWidth: drawerWidthPref,
      drawerTextSize: drawerTextSizePref,
      savedLayouts,
      alertsBySymbol,
    };
  }, [
    symbol,
    range,
    interval,
    chartType,
    priceScaleMode,
    theme,
    indicators,
    indicatorsHidden,
    watchlist,
    recentSearches,
    drawingsBySymbol,
    showEvents,
    compareSymbol,
    compareNormalized,
    desktopDrawerOpen,
    drawerWidthPref,
    drawerTextSizePref,
    savedLayouts,
    alertsBySymbol,
  ]);

  const applyWorkspaceSnapshot = useCallback((ws: WorkspaceSnapshot | null, respectUrlView = false) => {
    if (!ws || typeof ws !== 'object') return;
    hydratingWorkspaceRef.current = true;
    try {
      if (!respectUrlView) {
        if (ws.symbol && /^[A-Z0-9^.=_-]{1,20}$/.test(ws.symbol)) setSymbol(ws.symbol);
        if (ws.range) setRange(ws.range);
        if (ws.interval) setIntervalState(ws.interval);
        if (ws.chartType) setChartType(ws.chartType);
        if (ws.priceScaleMode === 'linear' || ws.priceScaleMode === 'log') setPriceScaleMode(ws.priceScaleMode);
        if (Array.isArray(ws.indicators)) setIndicators(ws.indicators);
        if (typeof ws.showEvents === 'boolean') setShowEvents(ws.showEvents);
        if (ws.compareSymbol !== undefined) setCompareSymbol(ws.compareSymbol);
        if (typeof ws.compareNormalized === 'boolean') setCompareNormalized(ws.compareNormalized);
      }
      if (ws.theme === 'dark' || ws.theme === 'light') setTheme(ws.theme);
      if (typeof ws.indicatorsHidden === 'boolean') setIndicatorsHidden(ws.indicatorsHidden);
      if (Array.isArray(ws.watchlist)) setWatchlist(ws.watchlist);
      if (Array.isArray(ws.recentSearches)) setRecentSearches(ws.recentSearches);
      if (ws.drawingsBySymbol && typeof ws.drawingsBySymbol === 'object') {
        setDrawingsBySymbol(ws.drawingsBySymbol);
      }
      if (typeof ws.drawerOpen === 'boolean') setDesktopDrawerOpen(ws.drawerOpen);
      if (typeof ws.drawerWidth === 'number' && Number.isFinite(ws.drawerWidth)) {
        setDrawerWidthPref(ws.drawerWidth);
      }
      if (
        ws.drawerTextSize === 'compact' ||
        ws.drawerTextSize === 'comfortable' ||
        ws.drawerTextSize === 'large'
      ) {
        setDrawerTextSizePref(ws.drawerTextSize);
      }
      if (Array.isArray(ws.savedLayouts)) setSavedLayouts(ws.savedLayouts);
      if (ws.alertsBySymbol && typeof ws.alertsBySymbol === 'object') {
        setAlertsBySymbol(ws.alertsBySymbol);
      }
    } finally {
      window.setTimeout(() => {
        hydratingWorkspaceRef.current = false;
      }, 250);
    }
  }, []);

  // Check server auth availability & restore signed-in workspace on mount
  useEffect(() => {
    let cancelled = false;
    fetchAuthMe().then(async (me) => {
      if (cancelled) return;
      setAuthAvailable(me.authAvailable);
      if (me.user) {
        setAuthUser(me.user);
        try {
          const { workspace } = await fetchWorkspace();
          if (!cancelled && workspace) {
            const respectUrl = Boolean(initialSharedRef.current) || hadUrlSymbolRef.current;
            applyWorkspaceSnapshot(workspace, respectUrl);
            setSyncStatus('saved');
          }
        } catch {
          if (!cancelled) setSyncStatus('error');
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applyWorkspaceSnapshot]);

  // Debounced save to /api/workspace when signed in
  const latestSnapshotRef = useRef<WorkspaceSnapshot>(buildWorkspaceSnapshot());
  latestSnapshotRef.current = buildWorkspaceSnapshot();
  useEffect(() => {
    if (!authUser || hydratingWorkspaceRef.current) return;
    setSyncStatus('saving');
    const timer = window.setTimeout(async () => {
      try {
        await saveWorkspace(latestSnapshotRef.current);
        setSyncStatus('saved');
      } catch {
        setSyncStatus('error');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    authUser,
    symbol,
    range,
    interval,
    chartType,
    priceScaleMode,
    theme,
    indicators,
    indicatorsHidden,
    watchlist,
    recentSearches,
    drawingsBySymbol,
    showEvents,
    compareSymbol,
    compareNormalized,
    desktopDrawerOpen,
    drawerWidthPref,
    drawerTextSizePref,
    savedLayouts,
    alertsBySymbol,
  ]);

  const handleSaveWorkspaceNow = useCallback(async () => {
    if (!authUserRef.current) return;
    setSyncStatus('saving');
    try {
      await saveWorkspace(latestSnapshotRef.current);
      setSyncStatus('saved');
      showToast('info', 'Workspace saved');
    } catch (err) {
      setSyncStatus('error');
      showToast('alert', 'Failed to save workspace', err instanceof Error ? err.message : undefined);
    }
  }, [showToast]);

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      const resp = await loginAccount({ username, password });
      setAuthUser(resp.user);
      if (resp.workspace) {
        applyWorkspaceSnapshot(resp.workspace, false);
      }
      setSyncStatus('saved');
      showToast('info', `Signed in as ${resp.user.displayName}`);
    },
    [applyWorkspaceSnapshot, showToast],
  );

  const handleRegister = useCallback(
    async (params: { username: string; displayName: string; password: string }) => {
      const resp = await registerAccount({
        ...params,
        initialWorkspace: latestSnapshotRef.current,
      });
      setAuthUser(resp.user);
      setSyncStatus('saved');
      showToast('info', `Account created · ${resp.user.displayName}`, 'Current setup synced');
    },
    [showToast],
  );

  const handleLogout = useCallback(async () => {
    await logoutAccount();
    hydratingWorkspaceRef.current = true;
    setAuthUser(null);
    setSyncStatus('idle');
    setTheme(readStorage('pulseta:theme', 'dark'));
    setIndicators(readStorage('pulseta:indicators', DEFAULT_INDICATORS));
    setIndicatorsHidden(readStorage('pulseta:indicatorsHidden', false));
    setWatchlist(readStorage('pulseta:watchlist', DEFAULT_WATCHLIST));
    setRecentSearches(readStorage('pulseta:recentSearches', []));
    setDrawingsBySymbol(readStorage('pulseta:drawings', {}));
    setSavedLayouts(readStorage('pulseta:savedLayouts', []));
    setAlertsBySymbol(readStorage('pulseta:alerts', {}));
    setDesktopDrawerOpen(readStorage('pulseta:drawerOpen', true));
    setDrawerWidthPref(readStorage('pulseta:drawerWidth', 380));
    setDrawerTextSizePref(readStorage('pulseta:drawerTextSize', 'comfortable'));
    setPriceScaleMode(readStorage('pulseta:priceScale', 'linear'));
    setShowEvents(readStorage('pulseta:showEvents', true));
    setCompareNormalized(readStorage('pulseta:compareNormalized', true));
    window.setTimeout(() => {
      hydratingWorkspaceRef.current = false;
    }, 250);
    showToast('info', 'Signed out · Guest mode restored');
  }, [showToast]);

  const registerChart = useCallback(
    (
      id: string,
      chart: IChartApi | null,
      series: ISeriesApi<SeriesType> | null,
      valueByTime?: Map<number, number>,
      chartDatasetKey?: string,
    ) => {
      if (!chart) chartsRef.current.delete(id);
      else chartsRef.current.set(id, { chart, series, valueByTime, datasetKey: chartDatasetKey });
    },
    [],
  );

  // Load main chart data (with race-condition guard for rapid ticker/timeframe switches)
  const loadChart = useCallback(
    async (sym: string, rng: string, iv: string, refresh = false) => {
      const reqId = ++loadReqIdRef.current;
      datasetGenRef.current += 1;
      userInteractedRef.current = false;
      isFetchingLeftRef.current = false;
      isFetchingRightRef.current = false;
      emptyLeftStreakRef.current = 0;
      lastRightFetchRef.current = Date.now();
      lastLeftFetchRef.current = 0;
      if (leftDebounceRef.current != null) {
        window.clearTimeout(leftDebounceRef.current);
        leftDebounceRef.current = null;
      }
      setLoading(true);
      setLoadingHistory(false);
      setError(null);
      try {
        const data = await fetchChartData(sym, rng, iv, refresh);
        if (reqId === loadReqIdRef.current) {
          const canLoadMore = data.hasMoreLeft !== false;
          hasMoreLeftRef.current = canLoadMore;
          setHasMoreLeft(canLoadMore);
          setLoadedDatasetKey(`${sym}|${rng}|${iv}|${reqId}`);
          setInitialStartTime(data.bars[0]?.time ?? null);
          setVisibleRange(null);
          if (
            navStateRef.current.inspection != null &&
            navStateRef.current.mobileTab === 'chart' &&
            !navStateRef.current.tabletDrawerOpen &&
            navDepthRef.current > 0
          ) {
            popNavHistorySilently(navDepthRef.current);
          }
          setInspection(null);
          setPinnedDivergences([]);
          setPinnedPatterns([]);
          setViewportCommand(null);
          setViewHistory([]);
          setTimeSelection(null);
          setPayload(data);

          // Prefetch ~200 historical warmup bars in the background so EMA 20/SMA 50/SMA 200/RSI 14
          // render edge-to-edge on 1M/3M/6M/1Y/5Y without shifting the user's visible window.
          if (
            rng !== 'max' &&
            canLoadMore &&
            data.bars.length > 0 &&
            !data.source.includes('Sample')
          ) {
            const gen = datasetGenRef.current;
            const oldestTime = data.bars[0].time;
            const lookbackSec = getWarmupLookbackSeconds(iv, 220);
            const period2 = oldestTime - 1;
            const period1 = Math.max(1, period2 - lookbackSec);
            fetchChartWindow(sym, iv, period1, period2)
              .then((chunk) => {
                if (gen !== datasetGenRef.current || !chunk.bars.length) return;
                setPayload((prev) => {
                  if (!prev || gen !== datasetGenRef.current) return prev;
                  const merged = mergeBars(prev.bars, chunk.bars);
                  const nextMore = chunk.hasMoreLeft !== false;
                  hasMoreLeftRef.current = nextMore;
                  setHasMoreLeft(nextMore);
                  return merged.prependedCount > 0 ? { ...prev, bars: merged.bars } : prev;
                });
              })
              .catch(() => {
                // Silent warmup failure — initial chart remains fully usable
              });
          }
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

  // Stationary live Technical Consensus dataset: fixed 2Y daily series per symbol (~500 bars)
  // so SMA(200)/EMA(200)/oscillators are always converged and NEVER shift on timeframe switch or pan/backfill.
  useEffect(() => {
    if (IS_SINGLE_FILE && range === '2y' && interval === '1d') {
      if (loadedDatasetKey.startsWith(`${symbol}|2y|1d|`) && payload?.bars.length) {
        setConsensusBars(payload.bars);
      } else {
        setConsensusBars([]);
      }
      return;
    }
    let cancelled = false;
    setConsensusBars([]);
    fetchChartData(symbol, '2y', '1d', consensusRefreshKey > 0)
      .then((d) => {
        if (!cancelled) setConsensusBars(d.bars || []);
      })
      .catch(() => {
        if (!cancelled) setConsensusBars([]);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, consensusRefreshKey, range, interval, loadedDatasetKey, payload]);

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

  // Refresh watchlist quotes periodically (deferred in single-file mode to avoid proxy bursts on load)
  useEffect(() => {
    if (!watchlist.length) {
      setWatchlistQuotes([]);
      return;
    }
    const watchlistVisible = isMobile
      ? mobileTab === 'watchlist'
      : (isDesktop ? desktopDrawerOpen : tabletDrawerOpen) && drawerTab === 'watchlist';
    if (IS_SINGLE_FILE && !watchlistVisible) {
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
  }, [watchlist, drawerTab, mobileTab, isMobile, isDesktop, desktopDrawerOpen, tabletDrawerOpen]);

  const bars = payload?.bars || [];
  const quote = payload?.quote || null;
  const isSampleSource = Boolean(payload?.source.includes('Sample'));

  const infoVisible =
    financialsModalOpen ||
    (isMobile
      ? mobileTab === 'company'
      : (isDesktop ? desktopDrawerOpen : tabletDrawerOpen) && drawerTab === 'company');

  const summaryVisible = isMobile
    ? mobileTab === 'summary'
    : (isDesktop ? desktopDrawerOpen : tabletDrawerOpen) && drawerTab === 'summary';

  const statsVisible = isMobile
    ? mobileTab === 'stats'
    : (isDesktop ? desktopDrawerOpen : tabletDrawerOpen) && drawerTab === 'stats';

  const isEquitySymbol =
    !isSampleSource && (quote?.instrumentType || '').toUpperCase() === 'EQUITY';

  const loadFundamentalsForSymbol = useCallback(
    async (sym: string, force = false) => {
      const key = sym.trim().toUpperCase();
      if (!key) return;
      if (!force) {
        const hit = fundamentalsCacheRef.current.get(key);
        if (hit && Date.now() - hit.fetchedAt < 30 * 60_000) {
          setFundamentals(hit);
          setFundamentalsError(null);
          setFundamentalsLoading(false);
          return;
        }
      }
      const reqId = ++fundamentalsReqIdRef.current;
      setFundamentalsLoading(true);
      setFundamentalsError(null);
      try {
        const meta = payloadRef.current?.quote?.symbol === key ? payloadRef.current.quote : null;
        const data = await fetchFundamentals(key, meta, force);
        if (reqId === fundamentalsReqIdRef.current) {
          fundamentalsCacheRef.current.set(key, data);
          setFundamentals(data);
        }
      } catch (err) {
        if (reqId === fundamentalsReqIdRef.current) {
          setFundamentals(null);
          setFundamentalsError(err instanceof Error ? err.message : `Failed to load company info for ${key}`);
        }
      } finally {
        if (reqId === fundamentalsReqIdRef.current) {
          setFundamentalsLoading(false);
        }
      }
    },
    [],
  );

  // Clear stale displayed fundamentals immediately when switching symbols
  useEffect(() => {
    const cached = fundamentalsCacheRef.current.get(symbol.trim().toUpperCase());
    setFundamentals(cached && Date.now() - cached.fetchedAt < 30 * 60_000 ? cached : null);
    setFundamentalsError(null);
  }, [symbol]);

  useEffect(() => {
    if (isSampleSource) return;
    // Always load when user opens Info / FinancialsModal; in Server mode, also
    // auto-load for equities when Summary is visible or chart Events pins are enabled.
    const shouldAutoLoad =
      infoVisible || (!IS_SINGLE_FILE && isEquitySymbol && (summaryVisible || showEvents));
    if (!shouldAutoLoad) return;
    loadFundamentalsForSymbol(symbol, false);
  }, [infoVisible, summaryVisible, showEvents, isEquitySymbol, isSampleSource, symbol, loadFundamentalsForSymbol]);

  const loadIntradayMtf = useCallback(
    async (sym: string, force = false) => {
      const key = sym.trim().toUpperCase();
      if (!key) return;
      if (!force) {
        const hit = mtfCacheRef.current.get(key);
        if (hit) {
          setMtfIntraday({ ...hit, loading: false });
          return;
        }
      }
      setMtfIntraday((prev) => ({ ...prev, loading: true }));
      const [r15, r1h] = await Promise.allSettled([
        fetchChartData(key, '5d', '15m', force),
        fetchChartData(key, '3mo', '1h', force),
      ]);
      const s15m =
        r15.status === 'fulfilled' && r15.value.bars.length >= 20
          ? computeTechnicalSummary(r15.value.bars)
          : null;
      const s1h =
        r1h.status === 'fulfilled' && r1h.value.bars.length >= 20
          ? computeTechnicalSummary(r1h.value.bars)
          : null;
      mtfCacheRef.current.set(key, { s15m, s1h });
      if (symbolRef.current.trim().toUpperCase() === key) {
        setMtfIntraday({ s15m, s1h, loading: false });
      }
    },
    [],
  );

  useEffect(() => {
    const key = symbol.trim().toUpperCase();
    const hit = mtfCacheRef.current.get(key);
    if (hit) {
      setMtfIntraday({ ...hit, loading: false });
    } else {
      setMtfIntraday({ s15m: null, s1h: null, loading: false });
    }
    if (!isSampleSource && !IS_SINGLE_FILE && summaryVisible && !hit) {
      loadIntradayMtf(key, false);
    }
  }, [symbol, summaryVisible, isSampleSource, loadIntradayMtf]);

  const loadBenchmarks = useCallback(
    async (rng: string, iv: string) => {
      const key = `${rng}|${iv}`;
      const hit = benchmarkCacheRef.current.get(key);
      if (hit) {
        setBenchmarks({ ...hit, loading: false });
        return;
      }
      setBenchmarks((prev) => ({ ...prev, loading: true }));
      const [spyRes, qqqRes] = await Promise.allSettled([
        fetchChartData('SPY', rng, iv, false),
        fetchChartData('QQQ', rng, iv, false),
      ]);
      const spy = spyRes.status === 'fulfilled' ? spyRes.value.bars : [];
      const qqq = qqqRes.status === 'fulfilled' ? qqqRes.value.bars : [];
      benchmarkCacheRef.current.set(key, { spy, qqq });
      setBenchmarks({ spy, qqq, loading: false });
    },
    [],
  );

  useEffect(() => {
    if (isSampleSource) {
      setBenchmarks({ spy: [], qqq: [], loading: false });
      return;
    }
    const key = `${range}|${interval}`;
    const hit = benchmarkCacheRef.current.get(key);
    if (hit) {
      setBenchmarks({ ...hit, loading: false });
    } else {
      setBenchmarks({ spy: [], qqq: [], loading: false });
      if (!IS_SINGLE_FILE && statsVisible) {
        loadBenchmarks(range, interval);
      }
    }
  }, [range, interval, statsVisible, isSampleSource, loadBenchmarks]);

  const handleOpenFinancialsModal = useCallback(
    (initialTab: FinancialsModalTabId = 'income', opts?: OpenFinancialsModalOptions) => {
      setFinancialsModalTab(initialTab);
      setFinancialsModalPeriodType(opts?.periodType ?? 'annual');
      setFinancialsModalAnalystsViewMode(opts?.analystsViewMode ?? 'latest');
      setFinancialsModalOpen(true);
    },
    [],
  );

  const pushNavHistory = useCallback((state: PulsetaHistoryState) => {
    try {
      window.history.pushState(state, '');
      navDepthRef.current = state.depth;
    } catch {
      // ignore in restricted file:// or sandboxed environments
    }
  }, []);

  const replaceNavHistory = useCallback((state: PulsetaHistoryState) => {
    try {
      window.history.replaceState(state, '');
      navDepthRef.current = state.depth;
    } catch {
      // ignore
    }
  }, []);

  const popNavHistorySilently = useCallback((steps: number) => {
    if (steps <= 0 || navDepthRef.current <= 0) return;
    const actual = Math.min(steps, navDepthRef.current);
    navDepthRef.current -= actual;
    pendingSilentPopRef.current += 1;
    try {
      window.history.go(-actual);
    } catch {
      pendingSilentPopRef.current = Math.max(0, pendingSilentPopRef.current - 1);
    }
  }, []);

  // Tag initial history entry at depth 0 without changing the URL (preserves #ws=... & file://)
  useEffect(() => {
    try {
      const cur =
        window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
      window.history.replaceState({ ...cur, pulsetaNav: 'chart', depth: 0 }, '');
      navDepthRef.current = 0;
    } catch {
      // ignore
    }
  }, []);

  const selectMobileTab = useCallback(
    (nextTab: MobileTabId) => {
      if (nextTab === mobileTab) return;
      const action = computeTabHistoryAction(navDepthRef.current, mobileTab, nextTab);
      if (inspection && nextTab !== 'chart') {
        setInspection(null);
      }
      setMobileTab(nextTab);
      if (action.type === 'push') pushNavHistory(action.state);
      else if (action.type === 'replace') replaceNavHistory(action.state);
      else if (action.type === 'pop') popNavHistorySilently(action.steps);
    },
    [mobileTab, inspection, pushNavHistory, replaceNavHistory, popNavHistorySilently],
  );

  const openTabletDrawer = useCallback(
    (tab?: AnalysisTabId) => {
      if (tab) setDrawerTab(tab);
      if (!tabletDrawerOpen) {
        setTabletDrawerOpen(true);
        if (navDepthRef.current === 0) {
          pushNavHistory({ pulsetaNav: 'drawer', depth: 1 });
        }
      }
    },
    [tabletDrawerOpen, pushNavHistory],
  );

  const closeTabletDrawer = useCallback(() => {
    if (!tabletDrawerOpen) return;
    setTabletDrawerOpen(false);
    if (navDepthRef.current > 0) {
      popNavHistorySilently(navDepthRef.current);
    }
  }, [tabletDrawerOpen, popNavHistorySilently]);

  const handleOpenAnalysts = useCallback(() => {
    setCompanySubTab('analysts');
    if (isMobile) {
      selectMobileTab('company');
    } else if (isDesktop) {
      setDesktopDrawerOpen(true);
      setDrawerTab('company');
    } else {
      openTabletDrawer('company');
    }
  }, [isMobile, isDesktop, selectMobileTab, openTabletDrawer]);

  const initialStartIdx = useMemo(() => {
    if (initialStartTime == null || !bars.length) return 0;
    const idx = bars.findIndex((b) => b.time >= initialStartTime);
    return idx >= 0 ? idx : 0;
  }, [bars, initialStartTime]);

  const timeframeBars = useMemo(
    () => (initialStartIdx > 0 ? bars.slice(initialStartIdx) : bars),
    [bars, initialStartIdx],
  );

  const lastEarningsTime = useMemo(() => {
    const past = (fundamentals?.earningsEvents || []).filter(
      (e) => !e.isUpcoming && (!bars.length || e.date <= bars[bars.length - 1].time),
    );
    return past.length ? past[past.length - 1].date : null;
  }, [fundamentals?.earningsEvents, bars]);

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
      const extraSig = cfg.id === 'avwap' ? `|${initialStartTime ?? ''}|${lastEarningsTime ?? ''}` : '';
      const sig = `${cfg.id}|${cfg.color}|${JSON.stringify(cfg.params)}${extraSig}`;
      const hit = cache.get(cfg.uid);
      if (hit && hit.sig === sig && hit.comp._barsRef === bars) {
        out.push(hit.comp);
        continue;
      }
      const comp = computeIndicator(bars, cfg, { rangeStartTime: initialStartTime, lastEarningsTime });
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
  }, [bars, indicators, initialStartTime, lastEarningsTime]);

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
    if (!vpIndicator || !timeframeBars.length) return null;
    return computeVolumeProfile(timeframeBars, Number(vpIndicator.params.bins) || 28);
  }, [vpIndicator, timeframeBars]);

  const hasVolumePane = panes.some((p) => p.def.id === 'volume');
  const visibleIndicatorCount = useMemo(() => indicators.filter((a) => a.visible).length, [indicators]);
  const effectiveHidden = indicatorsHidden && visibleIndicatorCount > 0;
  const displayedOverlays = useMemo(() => (effectiveHidden ? [] : overlays), [effectiveHidden, overlays]);
  const displayedPanes = useMemo(() => (effectiveHidden ? [] : panes), [effectiveHidden, panes]);
  const displayedVolumeProfile = effectiveHidden ? null : volumeProfile;

  const getMainLogicalRange = useCallback(() => {
    try {
      return chartsRef.current.get('main')?.chart.timeScale().getVisibleLogicalRange() ?? null;
    } catch {
      return null;
    }
  }, []);

  // Shift stored inspection & view-history logical indices whenever warmup or left-edge backfill
  // prepends older bars onto the active dataset (immune to React state updater batching).
  useEffect(() => {
    if (!datasetKey || !bars.length) return;
    const curFirst = bars[0].time;
    const prev = prevFirstBarRef.current;
    if (prev && prev.datasetKey === datasetKey && curFirst < prev.firstTime) {
      const prepended = bars.findIndex((b) => b.time >= prev.firstTime);
      if (prepended > 0) {
        setInspection((cur) =>
          cur && cur.snapshot.datasetKey === datasetKey
            ? {
                ...cur,
                snapshot: {
                  ...cur.snapshot,
                  logicalRange: shiftLogicalRange(cur.snapshot.logicalRange, prepended),
                },
              }
            : cur,
        );
        setViewHistory((cur) => shiftViewHistory(cur, datasetKey, prepended));
      }
    }
    prevFirstBarRef.current = { datasetKey, firstTime: curFirst };
  }, [datasetKey, bars]);

  // Automated TA Analytics (Technical Consensus uses stationary 2Y daily history)
  const patterns = useMemo(() => detectCandlestickPatterns(timeframeBars), [timeframeBars]);
  const dailySummary = useMemo(
    () =>
      consensusBars.length >= 20
        ? computeTechnicalSummary(consensusBars)
        : payload?.source.includes('Sample')
          ? computeTechnicalSummary(timeframeBars)
          : null,
    [consensusBars, timeframeBars, payload?.source],
  );
  const weeklyBars = useMemo(() => resampleBarsToWeekly(consensusBars), [consensusBars]);
  const weeklySummary = useMemo(
    () => (weeklyBars.length >= 20 ? computeTechnicalSummary(weeklyBars) : null),
    [weeklyBars],
  );
  const monthlyBars = useMemo(() => resampleBarsToMonthly(consensusBars), [consensusBars]);
  const monthlySummary = useMemo(
    () => (monthlyBars.length >= 20 ? computeTechnicalSummary(monthlyBars) : null),
    [monthlyBars],
  );
  const summary = summaryTf === 'weekly' && weeklySummary ? weeklySummary : dailySummary;
  const mtfMatrix = useMemo(
    () => [
      { tf: '15m' as const, summary: mtfIntraday.s15m },
      { tf: '1h' as const, summary: mtfIntraday.s1h },
      { tf: '1D' as const, summary: dailySummary },
      { tf: '1W' as const, summary: weeklySummary },
      { tf: '1M' as const, summary: monthlySummary },
    ],
    [mtfIntraday.s15m, mtfIntraday.s1h, dailySummary, weeklySummary, monthlySummary],
  );
  const srLevels = useMemo(() => detectSupportResistance(timeframeBars, 6, { balanced: true }), [timeframeBars]);
  const divergences = useMemo(() => detectDivergences(bars), [bars]);
  const squeezeReadiness = useMemo(() => computeSqueezeReadiness(bars, srLevels), [bars, srLevels]);
  const confluenceZones = useMemo(() => {
    const curPrice = quote?.price ?? bars[bars.length - 1]?.close ?? 0;
    const stdPiv = timeframeBars.length >= 2 ? computePivotLevels(timeframeBars, 'standard') : null;
    const vp = timeframeBars.length ? computeVolumeProfile(timeframeBars, 28) : null;
    return detectConfluenceZones({
      currentPrice: curPrice,
      srLevels,
      pivots: stdPiv,
      volumeProfile: vp,
      bars,
      analystAvgTarget: fundamentals?.analyst?.targetMean ?? null,
    });
  }, [quote?.price, bars, timeframeBars, srLevels, fundamentals?.analyst?.targetMean]);

  // Live evaluation of client-side price & RSI(14) alerts
  const currentRsi14 = useMemo(() => {
    const src = consensusBars.length >= 20 ? consensusBars : bars;
    if (src.length < 16) return null;
    const rsiArr = computeRsi(src.map((b) => b.close), 14);
    for (let i = rsiArr.length - 1; i >= 0; i--) {
      if (rsiArr[i] != null && Number.isFinite(rsiArr[i])) return rsiArr[i]!;
    }
    return null;
  }, [consensusBars, bars]);

  useEffect(() => {
    const list = alertsBySymbol[symbol];
    if (!list || !list.length) return;
    const curPrice = quote?.symbol === symbol ? quote.price : null;
    const { triggered, updated } = evaluateAlertsForSymbol(list, curPrice, currentRsi14);
    if (!triggered.length) return;
    setAlertsBySymbol((prev) => ({ ...prev, [symbol]: updated }));
    const first = triggered[0];
    const lbl = formatAlertLabel(first, quote?.priceHint ?? 2);
    showToast('alert', `Alert Hit: ${symbol}`, first.note ? `${lbl} · ${first.note}` : lbl, 7000);
    if (
      notificationsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(`PulseTA Alert: ${symbol}`, { body: first.note ? `${lbl} · ${first.note}` : lbl });
      } catch {
        // ignore notification errors
      }
    }
  }, [symbol, quote?.symbol, quote?.price, quote?.priceHint, currentRsi14, alertsBySymbol, notificationsEnabled, showToast]);

  const plottedPriceLines = useMemo<PlottedPriceLine[]>(() => {
    const out: PlottedPriceLine[] = [];
    if (plotSrOnChart) {
      srLevels.forEach((lvl, i) => {
        out.push({
          key: `sr_${i}`,
          price: lvl.price,
          color: lvl.type === 'resistance' ? 'rgba(239,68,68,0.65)' : 'rgba(34,197,94,0.65)',
          style: 'dashed',
          title: `${lvl.type === 'resistance' ? 'R' : 'S'} ${lvl.touches}x`,
        });
      });
    }
    if (plotPivotsOnChart && timeframeBars.length >= 2) {
      const piv = computePivotLevels(timeframeBars, plotPivotsOnChart);
      if (piv) {
        piv.resistances.forEach((r) =>
          out.push({ key: `piv_${r.label}`, price: r.value, color: 'rgba(239,68,68,0.5)', style: 'dotted', title: r.label }),
        );
        out.push({ key: 'piv_P', price: piv.pivot, color: 'rgba(245,158,11,0.8)', style: 'solid', title: 'P' });
        piv.supports.forEach((s) => {
          if (s.value != null && s.value > 0) {
            out.push({ key: `piv_${s.label}`, price: s.value, color: 'rgba(34,197,94,0.5)', style: 'dotted', title: s.label });
          }
        });
      }
    }
    if (plotAnalystTargetsOnChart && fundamentals?.analyst) {
      const an = fundamentals.analyst;
      if (an.targetHigh != null && an.targetHigh > 0) {
        out.push({ key: 'pt_hi', price: an.targetHigh, color: 'rgba(168,85,247,0.75)', style: 'dashed', title: 'PT High' });
      }
      if (an.targetMean != null && an.targetMean > 0) {
        out.push({ key: 'pt_avg', price: an.targetMean, color: 'rgba(59,130,246,0.85)', style: 'dashed', title: 'PT Avg' });
      }
      if (an.targetLow != null && an.targetLow > 0) {
        out.push({ key: 'pt_lo', price: an.targetLow, color: 'rgba(245,158,11,0.75)', style: 'dashed', title: 'PT Low' });
      }
    }
    const symAlerts = alertsBySymbol[symbol] || [];
    for (const a of symAlerts) {
      if (!a.active || (a.kind !== 'price-above' && a.kind !== 'price-below')) continue;
      out.push({
        key: `alert_${a.id}`,
        price: a.threshold,
        color: 'rgba(245,158,11,0.9)',
        style: 'dashed',
        title: `Alert ${a.kind === 'price-above' ? '≥' : '≤'}`,
      });
    }
    return out;
  }, [plotSrOnChart, plotPivotsOnChart, plotAnalystTargetsOnChart, srLevels, timeframeBars, fundamentals?.analyst, alertsBySymbol, symbol]);

  const activePlotBadges = useMemo(() => {
    const fmtShort = (t: number) =>
      new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const out: { key: string; label: string; onClear: () => void }[] = [];
    if (plotSrOnChart) out.push({ key: 'sr', label: 'S/R', onClear: () => setPlotSrOnChart(false) });
    if (plotDivergencesOnChart) {
      out.push({
        key: 'div',
        label: 'Divs',
        onClear: () => {
          setPlotDivergencesOnChart(false);
          setPinnedDivergences([]);
        },
      });
    } else if (pinnedDivergences.length === 1) {
      const d = pinnedDivergences[0];
      out.push({
        key: `div_pin_${d.id}`,
        label: `Div: ${d.indicator} ${d.direction === 'bullish' ? 'Bull' : 'Bear'} · ${fmtShort(d.endTime)}`,
        onClear: () => setPinnedDivergences((prev) => removePinnedDivergence(prev, d.id)),
      });
    } else if (pinnedDivergences.length >= 2) {
      out.push({
        key: 'div_pins_all',
        label: `Divs (${pinnedDivergences.length})`,
        onClear: () => setPinnedDivergences([]),
      });
      for (const d of pinnedDivergences) {
        out.push({
          key: `div_pin_${d.id}`,
          label: `${d.indicator} ${d.direction === 'bullish' ? 'Bull' : 'Bear'} · ${fmtShort(d.endTime)}`,
          onClear: () => setPinnedDivergences((prev) => removePinnedDivergence(prev, d.id)),
        });
      }
    }
    if (!showPatterns && pinnedPatterns.length === 1) {
      const p = pinnedPatterns[0];
      const pk = patternKey(p);
      out.push({
        key: `pat_pin_${pk}`,
        label: `${p.name} · ${fmtShort(p.time)}`,
        onClear: () => setPinnedPatterns((prev) => removePinnedPattern(prev, pk)),
      });
    } else if (!showPatterns && pinnedPatterns.length >= 2) {
      out.push({
        key: 'pat_pins_all',
        label: `Patterns (${pinnedPatterns.length})`,
        onClear: () => setPinnedPatterns([]),
      });
      for (const p of pinnedPatterns) {
        const pk = patternKey(p);
        out.push({
          key: `pat_pin_${pk}`,
          label: `${p.name} · ${fmtShort(p.time)}`,
          onClear: () => setPinnedPatterns((prev) => removePinnedPattern(prev, pk)),
        });
      }
    }
    if (plotPivotsOnChart) out.push({ key: 'piv', label: `Pivots (${plotPivotsOnChart})`, onClear: () => setPlotPivotsOnChart(null) });
    if (plotAnalystTargetsOnChart) out.push({ key: 'pt', label: 'PT Bands', onClear: () => setPlotAnalystTargetsOnChart(false) });
    return out;
  }, [plotSrOnChart, plotDivergencesOnChart, pinnedDivergences, showPatterns, pinnedPatterns, plotPivotsOnChart, plotAnalystTargetsOnChart]);

  const pinnedSignalIds = useMemo(() => {
    const s = new Set<string>();
    for (const d of pinnedDivergences) s.add(`div_${d.id}`);
    for (const p of pinnedPatterns) s.add(`pat_${patternKey(p)}`);
    return s;
  }, [pinnedDivergences, pinnedPatterns]);

  const handleTogglePlotDivergences = useCallback(() => {
    if (plotDivergencesOnChart) {
      setPlotDivergencesOnChart(false);
      setPinnedDivergences([]);
    } else {
      setPlotDivergencesOnChart(true);
    }
  }, [plotDivergencesOnChart]);

  const baseStats = useMemo(
    () =>
      computeRiskStats(
        timeframeBars,
        quote?.fiftyTwoWeekLow ?? null,
        quote?.fiftyTwoWeekHigh ?? null,
        payload?.isIntraday ?? false,
        payload?.interval ?? interval,
        quote?.marketState,
      ),
    [timeframeBars, quote, payload?.isIntraday, payload?.interval, interval],
  );
  const stats = useMemo(() => {
    if (!baseStats) return null;
    const spyCmp = benchmarks.spy.length ? computeBenchmarkComparison(timeframeBars, benchmarks.spy) : null;
    const qqqCmp = benchmarks.qqq.length ? computeBenchmarkComparison(timeframeBars, benchmarks.qqq) : null;
    return {
      ...baseStats,
      betaVsSpy: spyCmp?.beta ?? null,
      rsVsSpyPct: spyCmp?.relativeStrengthPct ?? null,
      rsVsQqqPct: qqqCmp?.relativeStrengthPct ?? null,
    };
  }, [baseStats, timeframeBars, benchmarks.spy, benchmarks.qqq]);

  // Selected timeframe performance — acts as a MOVING WINDOW over the currently visible bars as you pan
  const fullPeriodPerf = useMemo(() => {
    if (!bars.length) return null;
    const labelMap: Record<string, string> = {
      '1d': '1D', '5d': '5D', '1mo': '1M', '3mo': '3M', '6mo': '6M',
      ytd: 'YTD', '1y': '1Y', '2y': '2Y', '5y': '5Y', '10y': '10Y', max: 'MAX',
    };
    const fromIdx = visibleRange
      ? Math.max(0, Math.min(bars.length - 1, visibleRange.from))
      : initialStartIdx;
    const toIdx = visibleRange ? Math.max(fromIdx, Math.min(bars.length - 1, visibleRange.to)) : bars.length - 1;
    const visibleSlice = bars.slice(fromIdx, toIdx + 1);
    const atLiveEdge = toIdx >= bars.length - 1 && Math.abs(fromIdx - initialStartIdx) <= 2;
    const isZoomed =
      visibleRange != null &&
      timeframeBars.length > 10 &&
      (Math.abs(fromIdx - initialStartIdx) > 3 || toIdx < bars.length - 3);
    return computePeriodPerformance(visibleSlice.length ? visibleSlice : timeframeBars, {
      label: isZoomed ? 'View' : (labelMap[range] || range.toUpperCase()),
      isCustom: isZoomed,
      isIntraday: payload?.isIntraday ?? false,
      interval: payload?.interval ?? interval,
      baselinePrice: range === '1d' && atLiveEdge ? quote?.previousClose ?? null : null,
    });
  }, [bars, timeframeBars, initialStartIdx, visibleRange, range, quote?.previousClose, payload?.isIntraday, payload?.interval, interval]);

  const activeTimeframeLabel = `${range.toUpperCase()} · ${interval === '1wk' ? '1W' : interval === '1mo' ? '1M' : interval === '1d' ? '1D' : interval}`;

  // Handlers
  const handleChangeRange = (nextRange: string) => {
    setRange(nextRange);
    setIntervalState(DEFAULT_INTERVAL[nextRange] || '1d');
  };

  const handleAddIndicator = (def: IndicatorDef) => {
    const uid = `${def.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setIndicators((prev) => {
      const samePlacementColors = new Set(
        prev
          .filter((a) => INDICATOR_MAP.get(a.id)?.placement === def.placement)
          .map((a) => a.color.toLowerCase()),
      );
      let pickedColor = def.defaultColor;
      if (samePlacementColors.has(pickedColor.toLowerCase())) {
        pickedColor =
          INDICATOR_COLOR_CYCLE.find((c) => !samePlacementColors.has(c.toLowerCase())) ||
          INDICATOR_COLOR_CYCLE[samePlacementColors.size % INDICATOR_COLOR_CYCLE.length];
      }
      return [
        ...prev,
        {
          uid,
          id: def.id,
          params: getDefaultParams(def),
          color: pickedColor,
          visible: true,
          paneHeight: def.placement === 'pane' ? 128 : undefined,
        },
      ];
    });
    setIndicatorsHidden(false);
  };

  const captureIndicatorSnapshot = (label: string): IndicatorUndoSnapshot => ({
    label,
    indicators: indicators.map((a) => ({ ...a, params: { ...a.params } })),
    indicatorsHidden,
    chartType,
    priceScaleMode,
    showEvents,
  });

  const handleRemoveIndicator = (uid: string) => {
    const removed = indicators.find((a) => a.uid === uid);
    if (removed) {
      const def = INDICATOR_MAP.get(removed.id);
      const snap = captureIndicatorSnapshot(def?.shortName || def?.name || 'indicator');
      setPendingUndo({ kind: 'indicators', snapshot: snap });
      showToast('undo', `Removed ${snap.label}`, undefined, 7000);
    }
    const remainingVisible = indicators.filter((a) => a.uid !== uid && a.visible).length;
    setIndicators((prev) => prev.filter((a) => a.uid !== uid));
    if (remainingVisible === 0) setIndicatorsHidden(false);
  };

  const handleSaveIndicator = (uid: string, params: Record<string, number | string>, color: string) => {
    setIndicators((prev) => prev.map((a) => (a.uid === uid ? { ...a, params, color } : a)));
  };

  const handleApplyPreset = (preset: 'trend' | 'momentum' | 'volatility' | 'clear') => {
    const snap = captureIndicatorSnapshot(preset === 'clear' ? 'clear indicators' : `${preset} preset`);
    setPendingUndo({ kind: 'indicators', snapshot: snap });
    setIndicatorsHidden(false);
    if (preset === 'clear') {
      setIndicators([]);
      showToast('undo', 'Cleared all indicators', undefined, 7000);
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
    showToast('undo', `Applied ${preset} preset`, undefined, 7000);
  };

  const currentDrawings = drawingsBySymbol[symbol] || [];
  const selectedDrawing = selectedDrawingId
    ? currentDrawings.find((d) => d.id === selectedDrawingId) || null
    : null;
  const handleAddDrawing = (d: DrawingObject) => {
    setDrawingsBySymbol((prev) => ({
      ...prev,
      [symbol]: [...(prev[symbol] || []), d],
    }));
  };
  const handleUpdateDrawing = (updated: DrawingObject) => {
    setDrawingsBySymbol((prev) => ({
      ...prev,
      [symbol]: (prev[symbol] || []).map((d) => (d.id === updated.id ? updated : d)),
    }));
  };
  const handleDeleteDrawing = (id: string) => {
    setDrawingsBySymbol((prev) => ({
      ...prev,
      [symbol]: (prev[symbol] || []).filter((d) => d.id !== id),
    }));
    if (selectedDrawingId === id) {
      setSelectedDrawingId(null);
      setSelectedDrawingAnchor(null);
    }
  };
  const handleUndoDrawing = () => {
    setDrawingsBySymbol((prev) => {
      const list = prev[symbol] || [];
      return { ...prev, [symbol]: list.slice(0, -1) };
    });
  };
  const handleClearDrawings = () => {
    const items = drawingsBySymbol[symbol] || [];
    if (!items.length) return;
    setPendingUndo({ kind: 'drawings', symbol, items });
    setSelectedDrawingId(null);
    setSelectedDrawingAnchor(null);
    setDrawingsBySymbol((prev) => ({ ...prev, [symbol]: [] }));
    showToast('undo', `Cleared ${items.length} drawing${items.length === 1 ? '' : 's'}`, undefined, 6000);
  };
  const handlePerformUndo = () => {
    if (!pendingUndo) return;
    if (pendingUndo.kind === 'drawings') {
      setDrawingsBySymbol((prev) => ({
        ...prev,
        [pendingUndo.symbol]: [...pendingUndo.items, ...(prev[pendingUndo.symbol] || [])],
      }));
    } else {
      const snap = pendingUndo.snapshot;
      setIndicators(snap.indicators.map((a) => ({ ...a, params: { ...a.params } })));
      setIndicatorsHidden(snap.indicatorsHidden);
      setChartType(snap.chartType);
      setPriceScaleMode(snap.priceScaleMode);
      setShowEvents(snap.showEvents);
    }
    setPendingUndo(null);
    setToast(null);
  };

  const handleShareWorkspace = async () => {
    const hash = encodeWorkspaceShareHash({
      symbol,
      range,
      interval,
      chartType,
      priceScaleMode,
      compareSymbol,
      compareNormalized,
      showEvents,
      indicators,
      drawings: currentDrawings,
    });
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      showToast('info', 'Shareable link copied to clipboard');
    } catch {
      window.location.hash = hash;
      setShareCopied(true);
      showToast('info', 'Updated URL hash — copy from address bar');
    }
    if (shareTimerRef.current != null) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => setShareCopied(false), 2000);
  };

  const handleSaveLayout = (name: string) => {
    const layout: SavedLayout = {
      id: `lay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      createdAt: Date.now(),
      chartType,
      priceScaleMode,
      indicators: indicators.map((a) => ({ ...a, params: { ...a.params } })),
      showEvents,
    };
    setSavedLayouts((prev) => [layout, ...prev].slice(0, 20));
    showToast('info', `Saved layout "${name}"`);
  };

  const handleApplyLayout = (layout: SavedLayout) => {
    const snap = captureIndicatorSnapshot(`layout "${layout.name}"`);
    setPendingUndo({ kind: 'indicators', snapshot: snap });
    setIndicatorsHidden(false);
    setChartType(layout.chartType);
    setPriceScaleMode(layout.priceScaleMode);
    setShowEvents(layout.showEvents);
    setIndicators(
      layout.indicators.map((a, idx) => ({
        ...a,
        uid: `${a.id}_l_${Date.now()}_${idx}`,
        params: { ...a.params },
      })),
    );
    setIndicatorsOpen(false);
    showToast('undo', `Applied layout "${layout.name}"`, undefined, 7000);
  };

  const handleDeleteLayout = (id: string) => {
    setSavedLayouts((prev) => prev.filter((l) => l.id !== id));
  };

  const handleAddAlert = (alert: Omit<PriceAlert, 'id' | 'active' | 'triggeredAt' | 'createdAt'>) => {
    const entry: PriceAlert = {
      ...alert,
      id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      active: true,
      triggeredAt: null,
      createdAt: Date.now(),
    };
    setAlertsBySymbol((prev) => ({
      ...prev,
      [alert.symbol]: [entry, ...(prev[alert.symbol] || [])],
    }));
  };

  const handleRearmAlert = (sym: string, id: string) => {
    setAlertsBySymbol((prev) => ({
      ...prev,
      [sym]: (prev[sym] || []).map((a) =>
        a.id === id ? { ...a, active: true, triggeredAt: null } : a,
      ),
    }));
  };

  const handleDeleteAlert = (sym: string, id: string) => {
    setAlertsBySymbol((prev) => ({
      ...prev,
      [sym]: (prev[sym] || []).filter((a) => a.id !== id),
    }));
  };

  const handleToggleNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setNotificationsEnabled(true);
      return;
    }
    if (Notification.permission !== 'denied') {
      const res = await Notification.requestPermission();
      setNotificationsEnabled(res === 'granted');
    }
  };

  const totalActiveAlerts = useMemo(
    () =>
      Object.values(alertsBySymbol).reduce(
        (acc, list) => acc + list.filter((a) => a.active && !a.triggeredAt).length,
        0,
      ),
    [alertsBySymbol],
  );
  const totalTriggeredAlerts = useMemo(
    () =>
      Object.values(alertsBySymbol).reduce(
        (acc, list) => acc + list.filter((a) => Boolean(a.triggeredAt)).length,
        0,
      ),
    [alertsBySymbol],
  );

  const toggleWatch = () => {
    setWatchlist((prev) => (prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [symbol, ...prev]));
  };

  const editingIndicator = editingUid ? indicators.find((a) => a.uid === editingUid) || null : null;

  const compareSeries = useMemo(() => {
    if (!compareSymbol || !comparePayload?.bars.length) return null;
    const usedColors = new Set(overlays.map((o) => o.plots[0]?.color.toLowerCase()).filter(Boolean));
    const preferred = ['#ec4899', '#06b6d4', '#14b8a6', '#a855f7', '#eab308'];
    const color = preferred.find((c) => !usedColors.has(c)) || '#ec4899';
    return { symbol: compareSymbol, color, bars: comparePayload.bars, normalized: compareNormalized };
  }, [compareSymbol, comparePayload, overlays, compareNormalized]);

  const captureCurrentLogicalRange = useCallback((): LogicalViewRange | null => {
    const live = getMainLogicalRange();
    if (live && Number.isFinite(live.from) && Number.isFinite(live.to) && live.to > live.from) {
      return { from: live.from, to: live.to };
    }
    if (visibleRange && Number.isFinite(visibleRange.from) && Number.isFinite(visibleRange.to) && visibleRange.to > visibleRange.from) {
      return { from: visibleRange.from, to: visibleRange.to };
    }
    return null;
  }, [getMainLogicalRange, visibleRange]);

  const applyLogicalRangeNow = useCallback((targetRange: LogicalViewRange) => {
    const entry = chartsRef.current.get('main');
    if (entry?.chart) {
      try {
        entry.chart.timeScale().setVisibleLogicalRange(targetRange as LogicalRange);
        return;
      } catch {
        // fall through to viewportCommand fallback
      }
    }
    setViewportCommand({ seq: ++viewportCmdSeqRef.current, kind: 'restore', range: targetRange });
  }, []);

  const canGoBackView = useMemo(
    () => viewHistory.some((e) => e.datasetKey === datasetKey),
    [viewHistory, datasetKey],
  );

  const returnFromInspection = useCallback(
    (fromPopstate = false) => {
      if (!inspection) return;
      const snap = inspection.snapshot;
      setInspection(null);
      // Restore range synchronously BEFORE mobile CSS hides <main>
      if (snap.datasetKey === datasetKey && snap.logicalRange) {
        applyLogicalRangeNow(snap.logicalRange);
      }
      if (isMobile) {
        setMobileTab(snap.fromMobileTab === 'chart' ? 'signals' : snap.fromMobileTab);
        setRestoreSignalsScroll({ seq: ++restoreScrollSeqRef.current, top: snap.signalsScrollTop });
      } else if (isTablet) {
        setDrawerTab(snap.fromDrawerTab);
        setTabletDrawerOpen(true);
        setRestoreSignalsScroll({ seq: ++restoreScrollSeqRef.current, top: snap.signalsScrollTop });
      }
      // Keep browser history synchronized (mobile/tablet: Depth 2 -> Depth 1 Signals; desktop: Depth 1 -> Depth 0)
      if (!fromPopstate) {
        popNavHistorySilently(1);
      }
    },
    [inspection, datasetKey, applyLogicalRangeNow, isMobile, isTablet, popNavHistorySilently],
  );

  const handleReturnFromInspection = useCallback(() => {
    returnFromInspection(false);
  }, [returnFromInspection]);

  const handleKeepInspectionView = useCallback(() => {
    if (inspection) {
      if (inspection.target.kind === 'divergence' && inspection.target.divergence) {
        const div = inspection.target.divergence;
        setPinnedDivergences((prev) => addPinnedDivergence(prev, div));
      } else if (inspection.target.kind === 'pattern' && inspection.target.pattern) {
        const pat = inspection.target.pattern;
        setPinnedPatterns((prev) => addPinnedPattern(prev, pat));
      }
      if (inspection.snapshot.logicalRange && inspection.snapshot.datasetKey === datasetKey) {
        setViewHistory((prev) =>
          pushViewHistory(prev, {
            datasetKey,
            range: inspection.snapshot.logicalRange!,
            label: 'Before signal',
          }),
        );
      }
    }
    setViewportCommand(null);
    setInspection(null);
    if (navDepthRef.current > 0) {
      popNavHistorySilently(navDepthRef.current);
    }
  }, [inspection, datasetKey, popNavHistorySilently]);

  // Browser / hardware Back button integration (Depth 2 inspect -> Depth 1 Signals/drawer -> Depth 0 Chart -> exit)
  const navStateRef = useRef({
    inspection,
    isMobile,
    isTablet,
    mobileTab,
    tabletDrawerOpen,
    returnFromInspection,
  });
  navStateRef.current = {
    inspection,
    isMobile,
    isTablet,
    mobileTab,
    tabletDrawerOpen,
    returnFromInspection,
  };
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      if (pendingSilentPopRef.current > 0) {
        pendingSilentPopRef.current -= 1;
        return;
      }
      const nextDepth =
        e.state && typeof e.state === 'object' && typeof e.state.depth === 'number'
          ? e.state.depth
          : 0;
      navDepthRef.current = nextDepth;
      const cur = navStateRef.current;
      if (cur.inspection != null) {
        cur.returnFromInspection(true);
      } else if (cur.isMobile && cur.mobileTab !== 'chart') {
        if (nextDepth === 0) {
          setMobileTab('chart');
        } else if (
          e.state?.tab === 'summary' ||
          e.state?.tab === 'signals' ||
          e.state?.tab === 'stats' ||
          e.state?.tab === 'company' ||
          e.state?.tab === 'watchlist'
        ) {
          setMobileTab(e.state.tab);
        }
      } else if (cur.isTablet && cur.tabletDrawerOpen && nextDepth === 0) {
        setTabletDrawerOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handlePreviousView = useCallback(() => {
    if (inspection) {
      handleReturnFromInspection();
      return;
    }
    const { entry, nextStack } = popViewHistory(viewHistory, datasetKey);
    setViewHistory(nextStack);
    if (entry) {
      applyLogicalRangeNow(entry.range);
    }
  }, [inspection, handleReturnFromInspection, viewHistory, datasetKey, applyLogicalRangeNow]);

  const handleResetView = useCallback(() => {
    const curRange = captureCurrentLogicalRange();
    if (curRange && bars.length > 0) {
      const hasIchimoku = overlays.some((ov) => Boolean(ov.cloud));
      const fullFrom = initialStartIdx - 0.5;
      const fullTo = bars.length - 0.5 + (hasIchimoku ? 28 : 5);
      const isModified = Math.abs(curRange.from - fullFrom) > 1.5 || Math.abs(curRange.to - fullTo) > 1.5;
      if (isModified) {
        setViewHistory((prev) =>
          pushViewHistory(prev, { datasetKey, range: curRange, label: 'Before reset' }),
        );
      }
    }
    const hadInspection = Boolean(inspection);
    setInspection(null);
    setResetSignal((n) => n + 1);
    if (hadInspection && mobileTab === 'chart' && !tabletDrawerOpen && navDepthRef.current > 0) {
      popNavHistorySilently(navDepthRef.current);
    }
  }, [captureCurrentLogicalRange, bars.length, overlays, initialStartIdx, datasetKey, inspection, mobileTab, tabletDrawerOpen, popNavHistorySilently]);

  const handleInspectPattern = (p: PatternMatch, scrollTop: number) => {
    const alreadyInspecting = Boolean(inspection && inspection.snapshot.datasetKey === datasetKey);
    const snapshot: SignalInspectionSnapshot = {
      datasetKey,
      logicalRange: captureCurrentLogicalRange(),
      fromMobileTab: mobileTab,
      fromTabletDrawerOpen: tabletDrawerOpen,
      fromDrawerTab: drawerTab,
      signalsScrollTop: scrollTop,
    };
    const subLabel = new Date(p.time * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    setInspection((prev) =>
      enterSignalInspection(prev, snapshot, {
        kind: 'pattern',
        id: `pat_${p.time}_${p.name}`,
        label: p.name,
        subLabel,
        direction: p.direction,
        time: p.time,
        pattern: p,
      }),
    );
    if (!alreadyInspecting) {
      pushNavHistory({ pulsetaNav: 'inspect', depth: navDepthRef.current >= 1 ? 2 : 1 });
    }
    setActiveTool('cursor');
    setRangeSelectMode(false);
    setViewportCommand({ seq: ++viewportCmdSeqRef.current, kind: 'focus', time: p.time });
    // Bypass selectMobileTab/closeTabletDrawer so Depth 1 (Signals/drawer) stays intact under Depth 2 (inspect)
    if (isMobile) setMobileTab('chart');
    if (isTablet) setTabletDrawerOpen(false);
  };

  const handleInspectDivergence = (d: DivergenceSignal, scrollTop: number) => {
    const alreadyInspecting = Boolean(inspection && inspection.snapshot.datasetKey === datasetKey);
    const snapshot: SignalInspectionSnapshot = {
      datasetKey,
      logicalRange: captureCurrentLogicalRange(),
      fromMobileTab: mobileTab,
      fromTabletDrawerOpen: tabletDrawerOpen,
      fromDrawerTab: drawerTab,
      signalsScrollTop: scrollTop,
    };
    const subLabel = new Date(d.endTime * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    setInspection((prev) =>
      enterSignalInspection(prev, snapshot, {
        kind: 'divergence',
        id: `div_${d.id}`,
        label: `${d.indicator} ${d.direction === 'bullish' ? 'Bull' : 'Bear'} Div`,
        subLabel,
        direction: d.direction,
        time: d.endTime,
        startTime: d.startTime,
        divergence: d,
      }),
    );
    if (!alreadyInspecting) {
      pushNavHistory({ pulsetaNav: 'inspect', depth: navDepthRef.current >= 1 ? 2 : 1 });
    }
    setActiveTool('cursor');
    setRangeSelectMode(false);
    setViewportCommand({
      seq: ++viewportCmdSeqRef.current,
      kind: 'focus',
      time: d.endTime,
      startTime: d.startTime,
    });
    if (isMobile) setMobileTab('chart');
    if (isTablet) setTabletDrawerOpen(false);
  };

  // Keyboard shortcuts: Escape (cancel mode / return from signal inspection) & Alt+ArrowLeft (Previous View)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeTool !== 'cursor') {
          setActiveTool('cursor');
        } else if (rangeSelectMode) {
          setRangeSelectMode(false);
        } else if (inspection) {
          handleReturnFromInspection();
        } else if (timeSelection) {
          setTimeSelection(null);
        }
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT' ||
            active.isContentEditable)
        ) {
          return;
        }
        if (inspection) {
          e.preventDefault();
          handleReturnFromInspection();
        } else if (canGoBackView) {
          e.preventDefault();
          handlePreviousView();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, rangeSelectMode, timeSelection, inspection, canGoBackView, handleReturnFromInspection, handlePreviousView]);

  const drawerOpen = isDesktop ? desktopDrawerOpen : tabletDrawerOpen;
  const sourceLabel = payload
    ? `${payload.source}${payload.cached ? ' (cached)' : ' · Live'}`
    : undefined;

  const handleToggleDrawer = () => {
    if (isDesktop) setDesktopDrawerOpen((v) => !v);
    else if (tabletDrawerOpen) closeTabletDrawer();
    else openTabletDrawer();
  };

  const handleSelectWatchSymbol = (s: string) => {
    setSymbol(s);
    if (isMobile) selectMobileTab('chart');
    if (isTablet) closeTabletDrawer();
  };

  return (
    <div className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-bg text-fg">
      <TopBar
        quote={quote}
        symbol={symbol}
        loading={loading}
        theme={theme}
        drawerOpen={drawerOpen}
        isWatched={watchlist.includes(symbol)}
        isMobile={isMobile}
        isTouch={isTouch}
        sourceLabel={sourceLabel}
        isSampleSource={isSampleSource}
        loadingHistory={loadingHistory}
        recentSearches={recentSearches}
        onRecentSearchesChange={setRecentSearches}
        alertCount={totalActiveAlerts}
        triggeredAlertCount={totalTriggeredAlerts}
        onToggleAlerts={(rect) => {
          setAlertsAnchorRect(rect);
          setAlertsOpen((v) => !v);
        }}
        authAvailable={authAvailable}
        authUser={authUser}
        syncStatus={syncStatus}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onSaveWorkspaceNow={handleSaveWorkspaceNow}
        onChangePassword={changeAccountPassword}
        onSelectSymbol={(s) => setSymbol(s)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleDrawer={handleToggleDrawer}
        onToggleWatch={toggleWatch}
        onRefresh={() => {
          loadChart(symbol, range, interval, true);
          setConsensusRefreshKey((k) => k + 1);
          if (infoVisible && !isSampleSource) {
            loadFundamentalsForSymbol(symbol, true);
          }
        }}
      />

      <ChartToolbar
        range={range}
        interval={interval}
        chartType={chartType}
        priceScaleMode={priceScaleMode}
        logScaleDisabled={Boolean(compareSymbol && compareNormalized)}
        activeIndicatorCount={visibleIndicatorCount}
        indicatorsHidden={effectiveHidden}
        onToggleIndicatorsHidden={() => setIndicatorsHidden((v) => !v)}
        showPatterns={showPatterns}
        showEvents={showEvents}
        rangeSelectMode={rangeSelectMode}
        compareSymbol={compareSymbol}
        compareNormalized={compareNormalized}
        isPhone={isPhone}
        isMobile={isMobile}
        isDesktop={isDesktop}
        isWideToolbar={isWideDesktop}
        drawToolsOpen={drawToolsOpen}
        activeTool={activeTool}
        onChangeRange={handleChangeRange}
        onChangeInterval={(iv) => setIntervalState(clampIntervalForRange(range, iv))}
        onChangeChartType={setChartType}
        onTogglePriceScaleMode={() => setPriceScaleMode((m) => (m === 'log' ? 'linear' : 'log'))}
        onOpenIndicators={() => setIndicatorsOpen(true)}
        onTogglePatterns={() => setShowPatterns((v) => !v)}
        onToggleEvents={() => setShowEvents((v) => !v)}
        onToggleRangeSelect={() => {
          setActiveTool('cursor');
          setRangeSelectMode((v) => !v);
          if (isMobile) selectMobileTab('chart');
        }}
        onToggleDrawTools={() => {
          setDrawToolsOpen((v) => !v);
          if (isMobile) selectMobileTab('chart');
        }}
        onSetCompare={(s) => setCompareSymbol(s)}
        onToggleCompareNormalized={() => setCompareNormalized((v) => !v)}
        onShareWorkspace={handleShareWorkspace}
        shareCopied={shareCopied}
        canGoBackView={canGoBackView || Boolean(inspection)}
        onPreviousView={handlePreviousView}
        onExportCsv={() => bars.length && exportBarsToCsv(symbol, range, interval, bars)}
        onResetView={handleResetView}
      />

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {(isDesktop || (isTablet && drawToolsOpen)) && (
          <DrawingRail
            orientation="vertical"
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
        )}

        {/* Charts Column (kept mounted across mobile tabs via CSS hidden to preserve pan/zoom) */}
        <main
          className={`flex-1 min-w-0 flex-col relative overflow-y-auto md:overflow-hidden ${
            isMobile && mobileTab !== 'chart' ? 'hidden' : 'flex'
          }`}
        >
          <PeriodPerformanceBar
            performance={fullPeriodPerf}
            hasSelection={Boolean(timeSelection)}
            currency={quote?.currency || 'USD'}
            priceHint={quote?.priceHint ?? 2}
            intraday={payload?.isIntraday ?? false}
            timezone={quote?.timezone}
            loading={loading}
            rangeSelectMode={rangeSelectMode}
            isMobile={isMobile}
            isTouch={isTouch}
            onClearSelection={() => setTimeSelection(null)}
            onOpenStats={() => {
              if (isMobile) {
                selectMobileTab('stats');
              } else if (isDesktop) {
                setDesktopDrawerOpen(true);
                setDrawerTab('stats');
              } else {
                openTabletDrawer('stats');
              }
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
                  setLoadedDatasetKey(`${symbol}|sample|${Date.now()}`);
                  setVisibleRange(null);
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
                datasetKey={datasetKey}
                symbol={quote?.symbol || symbol}
                bars={bars}
                initialStartTime={initialStartTime}
                chartType={chartType}
                priceScaleMode={priceScaleMode}
                interval={payload?.interval ?? interval}
                theme={theme}
                intraday={payload?.isIntraday ?? false}
                timezone={quote?.timezone}
                priceHint={quote?.priceHint ?? 2}
                showTimeAxis={displayedPanes.length === 0 || (!isMobile && displayedPanes.length >= 3)}
                showVolumeOverlay={!hasVolumePane}
                overlays={displayedOverlays}
                patterns={patterns}
                showPatterns={showPatterns}
                showEvents={showEvents}
                events={payload?.events || []}
                earningsEvents={fundamentals?.earningsEvents || []}
                viewportCommand={viewportCommand}
                pinnedPatterns={pinnedPatterns}
                inspectedPattern={inspection?.target.kind === 'pattern' ? inspection.target.pattern ?? null : null}
                inspectionTarget={inspection?.target ?? null}
                onReturnFromInspection={handleReturnFromInspection}
                onKeepInspectionView={handleKeepInspectionView}
                volumeProfile={displayedVolumeProfile}
                vpIndicator={effectiveHidden ? null : vpIndicator}
                plottedPriceLines={plottedPriceLines}
                activePlotBadges={activePlotBadges}
                compare={compareSeries}
                activeTool={activeTool}
                rangeSelectMode={rangeSelectMode}
                timeSelection={timeSelection}
                magnet={magnet}
                drawings={currentDrawings}
                selectedDrawingId={selectedDrawingId}
                onSelectDrawing={(id, anchor) => {
                  setSelectedDrawingId(id);
                  setSelectedDrawingAnchor(anchor);
                }}
                plottedDivergences={resolveVisibleDivergences(
                  divergences,
                  plotDivergencesOnChart,
                  pinnedDivergences,
                  inspection?.target.kind === 'divergence' ? inspection.target.divergence ?? null : null,
                )}
                isMobile={isMobile}
                isCompact={isCompact}
                isDesktop={isDesktop}
                hasMultiplePanes={displayedPanes.length >= 2}
                hiddenIndicatorCount={effectiveHidden ? visibleIndicatorCount : 0}
                onShowIndicators={() => setIndicatorsHidden(false)}
                drawingCount={currentDrawings.length}
                onUndoDrawing={handleUndoDrawing}
                onCancelMode={() => {
                  setActiveTool('cursor');
                  setRangeSelectMode(false);
                }}
                onAddDrawing={handleAddDrawing}
                onToolComplete={() => setActiveTool('cursor')}
                onTimeSelectionChange={setTimeSelection}
                onRangeSelectComplete={() => setRangeSelectMode(false)}
                onUserInteract={() => {
                  userInteractedRef.current = true;
                }}
                onConfigureIndicator={(uid) => setEditingUid(uid)}
                onRemoveIndicator={handleRemoveIndicator}
                onClearCompare={() => setCompareSymbol(null)}
                onToggleCompareNormalized={() => setCompareNormalized((v) => !v)}
                registerChart={registerChart}
                onLogicalRangeChange={handleLogicalRangeChange}
                onHoverTime={handleHoverTime}
                resetSignal={resetSignal}
              />

              {/* Synchronized Sub-Panes (compact scroll stack when 3+ panes on desktop/tablet) */}
              {!isMobile && displayedPanes.length >= 3 ? (
                <div className="max-h-[46%] overflow-y-auto shrink-0 border-t border-border">
                  {displayedPanes.map((pane, idx) => (
                    <IndicatorPane
                      key={pane.uid}
                      datasetKey={datasetKey}
                      indicator={pane}
                      bars={bars}
                      theme={theme}
                      height={displayedPanes.length >= 4 ? 92 : 104}
                      showTimeAxis={idx === displayedPanes.length - 1}
                      intraday={payload?.isIntraday ?? false}
                      isCompact={isCompact}
                      isMobile={isMobile}
                      getMainLogicalRange={getMainLogicalRange}
                      registerChart={registerChart}
                      onLogicalRangeChange={handleLogicalRangeChange}
                      onHoverTime={handleHoverTime}
                      onConfigure={(uid) => setEditingUid(uid)}
                      onRemove={handleRemoveIndicator}
                    />
                  ))}
                </div>
              ) : (
                displayedPanes.map((pane, idx) => (
                  <IndicatorPane
                    key={pane.uid}
                    datasetKey={datasetKey}
                    indicator={pane}
                    bars={bars}
                    theme={theme}
                    height={
                      Math.min(
                        160,
                        Math.max(100, indicators.find((a) => a.uid === pane.uid)?.paneHeight || 124),
                      )
                    }
                    showTimeAxis={idx === displayedPanes.length - 1}
                    intraday={payload?.isIntraday ?? false}
                    isCompact={isCompact}
                    isMobile={isMobile}
                    getMainLogicalRange={getMainLogicalRange}
                    registerChart={registerChart}
                    onLogicalRangeChange={handleLogicalRangeChange}
                    onHoverTime={handleHoverTime}
                    onConfigure={(uid) => setEditingUid(uid)}
                    onRemove={handleRemoveIndicator}
                  />
                ))
              )}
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

        {isMobile && mobileTab !== 'chart' && (
          <AnalysisDrawer
            open={true}
            mode="inline"
            isTouch={isTouch}
            activeTab={mobileTab}
            onTabChange={(tab) => selectMobileTab(tab)}
            companySubTab={companySubTab}
            onCompanySubTabChange={setCompanySubTab}
            quote={quote}
            bars={bars}
            summary={summary}
            summaryBasis={isSampleSource ? 'Sample · Daily' : summaryTf === 'weekly' ? 'Weekly · Stationary' : 'Daily · Stationary'}
            summaryTf={summaryTf}
            onSummaryTfChange={setSummaryTf}
            mtfMatrix={mtfMatrix}
            mtfLoading={mtfIntraday.loading}
            onLoadIntradayMtf={!isSampleSource ? () => loadIntradayMtf(symbol, false) : undefined}
            activeTimeframeLabel={activeTimeframeLabel}
            patterns={patterns}
            srLevels={srLevels}
            divergences={divergences}
            squeezeReadiness={squeezeReadiness}
            confluenceZones={confluenceZones}
            plotDivergencesOnChart={plotDivergencesOnChart}
            onTogglePlotDivergences={handleTogglePlotDivergences}
            stats={stats}
            benchmarksLoading={benchmarks.loading}
            onLoadBenchmarks={!isSampleSource ? () => loadBenchmarks(range, interval) : undefined}
            plotSrOnChart={plotSrOnChart}
            onTogglePlotSr={() => setPlotSrOnChart((v) => !v)}
            plotPivotsOnChart={plotPivotsOnChart}
            onTogglePlotPivots={(m) => setPlotPivotsOnChart((cur) => (cur === m ? null : m))}
            plotAnalystTargetsOnChart={plotAnalystTargetsOnChart}
            onTogglePlotAnalystTargets={() => setPlotAnalystTargetsOnChart((v) => !v)}
            fundamentals={fundamentals}
            fundamentalsLoading={fundamentalsLoading}
            fundamentalsError={fundamentalsError}
            isSampleSource={isSampleSource}
            watchlistQuotes={watchlistQuotes}
            activeSymbol={symbol}
            onClose={() => selectMobileTab('chart')}
            onInspectPattern={handleInspectPattern}
            onInspectDivergence={handleInspectDivergence}
            activeInspectedSignalId={inspection?.target.id ?? null}
            pinnedSignalIds={pinnedSignalIds}
            restoreSignalsScroll={restoreSignalsScroll}
            onSelectSymbol={handleSelectWatchSymbol}
            onRemoveWatch={(s) => setWatchlist((prev) => prev.filter((x) => x !== s))}
            onRetryFundamentals={() => loadFundamentalsForSymbol(symbol, true)}
            onLoadFundamentals={() => loadFundamentalsForSymbol(symbol, false)}
            onOpenAnalysts={handleOpenAnalysts}
            onOpenFinancialsModal={handleOpenFinancialsModal}
          />
        )}

        {isDesktop && (
          <AnalysisDrawer
            open={desktopDrawerOpen}
            mode="docked"
            isTouch={isTouch}
            drawerWidthOverride={drawerWidthPref}
            onDrawerWidthChange={setDrawerWidthPref}
            textSizeOverride={drawerTextSizePref}
            onTextSizeChange={setDrawerTextSizePref}
            activeTab={drawerTab}
            onTabChange={setDrawerTab}
            companySubTab={companySubTab}
            onCompanySubTabChange={setCompanySubTab}
            quote={quote}
            bars={bars}
            summary={summary}
            summaryBasis={isSampleSource ? 'Sample · Daily' : summaryTf === 'weekly' ? 'Weekly · Stationary' : 'Daily · Stationary'}
            summaryTf={summaryTf}
            onSummaryTfChange={setSummaryTf}
            mtfMatrix={mtfMatrix}
            mtfLoading={mtfIntraday.loading}
            onLoadIntradayMtf={!isSampleSource ? () => loadIntradayMtf(symbol, false) : undefined}
            activeTimeframeLabel={activeTimeframeLabel}
            patterns={patterns}
            srLevels={srLevels}
            divergences={divergences}
            squeezeReadiness={squeezeReadiness}
            confluenceZones={confluenceZones}
            plotDivergencesOnChart={plotDivergencesOnChart}
            onTogglePlotDivergences={handleTogglePlotDivergences}
            stats={stats}
            benchmarksLoading={benchmarks.loading}
            onLoadBenchmarks={!isSampleSource ? () => loadBenchmarks(range, interval) : undefined}
            plotSrOnChart={plotSrOnChart}
            onTogglePlotSr={() => setPlotSrOnChart((v) => !v)}
            plotPivotsOnChart={plotPivotsOnChart}
            onTogglePlotPivots={(m) => setPlotPivotsOnChart((cur) => (cur === m ? null : m))}
            plotAnalystTargetsOnChart={plotAnalystTargetsOnChart}
            onTogglePlotAnalystTargets={() => setPlotAnalystTargetsOnChart((v) => !v)}
            fundamentals={fundamentals}
            fundamentalsLoading={fundamentalsLoading}
            fundamentalsError={fundamentalsError}
            isSampleSource={isSampleSource}
            watchlistQuotes={watchlistQuotes}
            activeSymbol={symbol}
            onClose={() => setDesktopDrawerOpen(false)}
            onInspectPattern={handleInspectPattern}
            onInspectDivergence={handleInspectDivergence}
            activeInspectedSignalId={inspection?.target.id ?? null}
            pinnedSignalIds={pinnedSignalIds}
            restoreSignalsScroll={restoreSignalsScroll}
            onSelectSymbol={handleSelectWatchSymbol}
            onRemoveWatch={(s) => setWatchlist((prev) => prev.filter((x) => x !== s))}
            onRetryFundamentals={() => loadFundamentalsForSymbol(symbol, true)}
            onLoadFundamentals={() => loadFundamentalsForSymbol(symbol, false)}
            onOpenAnalysts={handleOpenAnalysts}
            onOpenFinancialsModal={handleOpenFinancialsModal}
          />
        )}

        {isTablet && (
          <AnalysisDrawer
            open={tabletDrawerOpen}
            mode="overlay"
            isTouch={isTouch}
            textSizeOverride={drawerTextSizePref}
            onTextSizeChange={setDrawerTextSizePref}
            activeTab={drawerTab}
            onTabChange={setDrawerTab}
            companySubTab={companySubTab}
            onCompanySubTabChange={setCompanySubTab}
            quote={quote}
            bars={bars}
            summary={summary}
            summaryBasis={isSampleSource ? 'Sample · Daily' : summaryTf === 'weekly' ? 'Weekly · Stationary' : 'Daily · Stationary'}
            summaryTf={summaryTf}
            onSummaryTfChange={setSummaryTf}
            mtfMatrix={mtfMatrix}
            mtfLoading={mtfIntraday.loading}
            onLoadIntradayMtf={!isSampleSource ? () => loadIntradayMtf(symbol, false) : undefined}
            activeTimeframeLabel={activeTimeframeLabel}
            patterns={patterns}
            srLevels={srLevels}
            divergences={divergences}
            squeezeReadiness={squeezeReadiness}
            confluenceZones={confluenceZones}
            plotDivergencesOnChart={plotDivergencesOnChart}
            onTogglePlotDivergences={handleTogglePlotDivergences}
            stats={stats}
            benchmarksLoading={benchmarks.loading}
            onLoadBenchmarks={!isSampleSource ? () => loadBenchmarks(range, interval) : undefined}
            plotSrOnChart={plotSrOnChart}
            onTogglePlotSr={() => setPlotSrOnChart((v) => !v)}
            plotPivotsOnChart={plotPivotsOnChart}
            onTogglePlotPivots={(m) => setPlotPivotsOnChart((cur) => (cur === m ? null : m))}
            plotAnalystTargetsOnChart={plotAnalystTargetsOnChart}
            onTogglePlotAnalystTargets={() => setPlotAnalystTargetsOnChart((v) => !v)}
            fundamentals={fundamentals}
            fundamentalsLoading={fundamentalsLoading}
            fundamentalsError={fundamentalsError}
            isSampleSource={isSampleSource}
            watchlistQuotes={watchlistQuotes}
            activeSymbol={symbol}
            onClose={() => closeTabletDrawer()}
            onInspectPattern={handleInspectPattern}
            onInspectDivergence={handleInspectDivergence}
            activeInspectedSignalId={inspection?.target.id ?? null}
            pinnedSignalIds={pinnedSignalIds}
            restoreSignalsScroll={restoreSignalsScroll}
            onSelectSymbol={handleSelectWatchSymbol}
            onRemoveWatch={(s) => setWatchlist((prev) => prev.filter((x) => x !== s))}
            onRetryFundamentals={() => loadFundamentalsForSymbol(symbol, true)}
            onLoadFundamentals={() => loadFundamentalsForSymbol(symbol, false)}
            onOpenAnalysts={handleOpenAnalysts}
            onOpenFinancialsModal={handleOpenFinancialsModal}
          />
        )}
      </div>

      {/* Collapsible Horizontal Drawing Strip on Phones */}
      {isMobile && mobileTab === 'chart' && drawToolsOpen && (
        <DrawingRail
          orientation="horizontal"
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
          onClose={() => {
            setActiveTool('cursor');
            setDrawToolsOpen(false);
          }}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav
        activeTab={mobileTab}
        onSelectTab={selectMobileTab}
        patternCount={patterns.length}
      />

      {/* Minimal Bottom Status Strip (Tablet & Desktop) */}
      <footer className="hidden md:flex h-[24px] shrink-0 px-3 bg-surface border-t border-border items-center justify-between text-[10px] text-fg-subtle select-none">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${isSampleSource ? 'bg-warn' : 'bg-bull'}`} />
            {sourceLabel || 'Connecting…'}
          </span>
          {payload && <span>Updated {formatRelativeTime(payload.fetchedAt)}</span>}
          {bars.length > 0 && <span className="font-mono">{bars.length} bars</span>}
          {loadingHistory && (
            <span className="flex items-center gap-1 text-accent">
              <RefreshCw className="w-2.5 h-2.5 animate-spin" />
              Loading history…
            </span>
          )}
          {!loadingHistory && !hasMoreLeft && bars.length > 0 && (
            <span className="text-fg-subtle/80">Earliest data</span>
          )}
          {activeTool !== 'cursor' && (
            <span className="text-accent font-medium">
              Drawing: {activeTool} (Esc to cancel)
            </span>
          )}
        </div>
        {!isTouch && (
          <div className="hidden sm:flex items-center gap-3">
            <span>
              {INDICATOR_MAP.size} indicators ready
            </span>
            <span>
              <kbd className="font-mono">/</kbd> search · Scroll to zoom · Drag to pan
            </span>
          </div>
        )}
      </footer>

      <IndicatorsModal
        open={indicatorsOpen}
        active={indicators}
        savedLayouts={savedLayouts}
        onClose={() => setIndicatorsOpen(false)}
        onAdd={handleAddIndicator}
        onRemove={handleRemoveIndicator}
        onConfigure={(uid) => setEditingUid(uid)}
        onApplyPreset={handleApplyPreset}
        onSaveLayout={handleSaveLayout}
        onApplyLayout={handleApplyLayout}
        onDeleteLayout={handleDeleteLayout}
      />

      <IndicatorSettingsModal
        indicator={editingIndicator}
        onClose={() => setEditingUid(null)}
        onSave={handleSaveIndicator}
      />

      <FinancialsModal
        open={financialsModalOpen}
        fundamentals={fundamentals}
        currentPrice={quote?.price ?? null}
        initialTab={financialsModalTab}
        initialPeriodType={financialsModalPeriodType}
        initialAnalystsViewMode={financialsModalAnalystsViewMode}
        onClose={() => setFinancialsModalOpen(false)}
      />

      <DrawingPropertiesPopover
        drawing={selectedDrawing}
        anchorPos={selectedDrawingAnchor}
        isMobile={isMobile}
        intraday={payload?.isIntraday ?? false}
        priceHint={quote?.priceHint ?? 2}
        onUpdate={handleUpdateDrawing}
        onDelete={handleDeleteDrawing}
        onClose={() => {
          setSelectedDrawingId(null);
          setSelectedDrawingAnchor(null);
        }}
      />

      <AlertsPopover
        open={alertsOpen}
        anchorRect={alertsAnchorRect}
        isMobile={isMobile}
        symbol={symbol}
        currentPrice={quote?.symbol === symbol ? quote.price : null}
        currentRsi14={currentRsi14}
        priceHint={quote?.priceHint ?? 2}
        alertsBySymbol={alertsBySymbol}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        onAddAlert={handleAddAlert}
        onRearmAlert={handleRearmAlert}
        onDeleteAlert={handleDeleteAlert}
        onSelectSymbol={(s) => setSymbol(s)}
        onClose={() => setAlertsOpen(false)}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onRegister={handleRegister}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 md:bottom-8 left-1/2 -translate-x-1/2 z-[145] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border shadow-2xl backdrop-blur-md text-xs max-w-[92vw] ${
            toast.kind === 'alert'
              ? 'bg-warn/15 border-warn/50 text-fg'
              : 'bg-surface/95 border-border-strong text-fg'
          }`}
        >
          {toast.kind === 'alert' && <Bell className="w-3.5 h-3.5 text-warn shrink-0" />}
          <div className="min-w-0">
            <span className="font-semibold">{toast.text}</span>
            {toast.subText && <span className="ml-1.5 text-fg-muted font-mono text-[11px]">{toast.subText}</span>}
          </div>
          {toast.kind === 'undo' && pendingUndo && (
            <button
              type="button"
              onClick={handlePerformUndo}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent text-white text-[11px] font-semibold shrink-0 hover:bg-accent/90"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setToast(null);
              setPendingUndo(null);
            }}
            aria-label="Dismiss notification"
            className="p-0.5 text-fg-subtle hover:text-fg shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
