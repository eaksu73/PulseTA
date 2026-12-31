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
import { EyeOff, Settings2, Undo2, X } from 'lucide-react';
import type {
  Bar,
  ChartType,
  ComputedIndicator,
  DrawingObject,
  DrawingTool,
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
import { DrawingOverlay } from './DrawingOverlay';
import { InfoTooltip } from './InfoTooltip';

interface CompareSeriesData {
  symbol: string;
  color: string;
  bars: Bar[];
}

interface MainChartProps {
  datasetKey: string;
  symbol: string;
  bars: Bar[];
  chartType: ChartType;
  theme: 'dark' | 'light';
  intraday: boolean;
  timezone?: string;
  priceHint: number;
  showTimeAxis: boolean;
  showVolumeOverlay: boolean;
  overlays: ComputedIndicator[];
  patterns: PatternMatch[];
  showPatterns: boolean;
  focusTime: number | null;
  focusSeq?: number;
  volumeProfile: VolumeProfileBucket[] | null;
  compare: CompareSeriesData | null;
  activeTool: DrawingTool;
  rangeSelectMode: boolean;
  timeSelection: TimeRangeSelection | null;
  magnet: boolean;
  drawings: DrawingObject[];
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
  chartType,
  theme,
  intraday,
  timezone,
  priceHint,
  showTimeAxis,
  showVolumeOverlay,
  overlays,
  patterns,
  showPatterns,
  focusTime,
  focusSeq = 0,
  volumeProfile,
  compare,
  activeTool,
  rangeSelectMode,
  timeSelection,
  magnet,
  drawings,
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
  const overlaySeriesRef = useRef<Map<string, ISeriesApi<SeriesType>>>(new Map());
  const overlayPriceLinesRef = useRef<Map<string, IPriceLine[]>>(new Map());
  const markersApiRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const barMapRef = useRef<Map<number, Bar>>(new Map());
  const closeMapRef = useRef<Map<number, number>>(new Map());
  const lastDatasetKeyRef = useRef<string>('');
  const currentDatasetKeyRef = useRef<string>(datasetKey);
  currentDatasetKeyRef.current = datasetKey;
  const lastFirstTimeRef = useRef<number | null>(null);
  const hasFittedRef = useRef<boolean>(false);
  const suppressRangeSyncRef = useRef<boolean>(false);
  const compareSymbol = compare?.symbol || '';

  const [chartState, setChartState] = useState<{ chart: IChartApi | null; series: ISeriesApi<SeriesType> | null }>({
    chart: null,
    series: null,
  });
  const [hoveredBar, setHoveredBar] = useState<Bar | null>(null);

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
        visible: Boolean(compareSymbol),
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
    overlaySeriesRef.current = new Map();
    overlayPriceLinesRef.current = new Map();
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
      overlaySeriesRef.current.clear();
      overlayPriceLinesRef.current.clear();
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
  }, [chartType, theme, intraday, showVolumeOverlay, priceHint, compareSymbol]);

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
          s.setData(
            bars.map((b, i) => {
              const v = plot.values[i];
              if (v == null || !Number.isFinite(v)) return { time: b.time as Time };
              return {
                time: b.time as Time,
                value: v,
                ...(plot.colors?.[i] ? { color: plot.colors[i] } : {}),
              };
            }),
          );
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

      // Compare line series
      if (compare && compare.bars.length > 0 && bars.length > 0) {
        const startTime = bars[0].time;
        const cmpFiltered = compare.bars.filter((b) => b.time >= startTime);
        const base = cmpFiltered[0]?.close;
        if (base && base > 0) {
          if (!cmpSeriesRef.current) {
            cmpSeriesRef.current = chart.addSeries(LineSeries, {
              color: compare.color,
              lineWidth: 2,
              priceScaleId: 'left',
              priceLineVisible: false,
              lastValueVisible: true,
              priceFormat: { type: 'percent', precision: 2 },
            });
          }
          cmpSeriesRef.current.setData(
            cmpFiltered.map((b) => ({ time: b.time as Time, value: ((b.close - base) / base) * 100 })),
          );
        }
      } else if (cmpSeriesRef.current) {
        try { chart.removeSeries(cmpSeriesRef.current); } catch { /* ignore */ }
        cmpSeriesRef.current = null;
      }

      // Candlestick pattern markers
      const upColor = theme === 'dark' ? '#22c55e' : '#16a34a';
      const downColor = theme === 'dark' ? '#ef4444' : '#dc2626';
      const markers: SeriesMarker<Time>[] =
        showPatterns && patterns.length > 0
          ? (patterns
              .slice(-40)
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

      // Preserve exact viewport on prepend; fit cleanly to full new dataset on switch
      const didFitFull = !isSameDataset || !hasFittedRef.current;
      if (didFitFull) {
        const fullRange = { from: -0.5, to: displayBars.length - 0.5 + 5 } as LogicalRange;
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
        ? ({ from: 0, to: displayBars.length - 1 } as LogicalRange)
        : chart.timeScale().getVisibleLogicalRange();
      if (finalRange) onLogicalRangeChangeRef.current('main', finalRange, datasetKey);
    } finally {
      suppressRangeSyncRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetKey, displayBars, bars, overlays, showPatterns, patterns, compare, chartType, theme, showVolumeOverlay, priceHint]);

  // Suppress negative Y-axis tick labels on non-negative instruments (e.g. 5Y/MAX linear volume margin)
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    const prec = Math.max(2, priceHint);
    try {
      chart.applyOptions({
        localization: {
          tickmarksPriceFormatter: (prices: number[]) =>
            prices.map((p) => (!hasNegativePrices && p < 0 ? '' : formatPrice(p, prec))),
        },
      });
    } catch {
      // ignore if chart already disposed
    }
  }, [hasNegativePrices, priceHint, chartState.chart]);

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

  // Reset / Fit view trigger
  useEffect(() => {
    if (resetSignal > 0 && aliveChartRef.current) {
      aliveChartRef.current.timeScale().fitContent();
    }
  }, [resetSignal]);

  // Scroll to specific timestamp when user clicks a pattern in drawer (rAF handles mobile tab unhide)
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!focusTime || !chart || bars.length === 0) return;
    const raf = requestAnimationFrame(() => {
      if (!aliveChartRef.current) return;
      const idx = bars.findIndex((b) => b.time >= focusTime);
      if (idx >= 0) {
        const span = isMobile ? 32 : 45;
        aliveChartRef.current.timeScale().setVisibleLogicalRange({
          from: Math.max(0, idx - span / 2),
          to: Math.min(bars.length - 1 + 4, idx + span / 2),
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [focusTime, focusSeq, bars, isMobile]);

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
        {(overlays.length > 0 || hiddenIndicatorCount > 0 || compare) && (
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
              const color = ov.plots[0]?.color || ov.def.defaultColor;
              const lastV = ov.plots[0]?.values.length ? ov.plots[0].values[ov.plots[0].values.length - 1] : null;
              return (
                <div
                  key={ov.uid}
                  className="group shrink-0 flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px] font-mono tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
                  <InfoTooltip
                    entry={getIndicatorEducation(ov.def)}
                    trigger="label"
                    placement="bottom"
                    className="font-sans font-medium text-fg-muted"
                  >
                    {ov.label}
                  </InfoTooltip>
                  {lastV != null && (
                    <span style={{ color: readableTextColor(color, theme) }}>{formatPrice(lastV, priceHint)}</span>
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
            {compare && (
              <div className="shrink-0 flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: compare.color }} />
                <span className="font-semibold text-fg-muted">vs {compare.symbol} (%)</span>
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
        volumeProfile={volumeProfile}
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
