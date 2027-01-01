import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import { ArrowLeft, EyeOff, Settings2, Undo2, X } from 'lucide-react';
import type {
  ActiveIndicator,
  Bar,
  ChartType,
  ComputedIndicator,
  DivergenceSignal,
  DrawingObject,
  DrawingTool,
  EarningsEvent,
  MarketEvent,
  PatternMatch,
  TimeRangeSelection,
  VolumeProfileBucket,
} from '../types/market';
import { toHeikinAshi } from '../ta/math';
import { getIndicatorEducation } from '../ta/education';
import {
  formatDateTime,
  formatPrice,
  formatShortTime,
  formatSignedPrice,
  formatTimezoneAbbr,
  formatVolume,
  readableTextColor,
} from '../utils/format';
import { DrawingOverlay, type CloudSeriesData } from './DrawingOverlay';
import { InfoTooltip } from './InfoTooltip';
import {
  computeFocusLogicalRange,
  resolveVisiblePatterns,
  type SignalInspectionTarget,
  type ViewportCommand,
} from '../utils/viewHistory';

export interface CompareSeriesData {
  symbol: string;
  color: string;
  bars: Bar[];
  normalized: boolean;
}

export interface PlottedPriceLine {
  key: string;
  price: number;
  color: string;
  style?: 'solid' | 'dashed' | 'dotted';
  title: string;
}

interface ChartPinItem {
  id: string;
  kind: 'earnings' | 'dividend' | 'split';
  barTime: number;
  eventTime: number;
  label: string;
  tone: 'bull' | 'bear' | 'accent' | 'cyan' | 'warn';
  title: string;
  detail: string;
  subDetail?: string;
}

interface MainChartProps {
  datasetKey: string;
  symbol: string;
  bars: Bar[];
  initialStartTime?: number | null;
  chartType: ChartType;
  priceScaleMode?: 'linear' | 'log';
  interval?: string;
  theme: 'dark' | 'light';
  intraday: boolean;
  timezone?: string;
  priceHint: number;
  showTimeAxis: boolean;
  showVolumeOverlay: boolean;
  overlays: ComputedIndicator[];
  patterns: PatternMatch[];
  showPatterns: boolean;
  showEvents?: boolean;
  events?: MarketEvent[];
  earningsEvents?: EarningsEvent[];
  viewportCommand?: ViewportCommand | null;
  pinnedPatterns?: PatternMatch[];
  inspectedPattern?: PatternMatch | null;
  inspectionTarget?: SignalInspectionTarget | null;
  onReturnFromInspection?: () => void;
  onKeepInspectionView?: () => void;
  volumeProfile: VolumeProfileBucket[] | null;
  vpIndicator?: ActiveIndicator | null;
  plottedPriceLines?: PlottedPriceLine[];
  activePlotBadges?: { key: string; label: string; onClear: () => void }[];
  compare: CompareSeriesData | null;
  activeTool: DrawingTool;
  rangeSelectMode: boolean;
  timeSelection: TimeRangeSelection | null;
  magnet: boolean;
  drawings: DrawingObject[];
  selectedDrawingId?: string | null;
  onSelectDrawing?: (id: string | null, anchor: { x: number; y: number } | null) => void;
  plottedDivergences?: DivergenceSignal[];
  isMobile?: boolean;
  isCompact?: boolean;
  isDesktop?: boolean;
  hasMultiplePanes?: boolean;
  hiddenIndicatorCount?: number;
  onShowIndicators?: () => void;
  drawingCount?: number;
  onUndoDrawing?: () => void;
  onCancelMode?: () => void;
  onAddDrawing: (d: DrawingObject) => void;
  onToolComplete: () => void;
  onTimeSelectionChange: (sel: TimeRangeSelection | null) => void;
  onRangeSelectComplete: () => void;
  onUserInteract: () => void;
  onConfigureIndicator: (uid: string) => void;
  onRemoveIndicator: (uid: string) => void;
  onClearCompare: () => void;
  onToggleCompareNormalized?: () => void;
  registerChart: (
    id: string,
    chart: IChartApi | null,
    series: ISeriesApi<SeriesType> | null,
    valueByTime?: Map<number, number>,
    datasetKey?: string,
  ) => void;
  onLogicalRangeChange: (sourceId: string, range: LogicalRange | null, datasetKey?: string) => void;
  onHoverTime: (sourceId: string, time: Time | null) => void;
  resetSignal: number;
}

function mapLineStyle(s?: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (s === 'dashed') return LineStyle.Dashed;
  if (s === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

export function MainChart({
  datasetKey,
  symbol,
  bars,
  initialStartTime = null,
  chartType,
  priceScaleMode = 'linear',
  interval,
  theme,
  intraday,
  timezone,
  priceHint,
  showTimeAxis,
  showVolumeOverlay,
  overlays,
  patterns,
  showPatterns,
  showEvents = true,
  events = [],
  earningsEvents = [],
  viewportCommand = null,
  pinnedPatterns = [],
  inspectedPattern = null,
  inspectionTarget = null,
  onReturnFromInspection,
  onKeepInspectionView,
  volumeProfile,
  vpIndicator = null,
  plottedPriceLines = [],
  activePlotBadges = [],
  compare,
  activeTool,
  rangeSelectMode,
  timeSelection,
  magnet,
  drawings,
  selectedDrawingId = null,
  onSelectDrawing,
  plottedDivergences,
  isMobile = false,
  isCompact = false,
  isDesktop = true,
  hasMultiplePanes = false,
  hiddenIndicatorCount = 0,
  onShowIndicators,
  drawingCount = 0,
  onUndoDrawing,
  onCancelMode,
  onAddDrawing,
  onToolComplete,
  onTimeSelectionChange,
  onRangeSelectComplete,
  onUserInteract,
  onConfigureIndicator,
  onRemoveIndicator,
  onClearCompare,
  onToggleCompareNormalized,
  registerChart,
  onLogicalRangeChange,
  onHoverTime,
  resetSignal,
}: MainChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const aliveChartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const cmpSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const cmpScaleIdRef = useRef<string | null>(null);
  const overlaySeriesRef = useRef<Map<string, ISeriesApi<SeriesType>>>(new Map());
  const overlayPriceLinesRef = useRef<Map<string, IPriceLine[]>>(new Map());
  const plottedLinesRef = useRef<IPriceLine[]>([]);
  const markersApiRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const barMapRef = useRef<Map<number, Bar>>(new Map());
  const closeMapRef = useRef<Map<number, number>>(new Map());
  const lastDatasetKeyRef = useRef<string>('');
  const currentDatasetKeyRef = useRef<string>(datasetKey);
  currentDatasetKeyRef.current = datasetKey;
  const lastFirstTimeRef = useRef<number | null>(null);
  const lastHandledCmdSeqRef = useRef<number>(0);
  const hasFittedRef = useRef<boolean>(false);
  const suppressRangeSyncRef = useRef<boolean>(false);
  const compareSymbol = compare?.symbol || '';
  const compareNormalized = Boolean(compare?.normalized);
  const hasIchimoku = useMemo(() => overlays.some((ov) => Boolean(ov.cloud)), [overlays]);
  const clouds = useMemo<CloudSeriesData[]>(
    () => overlays.filter((ov) => ov.cloud).map((ov) => ov.cloud!),
    [overlays],
  );
  const vpSummary = useMemo(() => {
    if (!volumeProfile || volumeProfile.length === 0) return null;
    let poc: number | null = null;
    let vah: number | null = null;
    let val: number | null = null;
    for (const b of volumeProfile) {
      if (b.isPoc) poc = b.priceMid;
      if (b.inValueArea) {
        if (vah == null || b.priceHigh > vah) vah = b.priceHigh;
        if (val == null || b.priceLow < val) val = b.priceLow;
      }
    }
    if (poc == null) return null;
    return { poc, vah, val };
  }, [volumeProfile]);

  const [chartState, setChartState] = useState<{ chart: IChartApi | null; series: ISeriesApi<SeriesType> | null }>({
    chart: null,
    series: null,
  });
  const [hoveredBar, setHoveredBar] = useState<Bar | null>(null);
  const [pinCoords, setPinCoords] = useState<{ pin: ChartPinItem; x: number }[]>([]);
  const [activePin, setActivePin] = useState<ChartPinItem | null>(null);

  const isAlive = () => aliveChartRef.current != null && aliveChartRef.current === chartState.chart;

  const displayBars = useMemo(
    () => (chartType === 'heikin-ashi' ? toHeikinAshi(bars) : bars),
    [bars, chartType],
  );
  const hasNegativePrices = useMemo(() => displayBars.some((b) => b.low < 0), [displayBars]);

  // Keep latest maps updated for crosshair handler without recreating chart
  const lastIdx = displayBars.length - 1;
  const activeBar = hoveredBar || (displayBars.length ? displayBars[lastIdx] : null);
  const activeIdx = useMemo(() => {
    if (!activeBar || !displayBars.length) return -1;
    if (!hoveredBar) return lastIdx;
    return displayBars.findIndex((b) => b.time === activeBar.time);
  }, [activeBar, hoveredBar, displayBars, lastIdx]);
  const prevBar = activeIdx > 0 ? displayBars[activeIdx - 1] : null;
  const deltaBaseline =
    chartType === 'heikin-ashi' || !prevBar ? activeBar?.open ?? 0 : prevBar.close;
  const barChange = activeBar ? activeBar.close - deltaBaseline : 0;
  const barChangePct = activeBar && deltaBaseline ? (barChange / deltaBaseline) * 100 : 0;
  const barChangeTitle =
    chartType === 'heikin-ashi'
      ? 'Heikin-Ashi synthetic bar change (Close vs Open)'
      : prevBar
        ? 'Change vs previous bar close'
        : 'Change vs bar open';

  // Keep latest callbacks in refs so chart listeners never close over stale handlers
  const onLogicalRangeChangeRef = useRef(onLogicalRangeChange);
  const onHoverTimeRef = useRef(onHoverTime);
  useEffect(() => {
    onLogicalRangeChangeRef.current = onLogicalRangeChange;
    onHoverTimeRef.current = onHoverTime;
  }, [onLogicalRangeChange, onHoverTime]);

  // 1. Create / recreate chart instance ONLY on structural changes (never on backfill bar merges)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const upColor = isDark ? '#22c55e' : '#16a34a';
    const downColor = isDark ? '#ef4444' : '#dc2626';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0b0e14' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
        fontFamily: '"JetBrains Mono", Inter, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' },
        horzLines: { color: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? 'rgba(148,163,184,0.4)' : 'rgba(15,23,42,0.32)',
          width: 1,
          style: LineStyle.Dashed,
          labelVisible: showTimeAxis,
        },
        horzLine: {
          color: isDark ? 'rgba(148,163,184,0.4)' : 'rgba(15,23,42,0.32)',
          width: 1,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        minimumWidth: 68,
        borderColor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.10)',
        scaleMargins: {
          top: 0.1,
          bottom: showVolumeOverlay ? 0.22 : 0.08,
        },
      },
      leftPriceScale: {
        visible: Boolean(compareSymbol) && !compareNormalized,
        borderColor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.10)',
      },
      timeScale: {
        visible: showTimeAxis,
        borderColor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.10)',
        timeVisible: intraday,
        secondsVisible: false,
        rightOffset: 6,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    });

    const precision = Math.max(2, priceHint);
    const minMove = Number((1 / Math.pow(10, precision)).toFixed(precision));
    const priceFormat = { type: 'price' as const, precision, minMove };

    let mainSeries: ISeriesApi<SeriesType>;
    if (chartType === 'candlestick' || chartType === 'heikin-ashi') {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
        priceFormat,
      });
    } else if (chartType === 'hollow') {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: 'transparent',
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
        priceFormat,
      });
    } else if (chartType === 'bar') {
      mainSeries = chart.addSeries(BarSeries, { upColor, downColor, priceFormat });
    } else if (chartType === 'line') {
      mainSeries = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 2, priceFormat });
    } else if (chartType === 'area') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#3b82f6',
        lineWidth: 2,
        topColor: isDark ? 'rgba(59,130,246,0.28)' : 'rgba(37,99,235,0.20)',
        bottomColor: isDark ? 'rgba(59,130,246,0.01)' : 'rgba(37,99,235,0.01)',
        priceFormat,
      });
    } else {
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: bars[0]?.close ?? 0 },
        topLineColor: upColor,
        topFillColor1: isDark ? 'rgba(34,197,94,0.24)' : 'rgba(22,163,74,0.18)',
        topFillColor2: 'rgba(34,197,94,0.01)',
        bottomLineColor: downColor,
        bottomFillColor1: 'rgba(239,68,68,0.01)',
        bottomFillColor2: isDark ? 'rgba(239,68,68,0.24)' : 'rgba(220,38,38,0.18)',
        lineWidth: 2,
        priceFormat,
      });
    }

    let volSeries: ISeriesApi<SeriesType> | null = null;
    if (showVolumeOverlay) {
      volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
        priceLineVisible: false,
        lastValueVisible: false,
      });
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    }

    mainSeriesRef.current = mainSeries;
    volSeriesRef.current = volSeries;
    cmpSeriesRef.current = null;
    cmpScaleIdRef.current = null;
    overlaySeriesRef.current = new Map();
    overlayPriceLinesRef.current = new Map();
    plottedLinesRef.current = [];
    markersApiRef.current = null;
    hasFittedRef.current = false;
    lastFirstTimeRef.current = null;

    let disposed = false;
    chart.subscribeCrosshairMove((param) => {
      if (disposed || aliveChartRef.current !== chart) return;
      if (!param.time) {
        setHoveredBar(null);
        onHoverTimeRef.current('main', null);
        return;
      }
      onHoverTimeRef.current('main', param.time);
      setHoveredBar(barMapRef.current.get(Number(param.time)) || null);
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!disposed && aliveChartRef.current === chart && !suppressRangeSyncRef.current) {
        onLogicalRangeChangeRef.current('main', range, currentDatasetKeyRef.current);
      }
    });

    aliveChartRef.current = chart;
    registerChart('main', chart, mainSeries, closeMapRef.current, currentDatasetKeyRef.current);
    setChartState({ chart, series: mainSeries });

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!disposed && aliveChartRef.current === chart && cr && cr.width > 0 && cr.height > 0) {
        try {
          chart.applyOptions({ width: cr.width, height: cr.height });
        } catch {
          // ignore
        }
      }
    });
    ro.observe(el);

    return () => {
      disposed = true;
      aliveChartRef.current = null;
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
      cmpSeriesRef.current = null;
      cmpScaleIdRef.current = null;
      overlaySeriesRef.current.clear();
      overlayPriceLinesRef.current.clear();
      plottedLinesRef.current = [];
      markersApiRef.current = null;
      ro.disconnect();
      registerChart('main', null, null);
      setChartState({ chart: null, series: null });
      try {
        chart.remove();
      } catch {
        // ignore double dispose
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartType, theme, intraday, showVolumeOverlay, priceHint]);

  // 2. Update series data IN PLACE (preserves scroll/zoom seamlessly on left-prepend / right-append)
  useEffect(() => {
    const chart = aliveChartRef.current;
    const mainSeries = mainSeriesRef.current;
    if (!chart || !mainSeries || displayBars.length === 0) return;

    const isSameDataset = lastDatasetKeyRef.current === datasetKey;
    const prevFirstTime = lastFirstTimeRef.current;
    const prevRange = isSameDataset && hasFittedRef.current ? chart.timeScale().getVisibleLogicalRange() : null;

    let prependedCount = 0;
    if (isSameDataset && prevFirstTime != null) {
      for (let i = 0; i < displayBars.length; i++) {
        if (displayBars[i].time < prevFirstTime) prependedCount++;
        else break;
      }
    }

    // Update hover maps in place (same Map object so registerChart stays current)
    barMapRef.current.clear();
    closeMapRef.current.clear();
    for (const b of displayBars) {
      barMapRef.current.set(b.time, b);
      closeMapRef.current.set(b.time, b.close);
    }

    suppressRangeSyncRef.current = true;
    try {
      if (chartType === 'line' || chartType === 'area' || chartType === 'baseline') {
        if (chartType === 'baseline') {
          mainSeries.applyOptions({ baseValue: { type: 'price', price: displayBars[0].close } });
        }
        mainSeries.setData(displayBars.map((b) => ({ time: b.time as Time, value: b.close })));
      } else {
        mainSeries.setData(
          displayBars.map((b) => ({ time: b.time as Time, open: b.open, high: b.high, low: b.low, close: b.close })),
        );
      }

      if (volSeriesRef.current) {
        volSeriesRef.current.setData(
          bars.map((b) => ({
            time: b.time as Time,
            value: b.volume,
            color: b.close >= b.open ? 'rgba(34,197,94,0.26)' : 'rgba(239,68,68,0.26)',
          })),
        );
      }

      // Sync overlay line series in place
      const activePlotKeys = new Set<string>();
      const activeLevelUids = new Set<string>();
      for (const ov of overlays) {
        for (const plot of ov.plots) {
          const fullKey = `${ov.uid}:${plot.key}`;
          activePlotKeys.add(fullKey);
          let s = overlaySeriesRef.current.get(fullKey);
          if (!s) {
            s = chart.addSeries(LineSeries, {
              color: plot.color,
              lineWidth: plot.lineWidth || 2,
              lineStyle: mapLineStyle(plot.lineStyle),
              priceLineVisible: false,
              lastValueVisible: false,
              crosshairMarkerVisible: false,
            });
            overlaySeriesRef.current.set(fullKey, s);
          } else {
            s.applyOptions({
              color: plot.color,
              lineWidth: plot.lineWidth || 2,
              lineStyle: mapLineStyle(plot.lineStyle),
            });
          }
          const baseData = bars.map((b, i) => {
            const v = plot.values[i];
            if (v == null || !Number.isFinite(v)) return { time: b.time as Time };
            return {
              time: b.time as Time,
              value: v,
              ...(plot.colors?.[i] ? { color: plot.colors[i] } : {}),
            };
          });
          if (plot.futurePoints && plot.futurePoints.length > 0) {
            const lastBarT = bars[bars.length - 1].time;
            for (const fp of plot.futurePoints) {
              if (fp.time > lastBarT && Number.isFinite(fp.value)) {
                baseData.push({ time: fp.time as Time, value: fp.value });
              }
            }
          }
          s.setData(baseData);
        }

        if (ov.levels) {
          activeLevelUids.add(ov.uid);
          const oldLines = overlayPriceLinesRef.current.get(ov.uid) || [];
          for (const pl of oldLines) {
            try { mainSeries.removePriceLine(pl); } catch { /* ignore */ }
          }
          const created = ov.levels.map((lvl) =>
            mainSeries.createPriceLine({
              price: lvl.value,
              color: lvl.color || 'rgba(148,163,184,0.4)',
              lineWidth: 1,
              lineStyle: mapLineStyle(lvl.style),
              axisLabelVisible: true,
              title: lvl.label || '',
            }),
          );
          overlayPriceLinesRef.current.set(ov.uid, created);
        }
      }

      // Remove deleted overlay series / price lines
      for (const [k, s] of overlaySeriesRef.current.entries()) {
        if (!activePlotKeys.has(k)) {
          try { chart.removeSeries(s); } catch { /* ignore */ }
          overlaySeriesRef.current.delete(k);
        }
      }
      for (const [uid, lines] of overlayPriceLinesRef.current.entries()) {
        if (!activeLevelUids.has(uid)) {
          for (const pl of lines) {
            try { mainSeries.removePriceLine(pl); } catch { /* ignore */ }
          }
          overlayPriceLinesRef.current.delete(uid);
        }
      }

      // Compare line series (% normalized shared right scale OR dual left-% / right-$)
      if (compare && compare.bars.length > 0 && bars.length > 0) {
        const targetScaleId = compare.normalized ? 'right' : 'left';
        const startTime = bars[0].time;
        const cmpFiltered = compare.bars.filter((b) => b.time >= startTime);
        if (cmpSeriesRef.current && cmpScaleIdRef.current !== targetScaleId) {
          try { chart.removeSeries(cmpSeriesRef.current); } catch { /* ignore */ }
          cmpSeriesRef.current = null;
          cmpScaleIdRef.current = null;
        }
        if (cmpFiltered.length > 0) {
          if (!cmpSeriesRef.current) {
            cmpSeriesRef.current = chart.addSeries(LineSeries, {
              color: compare.color,
              lineWidth: 2,
              priceScaleId: targetScaleId,
              priceLineVisible: false,
              lastValueVisible: true,
              priceFormat: compare.normalized
                ? { type: 'price', precision: 2, minMove: 0.01 }
                : { type: 'percent', precision: 2 },
            });
            cmpScaleIdRef.current = targetScaleId;
          } else {
            cmpSeriesRef.current.applyOptions({
              color: compare.color,
              priceFormat: compare.normalized
                ? { type: 'price', precision: 2, minMove: 0.01 }
                : { type: 'percent', precision: 2 },
            });
          }
          if (compare.normalized) {
            cmpSeriesRef.current.setData(
              cmpFiltered.map((b) => ({ time: b.time as Time, value: b.close })),
            );
          } else {
            const baseStartTime = initialStartTime ?? bars[0].time;
            const baseBar = cmpFiltered.find((b) => b.time >= baseStartTime) ?? cmpFiltered[0];
            const base = baseBar?.close;
            if (base && base > 0) {
              cmpSeriesRef.current.setData(
                cmpFiltered.map((b) => ({ time: b.time as Time, value: ((b.close - base) / base) * 100 })),
              );
            }
          }
        }
      } else if (cmpSeriesRef.current) {
        try { chart.removeSeries(cmpSeriesRef.current); } catch { /* ignore */ }
        cmpSeriesRef.current = null;
        cmpScaleIdRef.current = null;
      }

      // Candlestick pattern markers (supports pinned + single-signal temporary inspection preview)
      const upColor = theme === 'dark' ? '#22c55e' : '#16a34a';
      const downColor = theme === 'dark' ? '#ef4444' : '#dc2626';
      const visiblePatterns = resolveVisiblePatterns(
        patterns,
        showPatterns,
        pinnedPatterns,
        inspectedPattern ?? null,
      );
      const markers: SeriesMarker<Time>[] =
        visiblePatterns.length > 0
          ? (visiblePatterns
              .map((pm) => ({
                time: pm.time as Time,
                position: pm.direction === 'bullish' ? 'belowBar' : 'aboveBar',
                color: pm.direction === 'bullish' ? upColor : pm.direction === 'bearish' ? downColor : '#f59e0b',
                shape: pm.direction === 'bullish' ? 'arrowUp' : pm.direction === 'bearish' ? 'arrowDown' : 'circle',
                text: pm.shortName,
              }))
              .sort((a, b) => Number(a.time) - Number(b.time)) as SeriesMarker<Time>[])
          : [];
      if (!markersApiRef.current) {
        markersApiRef.current = createSeriesMarkers(mainSeries, markers);
      } else {
        markersApiRef.current.setMarkers(markers);
      }

      // Preserve exact viewport on prepend; fit cleanly to full new dataset (from initialStartTime) on switch
      const didFitFull = !isSameDataset || !hasFittedRef.current;
      const startIdx =
        initialStartTime != null
          ? Math.max(0, displayBars.findIndex((b) => b.time >= initialStartTime))
          : 0;
      const rightPad = hasIchimoku ? 28 : 5;
      if (didFitFull) {
        const fullRange = { from: startIdx - 0.5, to: displayBars.length - 0.5 + rightPad } as LogicalRange;
        chart.timeScale().setVisibleLogicalRange(fullRange);
        hasFittedRef.current = true;
      } else if (prependedCount > 0 && prevRange) {
        chart.timeScale().setVisibleLogicalRange({
          from: prevRange.from + prependedCount,
          to: prevRange.to + prependedCount,
        });
      }

      lastDatasetKeyRef.current = datasetKey;
      lastFirstTimeRef.current = displayBars[0].time;
      registerChart('main', chart, mainSeries, closeMapRef.current, datasetKey);

      const finalRange = didFitFull
        ? ({ from: startIdx, to: displayBars.length - 1 } as LogicalRange)
        : chart.timeScale().getVisibleLogicalRange();
      if (finalRange) onLogicalRangeChangeRef.current('main', finalRange, datasetKey);
    } finally {
      suppressRangeSyncRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetKey, displayBars, bars, overlays, showPatterns, patterns, pinnedPatterns, inspectedPattern, compare, chartType, theme, showVolumeOverlay, priceHint]);

  // Apply one-click plotted price lines (S/R, Pivots, Analyst PT bands) without touching overlays
  useEffect(() => {
    const mainSeries = mainSeriesRef.current;
    if (!mainSeries || !aliveChartRef.current) return;
    for (const pl of plottedLinesRef.current) {
      try { mainSeries.removePriceLine(pl); } catch { /* ignore */ }
    }
    plottedLinesRef.current = plottedPriceLines
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .map((l) =>
        mainSeries.createPriceLine({
          price: l.price,
          color: l.color,
          lineWidth: 1,
          lineStyle: mapLineStyle(l.style ?? 'dashed'),
          axisLabelVisible: true,
          title: l.title,
        }),
      );
    return () => {
      const s = mainSeriesRef.current;
      if (!s) return;
      for (const pl of plottedLinesRef.current) {
        try { s.removePriceLine(pl); } catch { /* ignore */ }
      }
      plottedLinesRef.current = [];
    };
  }, [plottedPriceLines, chartState.series]);

  // Apply dynamic right/left price scale modes (Normal / Logarithmic / Percentage) without recreating chart
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    const isNormalizedCompare = Boolean(compare && compare.normalized);
    const mode = isNormalizedCompare
      ? PriceScaleMode.Percentage
      : priceScaleMode === 'log' && !hasNegativePrices
        ? PriceScaleMode.Logarithmic
        : PriceScaleMode.Normal;
    try {
      const prevLogical = chart.timeScale().getVisibleLogicalRange();
      suppressRangeSyncRef.current = true;
      chart.priceScale('right').applyOptions({ mode });
      chart.priceScale('left').applyOptions({ visible: Boolean(compareSymbol) && !isNormalizedCompare });
      if (prevLogical && hasFittedRef.current && Number.isFinite(prevLogical.from) && Number.isFinite(prevLogical.to) && prevLogical.to > prevLogical.from) {
        chart.timeScale().setVisibleLogicalRange(prevLogical);
      }
    } catch {
      // ignore if chart already disposed
    } finally {
      suppressRangeSyncRef.current = false;
    }
  }, [priceScaleMode, hasNegativePrices, compare, compareSymbol, chartState.chart]);

  // Dynamically expand rightOffset when Ichimoku Kumo projection is active
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    try {
      chart.timeScale().applyOptions({ rightOffset: hasIchimoku ? 28 : 6 });
    } catch {
      // ignore
    }
  }, [hasIchimoku, chartState.chart]);

  // Suppress negative Y-axis tick labels on non-negative instruments (e.g. 5Y/MAX linear volume margin)
  // Skip dollar formatting when normalized % Compare mode is active so native % labels render accurately.
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    const isNormalizedCompare = Boolean(compare && compare.normalized);
    const prec = Math.max(2, priceHint);
    try {
      chart.applyOptions({
        localization: {
          tickmarksPriceFormatter: isNormalizedCompare
            ? undefined
            : (prices: number[]) =>
                prices.map((p) => (!hasNegativePrices && p < 0 ? '' : formatPrice(p, prec))),
        },
      });
    } catch {
      // ignore if chart already disposed
    }
  }, [hasNegativePrices, priceHint, compare, chartState.chart]);

  // Dynamically toggle bottom time axis visibility without recreating the chart
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    try {
      chart.applyOptions({
        timeScale: { visible: showTimeAxis },
        crosshair: { vertLine: { labelVisible: showTimeAxis } },
      });
    } catch {
      // ignore if chart already disposed
    }
  }, [showTimeAxis, chartState.chart]);

  // Dynamically update right price-scale width on compact screens without recreating chart
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    try {
      chart.applyOptions({
        rightPriceScale: { minimumWidth: isCompact ? 54 : 68 },
      });
    } catch {
      // ignore
    }
  }, [isCompact, chartState.chart]);

  // Disable chart drag-panning & touch drag temporarily while in Range Select or Drawing mode
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    const lockPan = rangeSelectMode || activeTool !== 'cursor';
    try {
      chart.applyOptions({ handleScroll: { pressedMouseMove: !lockPan, horzTouchDrag: !lockPan } });
    } catch {
      // ignore
    }
  }, [rangeSelectMode, activeTool, chartState.chart]);

  // Reset / Fit view trigger (restores selected timeframe range, not prepended warmup bars)
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (resetSignal > 0 && chart && displayBars.length > 0) {
      const startIdx =
        initialStartTime != null
          ? Math.max(0, displayBars.findIndex((b) => b.time >= initialStartTime))
          : 0;
      const rightPad = hasIchimoku ? 28 : 5;
      chart.timeScale().setVisibleLogicalRange({
        from: startIdx - 0.5,
        to: displayBars.length - 0.5 + rightPad,
      });
    }
  }, [resetSignal, initialStartTime, displayBars, hasIchimoku]);

  // Build snapped on-chart event pins (Earnings, Dividends, Splits)
  const { pinnedEvents, upcomingEarning } = useMemo<{
    pinnedEvents: ChartPinItem[];
    upcomingEarning: EarningsEvent | null;
  }>(() => {
    if (!showEvents || bars.length === 0) return { pinnedEvents: [], upcomingEarning: null };
    const firstT = bars[0].time;
    const lastT = bars[bars.length - 1].time;
    const snapBarTime = (eventSec: number): number | null => {
      if (eventSec < firstT - 86400 * 3 || eventSec > lastT + 86400 * 2) return null;
      const idx = bars.findIndex((b) => b.time >= eventSec);
      return idx >= 0 ? bars[idx].time : bars[bars.length - 1].time;
    };

    const items: ChartPinItem[] = [];
    let nextUp: EarningsEvent | null = null;
    for (const ev of earningsEvents) {
      if (ev.isUpcoming && ev.date > lastT) {
        if (!nextUp || ev.date < nextUp.date) nextUp = ev;
        continue;
      }
      const bt = snapBarTime(ev.date);
      if (bt == null) continue;
      const beat =
        ev.surprisePct != null
          ? ev.surprisePct >= 0
          : ev.epsActual != null && ev.epsEstimate != null
            ? ev.epsActual >= ev.epsEstimate
            : null;
      const tone: ChartPinItem['tone'] =
        ev.isUpcoming || beat == null ? 'accent' : beat ? 'bull' : 'bear';
      const dateStr = new Date(ev.date * 1000).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: '2-digit',
      });
      const detail =
        ev.epsActual != null || ev.epsEstimate != null
          ? `EPS ${ev.epsActual != null ? ev.epsActual.toFixed(2) : '—'} vs ${ev.epsEstimate != null ? ev.epsEstimate.toFixed(2) : '—'} est`
          : ev.isUpcoming
            ? 'Upcoming earnings report'
            : 'Earnings report';
      const subDetail =
        ev.surprisePct != null
          ? `Surprise: ${ev.surprisePct >= 0 ? '+' : ''}${ev.surprisePct.toFixed(2)}%`
          : ev.revenueEstimate != null
            ? `Rev Est: ${(ev.revenueEstimate / 1e9).toFixed(2)}B`
            : undefined;
      items.push({
        id: `earn_${ev.date}`,
        kind: 'earnings',
        barTime: bt,
        eventTime: ev.date,
        label: 'E',
        tone,
        title: `${ev.quarter ? `${ev.quarter} ` : ''}Earnings · ${dateStr}`,
        detail,
        subDetail,
      });
    }

    for (const ev of events) {
      const bt = snapBarTime(ev.time);
      if (bt == null) continue;
      const dateStr = new Date(ev.time * 1000).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: '2-digit',
      });
      if (ev.type === 'dividend') {
        const amt = Number(ev.value);
        items.push({
          id: `div_${ev.time}`,
          kind: 'dividend',
          barTime: bt,
          eventTime: ev.time,
          label: 'D',
          tone: 'cyan',
          title: `Dividend · ${dateStr}`,
          detail: Number.isFinite(amt) ? `$${amt.toFixed(4)} / share` : String(ev.value),
        });
      } else {
        items.push({
          id: `spl_${ev.time}`,
          kind: 'split',
          barTime: bt,
          eventTime: ev.time,
          label: 'S',
          tone: 'warn',
          title: `Stock Split · ${dateStr}`,
          detail: `Ratio: ${ev.value}`,
        });
      }
    }

    // Deduplicate identical barTime+kind pins
    const seen = new Set<string>();
    const deduped = items.filter((it) => {
      const k = `${it.barTime}:${it.kind}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { pinnedEvents: deduped, upcomingEarning: nextUp };
  }, [showEvents, bars, events, earningsEvents]);

  // Keep event-pin pixel X positions synchronized with pan/zoom/resize
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart || pinnedEvents.length === 0) {
      setPinCoords([]);
      return;
    }
    let disposed = false;
    const update = () => {
      if (disposed || !aliveChartRef.current) return;
      const el = containerRef.current;
      if (!el) return;
      let rightW = 68;
      try { rightW = chart.priceScale('right').width(); } catch { return; }
      const plotW = Math.max(0, el.clientWidth - rightW);
      const next: { pin: ChartPinItem; x: number }[] = [];
      for (const pin of pinnedEvents) {
        const x = chart.timeScale().timeToCoordinate(pin.barTime as Time);
        if (x != null && x >= 8 && x <= plotW - 8) {
          next.push({ pin, x });
        }
      }
      setPinCoords(next);
    };
    update();
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(update);
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => {
      disposed = true;
      try { ts.unsubscribeVisibleLogicalRangeChange(update); } catch { /* ignore */ }
      ro.disconnect();
    };
  }, [pinnedEvents, chartState.chart]);

  // One-shot viewport command (focus signal or restore range); guarded by seq so background
  // bars updates (warmup prefetch / backfill / live refresh) never re-snap the chart.
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!viewportCommand || !chart || bars.length === 0) return;
    if (viewportCommand.seq === lastHandledCmdSeqRef.current) return;
    lastHandledCmdSeqRef.current = viewportCommand.seq;
    const raf = requestAnimationFrame(() => {
      if (!aliveChartRef.current) return;
      if (viewportCommand.kind === 'restore') {
        const { from, to } = viewportCommand.range;
        if (Number.isFinite(from) && Number.isFinite(to) && to > from) {
          aliveChartRef.current.timeScale().setVisibleLogicalRange({ from, to } as LogicalRange);
        }
        return;
      }
      const nextRange = computeFocusLogicalRange(bars, viewportCommand, isMobile);
      if (nextRange) {
        aliveChartRef.current.timeScale().setVisibleLogicalRange(nextRange as LogicalRange);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [viewportCommand, bars, isMobile]);

  const showModeHud = !isDesktop && (activeTool !== 'cursor' || rangeSelectMode);
  const modeHint = rangeSelectMode
    ? 'Drag across chart to measure range'
    : activeTool === 'horizontal' || activeTool === 'vertical'
      ? `Tap chart to place ${activeTool}`
      : activeTool === 'channel'
        ? 'Tap 3 points (or drag + tap) for channel'
        : `Drag or tap 2 points for ${activeTool}`;

  return (
    <div
      className={`relative w-full overflow-hidden bg-bg ${
        isMobile && hasMultiplePanes ? 'h-[52dvh] min-h-[280px] shrink-0' : 'flex-1 min-h-[300px] md:min-h-[260px]'
      }`}
    >
      {/* Uncluttered Floating OHLCV + Overlay Legend */}
      <div
        className={`pointer-events-none absolute left-2.5 md:left-3 top-2 md:top-2.5 z-20 flex flex-col gap-1 ${
          isMobile ? 'max-w-[calc(100%-64px)]' : 'max-w-[calc(100%-90px)]'
        }`}
      >
        {activeBar && (
          isMobile ? (
            <div className="flex items-center gap-x-1.5 text-[9.5px] font-mono tabular-nums bg-bg/75 backdrop-blur-[2px] rounded px-1.5 py-0.5 overflow-x-auto no-scrollbar whitespace-nowrap">
              {hoveredBar && (
                <span className="text-fg-subtle">{formatShortTime(activeBar.time, intraday, timezone)}</span>
              )}
              <span>
                <span className="text-fg-subtle">O</span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.open, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">H</span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.high, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">L</span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.low, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">C</span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.close, priceHint)}
                </span>
              </span>
              <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                {barChangePct >= 0 ? '+' : ''}
                {barChangePct.toFixed(2)}%
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums bg-bg/70 backdrop-blur-[2px] rounded px-1.5 py-0.5">
              <span className="font-sans font-semibold text-fg text-xs inline-flex items-center gap-1">
                <span>{symbol}</span>
                {chartType === 'heikin-ashi' && (
                  <span
                    className="text-[9px] font-bold uppercase px-1 py-0 rounded bg-accent-soft text-accent border border-accent/30"
                    title="Heikin-Ashi displays averaged candles — prices may differ from spot quote"
                  >
                    HA
                  </span>
                )}
              </span>
              <span className="text-fg-subtle">
                {formatDateTime(activeBar.time, intraday, timezone)}
                {intraday && timezone ? ` ${formatTimezoneAbbr(timezone)}` : ''}
              </span>
              <span>
                <span className="text-fg-subtle">O </span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.open, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">H </span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.high, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">L </span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.low, priceHint)}
                </span>
              </span>
              <span>
                <span className="text-fg-subtle">C </span>
                <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
                  {formatPrice(activeBar.close, priceHint)}
                </span>
              </span>
              <span className={barChange >= 0 ? 'text-bull' : 'text-bear'} title={barChangeTitle}>
                {formatSignedPrice(barChange, Math.max(2, priceHint))} ({barChangePct >= 0 ? '+' : ''}
                {barChangePct.toFixed(2)}%)
              </span>
              <span>
                <span className="text-fg-subtle">V </span>
                <span className="text-fg-muted">{formatVolume(activeBar.volume)}</span>
              </span>
            </div>
          )
        )}

        {/* Active Overlays Legend Chips */}
        {(overlays.length > 0 || (vpIndicator && vpSummary) || activePlotBadges.length > 0 || hiddenIndicatorCount > 0 || compare) && (
          <div
            className={`flex items-center gap-1.5 pointer-events-auto ${
              isMobile ? 'flex-nowrap overflow-x-auto no-scrollbar max-w-full' : 'flex-wrap'
            }`}
          >
            {hiddenIndicatorCount > 0 && onShowIndicators && (
              <button
                type="button"
                onClick={onShowIndicators}
                title="Restore hidden indicators"
                className="shrink-0 flex items-center gap-1.5 rounded bg-surface/85 hover:bg-surface-hover backdrop-blur-sm border border-warn/35 px-2 py-0.5 text-[10px] text-fg-muted hover:text-fg transition-colors"
              >
                <EyeOff className="w-3 h-3 text-warn shrink-0" />
                <span>{hiddenIndicatorCount} {hiddenIndicatorCount === 1 ? 'indicator' : 'indicators'} hidden</span>
                <span className="text-accent font-semibold">Show</span>
              </button>
            )}
            {overlays.map((ov) => {
              const barIdx = activeIdx >= 0 ? activeIdx : Math.max(0, bars.length - 1);
              const isMulti = ov.plots.length > 1;
              const p0 = ov.plots[0];
              const singleColor = p0?.colors?.[barIdx] || p0?.color || ov.def.defaultColor;
              const singleVal = p0?.values[barIdx] ?? null;
              return (
                <div
                  key={ov.uid}
                  className="group shrink-0 flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px] font-mono tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: singleColor }} />
                  <InfoTooltip
                    entry={getIndicatorEducation(ov.def)}
                    trigger="label"
                    placement="bottom"
                    className="font-sans font-medium text-fg-muted"
                  >
                    {ov.label}
                  </InfoTooltip>
                  {isMulti ? (
                    <span className="inline-flex items-center gap-1">
                      {ov.plots.map((pl) => {
                        const v = pl.values[barIdx];
                        if (v == null || !Number.isFinite(v)) return null;
                        const shortLbl =
                          pl.label.length <= 2 ? pl.label : pl.label.startsWith('+') || pl.label.startsWith('-') ? pl.label : pl.label[0];
                        return (
                          <span key={pl.key} style={{ color: readableTextColor(pl.color, theme) }}>
                            {shortLbl}:{formatPrice(v, priceHint)}
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    singleVal != null && (
                      <span style={{ color: readableTextColor(singleColor, theme) }}>
                        {formatPrice(singleVal, priceHint)}
                      </span>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => onConfigureIndicator(ov.uid)}
                    className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-fg-subtle hover:text-fg`}
                    title="Settings"
                  >
                    <Settings2 className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveIndicator(ov.uid)}
                    className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-fg-subtle hover:text-bear`}
                    title="Remove"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            {vpIndicator && vpSummary && (
              <div className="group shrink-0 flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-amber-500" />
                <span className="font-sans font-medium text-fg-muted">VP</span>
                <span className="text-amber-500">POC {formatPrice(vpSummary.poc, priceHint)}</span>
                {vpSummary.val != null && vpSummary.vah != null && (
                  <span className="text-indigo-400">
                    VA {formatPrice(vpSummary.val, priceHint)}–{formatPrice(vpSummary.vah, priceHint)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onConfigureIndicator(vpIndicator.uid)}
                  className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-fg-subtle hover:text-fg`}
                  title="Volume Profile settings"
                >
                  <Settings2 className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveIndicator(vpIndicator.uid)}
                  className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-fg-subtle hover:text-bear`}
                  title="Remove Volume Profile"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
            {activePlotBadges.map((b) => (
              <div
                key={b.key}
                className="shrink-0 flex items-center gap-1 rounded bg-accent-soft/85 backdrop-blur-sm border border-accent/35 px-1.5 py-0.5 text-[10px] text-accent font-medium"
              >
                <span>{b.label}</span>
                <button
                  type="button"
                  onClick={b.onClear}
                  className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-accent hover:text-bear`}
                  title={`Hide ${b.label}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
            {compare && (
              <div className="shrink-0 flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: compare.color }} />
                <span className="font-semibold text-fg-muted">vs {compare.symbol}</span>
                {onToggleCompareNormalized && (
                  <button
                    type="button"
                    onClick={onToggleCompareNormalized}
                    className="px-1 py-0 rounded bg-surface-2 hover:bg-surface-hover border border-border text-[9px] font-mono text-accent font-semibold"
                    title="Switch between shared % normalized scale and dual $ / % scales"
                  >
                    {compare.normalized ? '% Norm' : 'Dual $'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearCompare}
                  className={`${isMobile ? 'p-1' : 'p-0.5'} rounded hover:bg-surface-hover text-fg-subtle hover:text-bear`}
                  title="Remove comparison"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Signal Inspection Return Bar */}
      {inspectionTarget && !showModeHud && (
        <div
          style={{ bottom: showTimeAxis ? 54 : 14 }}
          className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-accent/45 shadow-xl text-[11px] max-w-[calc(100%-24px)]"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              inspectionTarget.direction === 'bullish'
                ? 'bg-bull'
                : inspectionTarget.direction === 'bearish'
                  ? 'bg-bear'
                  : 'bg-warn'
            }`}
          />
          <span className="text-fg font-semibold truncate">{inspectionTarget.label}</span>
          {inspectionTarget.subLabel && (
            <span className="hidden sm:inline text-fg-subtle font-mono text-[10px] shrink-0">
              {inspectionTarget.subLabel}
            </span>
          )}
          {onReturnFromInspection && (
            <button
              type="button"
              data-testid="inspection-back-btn"
              onClick={onReturnFromInspection}
              aria-label="Back to previous view"
              title="Restore previous chart view and signal preview (Esc)"
              className="h-7 px-2.5 rounded-full bg-accent hover:bg-accent/90 text-white font-semibold flex items-center gap-1 shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
          )}
          {onKeepInspectionView && (
            <button
              type="button"
              data-testid="inspection-keep-btn"
              onClick={onKeepInspectionView}
              aria-label="Keep current view"
              title="Keep this signal pinned on the chart"
              className="h-7 px-2 rounded-full bg-surface-2 hover:bg-surface-hover text-fg-muted hover:text-fg font-medium shrink-0 transition-colors"
            >
              Keep
            </button>
          )}
        </div>
      )}

      {/* Floating Active Tool / Range HUD (mobile & tablet) */}
      {showModeHud && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-accent/40 shadow-xl text-[11px] max-w-[calc(100%-24px)]">
          <span className="text-fg truncate">{modeHint}</span>
          {activeTool !== 'cursor' && drawingCount > 0 && onUndoDrawing && (
            <button
              type="button"
              onClick={onUndoDrawing}
              className="h-7 px-2 rounded-full bg-surface-2 hover:bg-surface-hover text-fg-muted hover:text-fg flex items-center gap-1 shrink-0"
              aria-label="Undo last drawing"
            >
              <Undo2 className="w-3 h-3" />
              <span>Undo</span>
            </button>
          )}
          {onCancelMode && (
            <button
              type="button"
              onClick={onCancelMode}
              className="h-7 px-2.5 rounded-full bg-accent text-white font-medium shrink-0"
            >
              Done
            </button>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className="w-full h-full"
        onPointerDown={() => {
          if (activeTool === 'cursor' && !rangeSelectMode) onUserInteract();
        }}
        onWheel={() => onUserInteract()}
      />

      {/* Interactive Earnings / Dividend / Split Event Pins */}
      {showEvents && (pinCoords.length > 0 || upcomingEarning) && (
        <div
          className="pointer-events-none absolute inset-x-0 z-20"
          style={{ bottom: showTimeAxis ? 30 : 6, height: 20 }}
        >
          {pinCoords.map(({ pin, x }) => {
            const colorCls =
              pin.tone === 'bull'
                ? 'bg-bull/20 border-bull/60 text-bull'
                : pin.tone === 'bear'
                  ? 'bg-bear/20 border-bear/60 text-bear'
                  : pin.tone === 'cyan'
                    ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-400'
                    : pin.tone === 'warn'
                      ? 'bg-warn/20 border-warn/60 text-warn'
                      : 'bg-accent/20 border-accent/60 text-accent';
            return (
              <button
                key={pin.id}
                type="button"
                onMouseEnter={() => setActivePin(pin)}
                onMouseLeave={() => setActivePin((cur) => (cur?.id === pin.id ? null : cur))}
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePin((cur) => (cur?.id === pin.id ? null : pin));
                }}
                style={{ left: x }}
                aria-label={pin.title}
                className={`pointer-events-auto absolute -translate-x-1/2 bottom-0 w-[18px] h-[18px] rounded-full border text-[9px] font-bold flex items-center justify-center shadow-sm backdrop-blur-sm transition-transform hover:scale-110 ${colorCls}`}
              >
                {pin.label}
              </button>
            );
          })}
          {upcomingEarning && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const dateStr = new Date(upcomingEarning.date * 1000).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: '2-digit',
                });
                const upPin: ChartPinItem = {
                  id: `next_e_${upcomingEarning.date}`,
                  kind: 'earnings',
                  barTime: bars[bars.length - 1]?.time ?? upcomingEarning.date,
                  eventTime: upcomingEarning.date,
                  label: 'E',
                  tone: 'accent',
                  title: `Next Earnings · ${dateStr}`,
                  detail:
                    upcomingEarning.epsEstimate != null
                      ? `EPS Est: $${upcomingEarning.epsEstimate.toFixed(2)}`
                      : 'Scheduled earnings report',
                  subDetail:
                    upcomingEarning.revenueEstimate != null
                      ? `Rev Est: $${(upcomingEarning.revenueEstimate / 1e9).toFixed(2)}B`
                      : undefined,
                };
                setActivePin((cur) => (cur?.id === upPin.id ? null : upPin));
              }}
              className="pointer-events-auto absolute right-[74px] bottom-0 h-[18px] px-1.5 rounded-full bg-accent-soft border border-accent/40 text-accent text-[9px] font-mono font-semibold backdrop-blur-sm hover:bg-accent/25 transition-colors"
            >
              Next E · {new Date(upcomingEarning.date * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </button>
          )}
        </div>
      )}

      {/* Event Pin Details Popover */}
      {activePin && (
        <div
          className="absolute z-30 right-[76px] rounded-xl bg-surface/95 backdrop-blur-md border border-border-strong shadow-2xl px-3 py-2 text-[11px] max-w-[230px]"
          style={{ bottom: showTimeAxis ? 54 : 30 }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold text-fg leading-snug">{activePin.title}</span>
            <button
              type="button"
              onClick={() => setActivePin(null)}
              className="text-fg-subtle hover:text-fg shrink-0"
              aria-label="Close event details"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="font-mono text-[10px] text-fg-muted mt-1">{activePin.detail}</div>
          {activePin.subDetail && (
            <div
              className={`font-mono text-[10px] font-semibold mt-0.5 ${
                activePin.tone === 'bull' ? 'text-bull' : activePin.tone === 'bear' ? 'text-bear' : 'text-accent'
              }`}
            >
              {activePin.subDetail}
            </div>
          )}
        </div>
      )}

      <DrawingOverlay
        chart={chartState.chart}
        series={chartState.series}
        isAlive={isAlive}
        bars={bars}
        activeTool={activeTool}
        rangeSelectMode={rangeSelectMode}
        timeSelection={timeSelection}
        magnet={magnet}
        drawings={drawings}
        selectedDrawingId={selectedDrawingId}
        onSelectDrawing={onSelectDrawing}
        plottedDivergences={plottedDivergences}
        volumeProfile={volumeProfile}
        clouds={clouds}
        priceScaleMode={priceScaleMode}
        interval={interval}
        theme={theme}
        priceHint={priceHint}
        intraday={intraday}
        onAddDrawing={onAddDrawing}
        onToolComplete={onToolComplete}
        onTimeSelectionChange={onTimeSelectionChange}
        onRangeSelectComplete={onRangeSelectComplete}
      />
    </div>
  );
}
