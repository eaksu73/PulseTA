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
import { Settings2, X } from 'lucide-react';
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
import { formatDateTime, formatPrice, formatVolume, readableTextColor } from '../utils/format';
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
  priceHint: number;
  showTimeAxis: boolean;
  showVolumeOverlay: boolean;
  overlays: ComputedIndicator[];
  patterns: PatternMatch[];
  showPatterns: boolean;
  focusTime: number | null;
  volumeProfile: VolumeProfileBucket[] | null;
  compare: CompareSeriesData | null;
  activeTool: DrawingTool;
  rangeSelectMode: boolean;
  timeSelection: TimeRangeSelection | null;
  magnet: boolean;
  drawings: DrawingObject[];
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
  priceHint,
  showTimeAxis,
  showVolumeOverlay,
  overlays,
  patterns,
  showPatterns,
  focusTime,
  volumeProfile,
  compare,
  activeTool,
  rangeSelectMode,
  timeSelection,
  magnet,
  drawings,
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

  // Keep latest maps updated for crosshair handler without recreating chart
  const activeBar = hoveredBar || (displayBars.length ? displayBars[displayBars.length - 1] : null);
  const barChange = activeBar ? activeBar.close - activeBar.open : 0;
  const barChangePct = activeBar && activeBar.open ? (barChange / activeBar.open) * 100 : 0;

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
      if (!isSameDataset || !hasFittedRef.current) {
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
    } finally {
      suppressRangeSyncRef.current = false;
    }

    // Notify parent with updated logical range right after initial fit or prepend shift
    const finalRange = !isSameDataset
      ? ({ from: 0, to: displayBars.length - 1 } as LogicalRange)
      : chart.timeScale().getVisibleLogicalRange();
    if (finalRange) onLogicalRangeChangeRef.current('main', finalRange, datasetKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetKey, displayBars, bars, overlays, showPatterns, patterns, compare, chartType, theme, showVolumeOverlay, priceHint]);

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

  // Disable chart drag-panning temporarily while in explicit Range Select mode
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!chart) return;
    try {
      chart.applyOptions({ handleScroll: { pressedMouseMove: !rangeSelectMode } });
    } catch {
      // ignore
    }
  }, [rangeSelectMode, chartState.chart]);

  // Reset / Fit view trigger
  useEffect(() => {
    if (resetSignal > 0 && aliveChartRef.current) {
      aliveChartRef.current.timeScale().fitContent();
    }
  }, [resetSignal]);

  // Scroll to specific timestamp when user clicks a pattern in drawer
  useEffect(() => {
    const chart = aliveChartRef.current;
    if (!focusTime || !chart || bars.length === 0) return;
    const idx = bars.findIndex((b) => b.time >= focusTime);
    if (idx >= 0) {
      const span = 45;
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, idx - span / 2),
        to: Math.min(bars.length - 1 + 4, idx + span / 2),
      });
    }
  }, [focusTime, bars]);

  return (
    <div className="relative flex-1 min-h-[260px] w-full overflow-hidden bg-bg">
      {/* Uncluttered Floating OHLCV + Overlay Legend */}
      <div className="pointer-events-none absolute left-3 top-2.5 z-20 flex flex-col gap-1 max-w-[calc(100%-90px)]">
        {activeBar && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums bg-bg/70 backdrop-blur-[2px] rounded px-1.5 py-0.5">
            <span className="font-sans font-semibold text-fg text-xs">{symbol}</span>
            <span className="text-fg-subtle">{formatDateTime(activeBar.time, intraday)}</span>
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
            <span className={barChange >= 0 ? 'text-bull' : 'text-bear'}>
              {barChange >= 0 ? '+' : ''}
              {formatPrice(barChange, priceHint)} ({barChangePct >= 0 ? '+' : ''}
              {barChangePct.toFixed(2)}%)
            </span>
            <span>
              <span className="text-fg-subtle">V </span>
              <span className="text-fg-muted">{formatVolume(activeBar.volume)}</span>
            </span>
          </div>
        )}

        {/* Active Overlays Legend Chips */}
        {(overlays.length > 0 || compare) && (
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {overlays.map((ov) => {
              const color = ov.plots[0]?.color || ov.def.defaultColor;
              const lastV = ov.plots[0]?.values.length ? ov.plots[0].values[ov.plots[0].values.length - 1] : null;
              return (
                <div
                  key={ov.uid}
                  className="group flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px] font-mono tabular-nums"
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
                    className="p-0.5 rounded hover:bg-surface-hover text-fg-subtle hover:text-fg"
                    title="Settings"
                  >
                    <Settings2 className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveIndicator(ov.uid)}
                    className="p-0.5 rounded hover:bg-surface-hover text-fg-subtle hover:text-bear"
                    title="Remove"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            {compare && (
              <div className="flex items-center gap-1 rounded bg-surface/85 backdrop-blur-sm border border-border px-1.5 py-0.5 text-[10px]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: compare.color }} />
                <span className="font-semibold text-fg-muted">vs {compare.symbol} (%)</span>
                <button
                  type="button"
                  onClick={onClearCompare}
                  className="p-0.5 rounded hover:bg-surface-hover text-fg-subtle hover:text-bear"
                  title="Remove comparison"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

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
