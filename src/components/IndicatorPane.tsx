import { useEffect, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LogicalRange,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import { Settings2, X } from 'lucide-react';
import type { Bar, ComputedIndicator } from '../types/market';
import { getIndicatorEducation } from '../ta/education';
import { formatPrice, formatVolume, readableTextColor } from '../utils/format';
import { InfoTooltip } from './InfoTooltip';

interface IndicatorPaneProps {
  datasetKey: string;
  indicator: ComputedIndicator;
  bars: Bar[];
  theme: 'dark' | 'light';
  height: number;
  showTimeAxis: boolean;
  intraday: boolean;
  isCompact?: boolean;
  isMobile?: boolean;
  getMainLogicalRange?: () => LogicalRange | null;
  registerChart: (
    id: string,
    chart: IChartApi | null,
    primarySeries: ISeriesApi<SeriesType> | null,
    valueByTime?: Map<number, number>,
    datasetKey?: string,
  ) => void;
  onLogicalRangeChange: (sourceId: string, range: LogicalRange | null, datasetKey?: string) => void;
  onHoverTime: (sourceId: string, time: Time | null) => void;
  onConfigure: (uid: string) => void;
  onRemove: (uid: string) => void;
}

function mapLineStyle(s?: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (s === 'dashed') return LineStyle.Dashed;
  if (s === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

function formatAxisTick(price: number, isVolumeScale: boolean): string {
  if (!Number.isFinite(price)) return '';
  if (isVolumeScale) return formatVolume(price);
  const v = Math.abs(price) < 1e-9 ? 0 : price;
  return v.toFixed(2);
}

function lastFiniteAtOrBefore(values: (number | null)[], maxIdx: number): number | null {
  const start = Math.min(values.length - 1, maxIdx);
  for (let i = start; i >= 0; i--) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

function resolveBadgeCoords(
  rawCoords: number[],
  scaleHeight: number,
  centerY: number,
  badgeHeight: number,
): number[] {
  const halfH = badgeHeight / 2;
  const items: { raw: number; y: number }[] = [];
  for (const c of rawCoords) {
    if (c > -halfH && c < scaleHeight + halfH) {
      let y = c;
      if (y < halfH) y = halfH;
      else if (y > scaleHeight - halfH) y = scaleHeight - halfH;
      items.push({ raw: c, y });
    }
  }
  if (items.length === 0) return [];

  const top = items.filter((item) => item.raw <= centerY).sort((a, b) => b.raw - a.raw);
  const bottom = items.filter((item) => item.raw > centerY).sort((a, b) => a.raw - b.raw);
  if (top.length > 0 && bottom.length > 0) {
    bottom.push(top[0]);
    bottom.sort((a, b) => a.raw - b.raw);
  }

  const recalculate = (list: { raw: number; y: number }[], direction: 1 | -1) => {
    if (list.length < 2) return;
    let currentGroupStart = 0;
    let spaceBeforeCurrentGroup =
      direction === 1
        ? scaleHeight - (list[0].y + halfH)
        : list[0].y - halfH;
    spaceBeforeCurrentGroup = Math.max(0, spaceBeforeCurrentGroup);

    for (let i = 1; i < list.length; i++) {
      const item = list[i];
      const prev = list[i - 1];
      const overlap =
        direction === 1
          ? item.y > prev.y - badgeHeight
          : item.y < prev.y + badgeHeight;
      if (overlap) {
        const nextY = prev.y - badgeHeight * direction;
        item.y = nextY;
        const edgePoint = nextY - direction * halfH;
        const outOfViewport = direction === 1 ? edgePoint < 0 : edgePoint > scaleHeight;
        if (outOfViewport && spaceBeforeCurrentGroup > 0) {
          const desiredGroupShift = direction === 1 ? -1 - edgePoint : edgePoint - scaleHeight;
          const possibleShift = Math.min(desiredGroupShift, spaceBeforeCurrentGroup);
          for (let k = currentGroupStart; k < list.length; k++) {
            list[k].y += direction * possibleShift;
          }
          spaceBeforeCurrentGroup -= possibleShift;
        }
      } else {
        currentGroupStart = i;
        spaceBeforeCurrentGroup =
          direction === 1
            ? prev.y - badgeHeight - item.y
            : item.y - (prev.y + badgeHeight);
      }
    }
  };

  recalculate(top, 1);
  recalculate(bottom, -1);

  return items.map((item) => item.y);
}

export function IndicatorPane({
  datasetKey,
  indicator,
  bars,
  theme,
  height,
  showTimeAxis,
  intraday,
  isCompact = false,
  isMobile = false,
  getMainLogicalRange,
  registerChart,
  onLogicalRangeChange,
  onHoverTime,
  onConfigure,
  onRemove,
}: IndicatorPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const aliveRef = useRef<boolean>(false);
  const seriesMapRef = useRef<Map<string, { label: string; color: string; series: ISeriesApi<SeriesType> }>>(new Map());
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const primaryValueMapRef = useRef<Map<number, number>>(new Map());
  const lastDatasetKeyRef = useRef<string>('');
  const currentDatasetKeyRef = useRef<string>(datasetKey);
  currentDatasetKeyRef.current = datasetKey;
  const lastFirstTimeRef = useRef<number | null>(null);
  const hasFittedRef = useRef<boolean>(false);
  const suppressRangeSyncRef = useRef<boolean>(false);
  const indicatorRef = useRef(indicator);
  indicatorRef.current = indicator;
  const lastTickBarIdxRef = useRef<number>(-1);

  const onLogicalRangeChangeRef = useRef(onLogicalRangeChange);
  const onHoverTimeRef = useRef(onHoverTime);
  const getMainLogicalRangeRef = useRef(getMainLogicalRange);
  getMainLogicalRangeRef.current = getMainLogicalRange;
  useEffect(() => {
    onLogicalRangeChangeRef.current = onLogicalRangeChange;
    onHoverTimeRef.current = onHoverTime;
  }, [onLogicalRangeChange, onHoverTime]);

  const [legendValues, setLegendValues] = useState<{ label: string; value: string; color: string }[]>([]);
  const headerHeight = isMobile ? 28 : 24;
  const timeAxisReserve = showTimeAxis ? 26 : 0;
  const totalHeight = height + timeAxisReserve;
  const plotHeight = Math.max(76, height - headerHeight) + timeAxisReserve;
  const plotHeightRef = useRef<number>(plotHeight);
  plotHeightRef.current = plotHeight;
  const showTimeAxisRef = useRef<boolean>(showTimeAxis);
  showTimeAxisRef.current = showTimeAxis;

  const isVolumeScale =
    indicator.def.id === 'volume' ||
    indicator.def.id === 'obv' ||
    indicator.def.id === 'ad' ||
    indicator.def.id === 'fi';

  const fmtVal = (v: number | null) => {
    if (v == null || !Number.isFinite(v)) return '—';
    if (isVolumeScale) return formatVolume(v);
    if (Math.abs(v) < 1) return v.toFixed(3);
    return formatPrice(v, 2);
  };

  // 1. Create / recreate chart ONLY when pane identity, theme, or intraday changes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: plotHeight,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0b0e14' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
        fontFamily: '"JetBrains Mono", Inter, monospace',
        fontSize: 10,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' },
        horzLines: { color: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.28)',
          width: 1,
          style: LineStyle.Dashed,
          labelVisible: showTimeAxis,
        },
        horzLine: {
          color: isDark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.28)',
          width: 1,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        minimumWidth: 68,
        borderColor: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.10)',
        alignLabels: true,
        entireTextOnly: true,
        tickMarkDensity: 2.8,
        scaleMargins: { top: 0.16, bottom: 0.18 },
      },
      localization: {
        tickmarksPriceFormatter: (prices: readonly number[]) => {
          const curChart = chartRef.current;
          const ind = indicatorRef.current;
          const primaryPlot = ind.plots[0];
          const primarySeries = primaryPlot ? seriesMapRef.current.get(primaryPlot.key)?.series ?? null : null;
          if (!aliveRef.current || !curChart || !primarySeries) {
            return prices.map((p) => formatAxisTick(p, isVolumeScale));
          }
          const range = curChart.timeScale().getVisibleLogicalRange();
          const maxLen = primaryPlot.values.length;
          const rightIdx =
            range && Number.isFinite(range.to)
              ? Math.max(0, Math.min(maxLen - 1, Math.floor(range.to)))
              : maxLen - 1;

          const hasLine = ind.plots.some((pl) => pl.kind !== 'histogram');
          const rawBadgeYs: number[] = [];
          for (const pl of ind.plots) {
            const hasBadge = pl.kind !== 'histogram' || !hasLine;
            if (!hasBadge) continue;
            const v = lastFiniteAtOrBefore(pl.values, rightIdx);
            if (v == null) continue;
            const y = primarySeries.priceToCoordinate(v);
            if (y != null && Number.isFinite(y)) rawBadgeYs.push(y);
          }

          if (rawBadgeYs.length === 0) {
            return prices.map((p) => formatAxisTick(p, isVolumeScale));
          }

          const scaleHeight = Math.max(40, plotHeightRef.current - (showTimeAxisRef.current ? 26 : 0));
          const firstVal = lastFiniteAtOrBefore(primaryPlot.values, rightIdx);
          const firstY = firstVal != null ? primarySeries.priceToCoordinate(firstVal) : null;
          const centerY = firstY != null && Number.isFinite(firstY) ? firstY : scaleHeight / 2;
          const badgeYs = resolveBadgeCoords(rawBadgeYs, scaleHeight, centerY, 15);
          const minClearance = 14.5;

          return prices.map((p) => {
            const tickY = primarySeries.priceToCoordinate(p);
            if (tickY != null && Number.isFinite(tickY)) {
              for (const by of badgeYs) {
                if (Math.abs(tickY - by) < minClearance) return '';
              }
            }
            return formatAxisTick(p, isVolumeScale);
          });
        },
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

    chartRef.current = chart;
    aliveRef.current = true;
    seriesMapRef.current = new Map();
    priceLinesRef.current = [];
    hasFittedRef.current = false;
    lastFirstTimeRef.current = null;

    let disposed = false;
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!disposed && aliveRef.current && !suppressRangeSyncRef.current) {
        onLogicalRangeChangeRef.current(indicator.uid, range, currentDatasetKeyRef.current);
      }
      if (!disposed && aliveRef.current && range && Number.isFinite(range.to)) {
        const maxLen = indicatorRef.current.plots[0]?.values.length ?? 0;
        if (maxLen > 0) {
          const rightIdx = Math.max(0, Math.min(maxLen - 1, Math.floor(range.to)));
          if (rightIdx !== lastTickBarIdxRef.current) {
            lastTickBarIdxRef.current = rightIdx;
            try { chart.priceScale('right').applyOptions({}); } catch { /* ignore */ }
          }
        }
      }
    });

    chart.subscribeCrosshairMove((param) => {
      if (disposed || !aliveRef.current) return;
      if (!param.time) {
        onHoverTimeRef.current(indicator.uid, null);
        setLegendValues(
          indicatorRef.current.plots.map((p) => {
            const last = p.values.length ? p.values[p.values.length - 1] : null;
            return { label: p.label, value: fmtVal(last), color: readableTextColor(p.color, theme) };
          }),
        );
        return;
      }
      onHoverTimeRef.current(indicator.uid, param.time);
      setLegendValues(
        Array.from(seriesMapRef.current.values()).map(({ label, color, series }) => {
          const item = param.seriesData.get(series) as { value?: number } | undefined;
          return { label, value: fmtVal(item?.value ?? null), color: readableTextColor(color, theme) };
        }),
      );
    });

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!disposed && aliveRef.current && cr && cr.width > 0) {
        try { chart.applyOptions({ width: cr.width }); } catch { /* ignore */ }
      }
    });
    ro.observe(el);

    return () => {
      disposed = true;
      aliveRef.current = false;
      ro.disconnect();
      registerChart(indicator.uid, null, null);
      seriesMapRef.current.clear();
      priceLinesRef.current = [];
      chartRef.current = null;
      try { chart.remove(); } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicator.uid, indicator.def.id, theme, intraday]);

  // 2. Update series data IN PLACE (zero flicker/jump on backfill)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !aliveRef.current || bars.length === 0) return;

    const isSameDataset = lastDatasetKeyRef.current === datasetKey;
    const prevFirstTime = lastFirstTimeRef.current;
    const prevRange = isSameDataset && hasFittedRef.current ? chart.timeScale().getVisibleLogicalRange() : null;

    let prependedCount = 0;
    if (isSameDataset && prevFirstTime != null) {
      for (let i = 0; i < bars.length; i++) {
        if (bars[i].time < prevFirstTime) prependedCount++;
        else break;
      }
    }

    const hasLinePlot = indicator.plots.some((p) => p.kind !== 'histogram');
    const activeKeys = new Set<string>();
    primaryValueMapRef.current.clear();

    suppressRangeSyncRef.current = true;
    try {
      indicator.plots.forEach((plot, plotIdx) => {
        activeKeys.add(plot.key);
        let entry = seriesMapRef.current.get(plot.key);
        if (!entry) {
          const s: ISeriesApi<SeriesType> =
            plot.kind === 'histogram'
              ? chart.addSeries(HistogramSeries, {
                  color: plot.color,
                  priceLineVisible: false,
                  lastValueVisible: !hasLinePlot,
                  priceFormat: isVolumeScale ? { type: 'volume' } : { type: 'price', precision: 2, minMove: 0.01 },
                })
              : chart.addSeries(LineSeries, {
                  color: plot.color,
                  lineWidth: plot.lineWidth || 2,
                  lineStyle: mapLineStyle(plot.lineStyle),
                  priceLineVisible: false,
                  lastValueVisible: true,
                  crosshairMarkerRadius: 3,
                  priceFormat: isVolumeScale ? { type: 'volume' } : { type: 'price', precision: 2, minMove: 0.01 },
                });
          entry = { label: plot.label, color: plot.color, series: s };
          seriesMapRef.current.set(plot.key, entry);
        } else {
          entry.label = plot.label;
          entry.color = plot.color;
          entry.series.applyOptions({
            color: plot.color,
            ...(plot.kind === 'line' ? { lineWidth: plot.lineWidth || 2, lineStyle: mapLineStyle(plot.lineStyle) } : {}),
          });
        }

        // Preserve exact bar timestamps & logical indices using whitespace entries for null warmup bars
        const data = bars.map((b, i) => {
          const v = plot.values[i];
          if (v == null || !Number.isFinite(v)) {
            return { time: b.time as Time };
          }
          if (plotIdx === 0) primaryValueMapRef.current.set(b.time, v);
          if (plot.kind === 'histogram') {
            return { time: b.time as Time, value: v, color: plot.colors?.[i] || plot.color };
          }
          return {
            time: b.time as Time,
            value: v,
            ...(plot.colors?.[i] ? { color: plot.colors[i] } : {}),
          };
        });
        entry.series.setData(data);
      });

      for (const [k, entry] of seriesMapRef.current.entries()) {
        if (!activeKeys.has(k)) {
          try { chart.removeSeries(entry.series); } catch { /* ignore */ }
          seriesMapRef.current.delete(k);
        }
      }

      const primarySeries = indicator.plots[0] ? seriesMapRef.current.get(indicator.plots[0].key)?.series || null : null;
      if (primarySeries && priceLinesRef.current.length === 0 && indicator.levels) {
        priceLinesRef.current = indicator.levels.map((lvl) =>
          primarySeries.createPriceLine({
            price: lvl.value,
            color: lvl.color || 'rgba(148,163,184,0.35)',
            lineWidth: 1,
            lineStyle: mapLineStyle(lvl.style),
            axisLabelVisible: false,
            title: '',
          }),
        );
      }

      registerChart(indicator.uid, chart, primarySeries, primaryValueMapRef.current, datasetKey);

      if (!isSameDataset || !hasFittedRef.current) {
        const mainRange = getMainLogicalRangeRef.current?.();
        if (mainRange && Number.isFinite(mainRange.from) && Number.isFinite(mainRange.to) && mainRange.to > mainRange.from) {
          chart.timeScale().setVisibleLogicalRange(mainRange);
        } else {
          chart.timeScale().setVisibleLogicalRange({
            from: -0.5,
            to: bars.length - 0.5 + 5,
          });
        }
        hasFittedRef.current = true;
      } else if (prependedCount > 0 && prevRange) {
        chart.timeScale().setVisibleLogicalRange({
          from: prevRange.from + prependedCount,
          to: prevRange.to + prependedCount,
        });
      }

      lastDatasetKeyRef.current = datasetKey;
      lastFirstTimeRef.current = bars[0].time;
      lastTickBarIdxRef.current = -1;
      try { chart.priceScale('right').applyOptions({}); } catch { /* ignore */ }
    } finally {
      suppressRangeSyncRef.current = false;
    }

    setLegendValues(
      indicator.plots.map((p) => {
        const last = p.values.length ? p.values[p.values.length - 1] : null;
        return { label: p.label, value: fmtVal(last), color: readableTextColor(p.color, theme) };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetKey, indicator, bars, theme, isVolumeScale]);

  // Update layout options dynamically without tearing down the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !aliveRef.current) return;
    try {
      chart.applyOptions({
        height: plotHeight,
        rightPriceScale: { minimumWidth: isCompact ? 54 : 68 },
        timeScale: { visible: showTimeAxis },
        crosshair: { vertLine: { labelVisible: showTimeAxis } },
      });
    } catch {
      // ignore
    }
  }, [plotHeight, showTimeAxis, isCompact]);

  return (
    <div className="flex flex-col border-t border-border bg-bg shrink-0" style={{ height: totalHeight }}>
      <div
        className="flex items-center justify-between gap-2 px-2.5 bg-surface/50 border-b border-border/60 shrink-0"
        style={{ height: headerHeight }}
      >
        <div className="group flex items-center gap-2 text-[10px] md:text-[11px] min-w-0 flex-1 overflow-x-auto no-scrollbar whitespace-nowrap">
          <InfoTooltip
            entry={getIndicatorEducation(indicator.def)}
            trigger="label"
            placement="bottom"
            className="font-semibold text-fg/90 shrink-0"
          >
            {indicator.label}
          </InfoTooltip>
          <div className="flex items-center gap-2 md:gap-2.5 font-mono tabular-nums shrink-0">
            {legendValues.map((lv) => (
              <span key={lv.label} style={{ color: lv.color }}>
                {lv.label} {lv.value}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onConfigure(indicator.uid)}
            className="p-1.5 md:p-0.5 rounded hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors"
            title="Configure indicator"
          >
            <Settings2 className="w-3.5 h-3.5 md:w-3 md:h-3" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(indicator.uid)}
            className="p-1.5 md:p-0.5 rounded hover:bg-surface-hover text-fg-muted hover:text-bear transition-colors"
            title="Remove indicator"
          >
            <X className="w-3.5 h-3.5 md:w-3 md:h-3" />
          </button>
        </div>
      </div>
      <div ref={containerRef} className="w-full flex-1 min-h-0" />
    </div>
  );
}
