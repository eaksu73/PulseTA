import { useEffect, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import { Settings2, X } from 'lucide-react';
import type { Bar, ComputedIndicator } from '../types/market';
import { formatPrice, formatVolume, readableTextColor } from '../utils/format';

interface IndicatorPaneProps {
  indicator: ComputedIndicator;
  bars: Bar[];
  theme: 'dark' | 'light';
  height: number;
  showTimeAxis: boolean;
  intraday: boolean;
  registerChart: (
    id: string,
    chart: IChartApi | null,
    primarySeries: ISeriesApi<SeriesType> | null,
    valueByTime?: Map<number, number>,
  ) => void;
  onLogicalRangeChange: (sourceId: string, range: LogicalRange | null) => void;
  onHoverTime: (sourceId: string, time: Time | null) => void;
  onConfigure: (uid: string) => void;
  onRemove: (uid: string) => void;
}

function mapLineStyle(s?: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (s === 'dashed') return LineStyle.Dashed;
  if (s === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

export function IndicatorPane({
  indicator,
  bars,
  theme,
  height,
  showTimeAxis,
  intraday,
  registerChart,
  onLogicalRangeChange,
  onHoverTime,
  onConfigure,
  onRemove,
}: IndicatorPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const aliveRef = useRef<boolean>(false);
  const [legendValues, setLegendValues] = useState<{ label: string; value: string; color: string }[]>([]);
  const headerHeight = 24;
  const plotHeight = Math.max(76, height - headerHeight);

  const isVolumeScale = indicator.def.id === 'volume' || indicator.def.id === 'obv' || indicator.def.id === 'ad' || indicator.def.id === 'fi';

  const fmtVal = (v: number | null) => {
    if (v == null || !Number.isFinite(v)) return '—';
    if (isVolumeScale) return formatVolume(v);
    if (Math.abs(v) < 1) return v.toFixed(3);
    return formatPrice(v, 2);
  };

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
        scaleMargins: { top: 0.18, bottom: 0.22 },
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

    const seriesList: { plotKey: string; label: string; color: string; series: ISeriesApi<SeriesType> }[] = [];
    const primaryValueMap = new Map<number, number>();
    const hasLinePlot = indicator.plots.some((p) => p.kind !== 'histogram');

    for (const plot of indicator.plots) {
      let s: ISeriesApi<SeriesType>;
      if (plot.kind === 'histogram') {
        s = chart.addSeries(HistogramSeries, {
          color: plot.color,
          priceLineVisible: false,
          lastValueVisible: !hasLinePlot,
          priceFormat: isVolumeScale ? { type: 'volume' } : { type: 'price', precision: 2, minMove: 0.01 },
        });
        // Preserve exact bar timestamps & logical indices using whitespace entries for null warmup bars
        const data = bars.map((b, i) => {
          const v = plot.values[i];
          if (v == null || !Number.isFinite(v)) {
            return { time: b.time as Time };
          }
          if (seriesList.length === 0) primaryValueMap.set(b.time, v);
          return {
            time: b.time as Time,
            value: v,
            color: plot.colors?.[i] || plot.color,
          };
        });
        s.setData(data);
      } else {
        s = chart.addSeries(LineSeries, {
          color: plot.color,
          lineWidth: plot.lineWidth || 2,
          lineStyle: mapLineStyle(plot.lineStyle),
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerRadius: 3,
          priceFormat: isVolumeScale ? { type: 'volume' } : { type: 'price', precision: 2, minMove: 0.01 },
        });
        // Preserve exact bar timestamps & logical indices using whitespace entries for null warmup bars
        const data = bars.map((b, i) => {
          const v = plot.values[i];
          if (v == null || !Number.isFinite(v)) {
            return { time: b.time as Time };
          }
          if (seriesList.length === 0) primaryValueMap.set(b.time, v);
          return {
            time: b.time as Time,
            value: v,
            ...(plot.colors?.[i] ? { color: plot.colors[i] } : {}),
          };
        });
        s.setData(data);
      }
      seriesList.push({ plotKey: plot.key, label: plot.label, color: plot.color, series: s });
    }

    // Subtle horizontal reference levels (e.g. RSI 70/30, MACD 0) without crowding the price axis
    const primarySeries = seriesList[0]?.series || null;
    if (primarySeries && indicator.levels) {
      for (const lvl of indicator.levels) {
        primarySeries.createPriceLine({
          price: lvl.value,
          color: lvl.color || 'rgba(148,163,184,0.35)',
          lineWidth: 1,
          lineStyle: mapLineStyle(lvl.style),
          axisLabelVisible: false,
          title: '',
        });
      }
    }

    // Default latest values
    setLegendValues(
      indicator.plots.map((p) => {
        const last = p.values.length ? p.values[p.values.length - 1] : null;
        return { label: p.label, value: fmtVal(last), color: readableTextColor(p.color, theme) };
      }),
    );

    chart.timeScale().fitContent();
    registerChart(indicator.uid, chart, primarySeries, primaryValueMap);

    let disposed = false;
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!disposed && aliveRef.current) onLogicalRangeChange(indicator.uid, range);
    });

    chart.subscribeCrosshairMove((param) => {
      if (disposed || !aliveRef.current) return;
      if (!param.time) {
        onHoverTime(indicator.uid, null);
        setLegendValues(
          indicator.plots.map((p) => {
            const last = p.values.length ? p.values[p.values.length - 1] : null;
            return { label: p.label, value: fmtVal(last), color: readableTextColor(p.color, theme) };
          }),
        );
        return;
      }
      onHoverTime(indicator.uid, param.time);
      setLegendValues(
        seriesList.map(({ label, color, series }) => {
          const item = param.seriesData.get(series) as { value?: number } | undefined;
          return { label, value: fmtVal(item?.value ?? null), color: readableTextColor(color, theme) };
        }),
      );
    });

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!disposed && aliveRef.current && cr && cr.width > 0) {
        try {
          chart.applyOptions({ width: cr.width });
        } catch {
          // ignore if chart already disposed
        }
      }
    });
    ro.observe(el);

    return () => {
      disposed = true;
      aliveRef.current = false;
      ro.disconnect();
      registerChart(indicator.uid, null, null);
      chartRef.current = null;
      try {
        chart.remove();
      } catch {
        // ignore double dispose
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicator, bars, theme, intraday]);

  // Update layout options dynamically without tearing down the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !aliveRef.current) return;
    try {
      chart.applyOptions({
        height: plotHeight,
        timeScale: { visible: showTimeAxis },
        crosshair: { vertLine: { labelVisible: showTimeAxis } },
      });
    } catch {
      // ignore if chart already disposed
    }
  }, [plotHeight, showTimeAxis]);

  return (
    <div className="flex flex-col border-t border-border bg-bg shrink-0" style={{ height }}>
      <div
        className="flex items-center justify-between gap-2 px-2.5 bg-surface/50 border-b border-border/60 shrink-0"
        style={{ height: headerHeight }}
      >
        <div className="flex items-center gap-2 text-[11px] min-w-0 overflow-hidden">
          <span className="font-semibold text-fg/90 shrink-0">{indicator.label}</span>
          <div className="flex items-center gap-2.5 font-mono tabular-nums truncate">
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
            className="p-0.5 rounded hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors"
            title="Configure indicator"
          >
            <Settings2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(indicator.uid)}
            className="p-0.5 rounded hover:bg-surface-hover text-fg-muted hover:text-bear transition-colors"
            title="Remove indicator"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
      <div ref={containerRef} className="w-full flex-1 min-h-0" />
    </div>
  );
}
