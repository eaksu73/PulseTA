import { useEffect, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, SeriesType, Time } from 'lightweight-charts';
import type {
  Bar,
  DivergenceSignal,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  TimeRangeSelection,
  VolumeProfileBucket,
} from '../types/market';
import { getBarsPerYear } from '../ta/analysis';
import { formatPercent, formatPrice, formatShortTime, formatSignedPrice, formatVolume } from '../utils/format';

export interface CloudSeriesData {
  times: number[];
  spanA: (number | null)[];
  spanB: (number | null)[];
}

interface DrawingOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<SeriesType> | null;
  isAlive: () => boolean;
  bars: Bar[];
  activeTool: DrawingTool;
  rangeSelectMode: boolean;
  timeSelection: TimeRangeSelection | null;
  magnet: boolean;
  drawings: DrawingObject[];
  selectedDrawingId?: string | null;
  onSelectDrawing?: (id: string | null, anchor: { x: number; y: number } | null) => void;
  plottedDivergences?: DivergenceSignal[];
  volumeProfile: VolumeProfileBucket[] | null;
  clouds?: CloudSeriesData[];
  priceScaleMode?: 'linear' | 'log';
  interval?: string;
  theme: 'dark' | 'light';
  priceHint: number;
  intraday: boolean;
  onAddDrawing: (d: DrawingObject) => void;
  onToolComplete: () => void;
  onTimeSelectionChange: (sel: TimeRangeSelection | null) => void;
  onRangeSelectComplete: () => void;
}

const FIB_LEVELS = [
  { level: 0, color: '#94a3b8' },
  { level: 0.236, color: '#ef4444' },
  { level: 0.382, color: '#f59e0b' },
  { level: 0.5, color: '#22c55e' },
  { level: 0.618, color: '#3b82f6' },
  { level: 0.786, color: '#8b5cf6' },
  { level: 1, color: '#94a3b8' },
];

function toolPointCount(tool: DrawingTool): number {
  switch (tool) {
    case 'horizontal':
    case 'vertical':
      return 1;
    case 'channel':
      return 3;
    case 'trendline':
    case 'ray':
    case 'rectangle':
    case 'fibonacci':
    case 'measure':
      return 2;
    default:
      return 0;
  }
}

function defaultColorForTool(tool: DrawingTool): string {
  switch (tool) {
    case 'fibonacci': return '#3b82f6';
    case 'rectangle': return '#6366f1';
    case 'measure': return '#3b82f6';
    case 'horizontal': return '#f59e0b';
    case 'vertical': return '#94a3b8';
    default: return '#38bdf8';
  }
}

export function DrawingOverlay({
  chart,
  series,
  isAlive,
  bars,
  activeTool,
  rangeSelectMode,
  timeSelection,
  magnet,
  drawings,
  selectedDrawingId = null,
  onSelectDrawing,
  plottedDivergences,
  volumeProfile,
  clouds,
  priceScaleMode = 'linear',
  interval,
  theme,
  priceHint,
  intraday,
  onAddDrawing,
  onToolComplete,
  onTimeSelectionChange,
  onRangeSelectComplete,
}: DrawingOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const [shiftDown, setShiftDown] = useState(false);
  const dragStartTimeRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const downPosRef = useRef<{ x: number; y: number; pt: DrawingPoint } | null>(null);
  const [isDraggingRange, setIsDraggingRange] = useState(false);
  const rafRef = useRef<number | null>(null);

  // Track Shift key so Shift+Drag works anytime in cursor mode
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftDown(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftDown(false);
    };
    const onBlur = () => setShiftDown(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const canDragRange = activeTool === 'cursor' && (rangeSelectMode || shiftDown || isDraggingRange);

  // Clear draft points when changing tool
  useEffect(() => {
    setDraftPoints([]);
    setHoverPoint(null);
  }, [activeTool]);

  // Cancel draft on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraftPoints([]);
        setHoverPoint(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Coordinate helpers
  const pointToXY = (p: DrawingPoint): { x: number; y: number } | null => {
    if (!chart || !series) return null;
    let x = chart.timeScale().timeToCoordinate(p.time as Time);
    // Fallback interpolation when time isn't directly an exact bar timestamp
    if (x == null && bars.length >= 2) {
      let lo = 0, hi = bars.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bars[mid].time < p.time) lo = mid + 1;
        else hi = mid;
      }
      x = chart.timeScale().timeToCoordinate(bars[lo].time as Time);
    }
    const y = series.priceToCoordinate(p.price);
    if (x == null || y == null) return null;
    return { x, y };
  };

  const xyToPoint = (x: number, y: number): DrawingPoint | null => {
    if (!chart || !series || bars.length === 0) return null;
    const priceRaw = series.coordinateToPrice(y);
    if (priceRaw == null || !Number.isFinite(priceRaw)) return null;
    const logical = chart.timeScale().coordinateToLogical(x);
    let idx = logical != null ? Math.round(logical) : bars.length - 1;
    idx = Math.max(0, Math.min(bars.length - 1, idx));
    const bar = bars[idx];
    let price = Number(priceRaw);
    if (magnet && bar) {
      const candidates = [bar.open, bar.high, bar.low, bar.close];
      let best = candidates[0];
      let bestDist = Math.abs(price - best);
      for (const c of candidates) {
        const d = Math.abs(price - c);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      price = best;
    }
    return { time: bar.time, price };
  };

    const findBarIndex = (time: number): number => {
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].time < time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const xToBarTime = (x: number): number | null => {
    if (!chart || bars.length === 0) return null;
    const logical = chart.timeScale().coordinateToLogical(x);
    if (logical == null || !Number.isFinite(logical)) return null;
    const idx = Math.max(0, Math.min(bars.length - 1, Math.round(logical)));
    return bars[idx].time;
  };

  // Render drawings + volume profile
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas || !chart || !series || !isAlive()) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = window.devicePixelRatio || 1;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Plot area excludes right price axis (~68px) & bottom time axis (~26px)
    let rightScaleWidth = 68;
    let timeAxisHeight = 26;
    try {
      rightScaleWidth = chart.priceScale('right').width();
      timeAxisHeight = chart.timeScale().height();
    } catch {
      return;
    }
    const plotW = Math.max(0, w - rightScaleWidth);
    const plotH = Math.max(0, h - timeAxisHeight);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, plotH);
    ctx.clip();

    // 0.5 Ichimoku Kumo Cloud shading (behind Volume Profile & drawings)
    if (clouds && clouds.length > 0 && bars.length > 0) {
      const nBars = bars.length;
      const timeToX = (t: number, idx: number): number | null => {
        const direct = chart.timeScale().timeToCoordinate(t as Time);
        if (direct != null) return direct;
        return chart.timeScale().logicalToCoordinate(idx as unknown as import('lightweight-charts').Logical);
      };
      for (const cloud of clouds) {
        const len = Math.min(cloud.times.length, cloud.spanA.length, cloud.spanB.length);
        for (let i = 1; i < len; i++) {
          const a0 = cloud.spanA[i - 1];
          const b0 = cloud.spanB[i - 1];
          const a1 = cloud.spanA[i];
          const b1 = cloud.spanB[i];
          if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
          const x0 = timeToX(cloud.times[i - 1], i - 1);
          const x1 = timeToX(cloud.times[i], i);
          if (x0 == null || x1 == null) continue;
          if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > plotW) continue;
          const ya0 = series.priceToCoordinate(a0);
          const yb0 = series.priceToCoordinate(b0);
          const ya1 = series.priceToCoordinate(a1);
          const yb1 = series.priceToCoordinate(b1);
          if (ya0 == null || yb0 == null || ya1 == null || yb1 == null) continue;
          const bullish = (a0 + a1) / 2 >= (b0 + b1) / 2;
          ctx.fillStyle = bullish ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)';
          ctx.beginPath();
          ctx.moveTo(x0, ya0);
          ctx.lineTo(x1, ya1);
          ctx.lineTo(x1, yb1);
          ctx.lineTo(x0, yb0);
          ctx.closePath();
          ctx.fill();
        }
        void nBars;
      }
    }

    // 1. Volume Profile overlay (behind drawings)
    if (volumeProfile && volumeProfile.length > 0) {
      const maxVol = Math.max(...volumeProfile.map((b) => b.totalVolume), 1);
      const vpWidth = Math.min(180, plotW * 0.24);
      let vahPrice: number | null = null;
      let valPrice: number | null = null;
      for (const b of volumeProfile) {
        if (b.inValueArea) {
          if (vahPrice == null || b.priceHigh > vahPrice) vahPrice = b.priceHigh;
          if (valPrice == null || b.priceLow < valPrice) valPrice = b.priceLow;
        }
        const yTop = series.priceToCoordinate(b.priceHigh);
        const yBot = series.priceToCoordinate(b.priceLow);
        if (yTop == null || yBot == null) continue;
        const barH = Math.max(1, Math.abs(yBot - yTop) - 1);
        const y = Math.min(yTop, yBot);
        const totalW = (b.totalVolume / maxVol) * vpWidth;
        const upW = totalW * (b.upVolume / Math.max(1, b.totalVolume));
        const downW = totalW - upW;
        const alpha = b.inValueArea ? 0.34 : 0.16;

        ctx.fillStyle = `rgba(34, 197, 94, ${alpha})`;
        ctx.fillRect(plotW - totalW, y, upW, barH);
        ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.fillRect(plotW - downW, y, downW, barH);

        if (b.isPoc) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(0, y + barH / 2);
          ctx.lineTo(plotW, y + barH / 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
          ctx.font = '600 10px Inter, sans-serif';
          ctx.fillText(`POC ${formatPrice(b.priceMid, priceHint)}`, 8, y + barH / 2 - 4);
        }
      }

      // Draw VAH / VAL dashed lines for the 70% Value Area
      const drawVaLine = (price: number | null, label: string) => {
        if (price == null) return;
        const y = series.priceToCoordinate(price);
        if (y == null || y < 0 || y > plotH) return;
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.72)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(129, 140, 248, 0.95)';
        ctx.font = '600 9.5px Inter, sans-serif';
        ctx.fillText(`${label} ${formatPrice(price, priceHint)}`, 8, Math.max(11, y - 3));
      };
      drawVaLine(vahPrice, 'VAH');
      drawVaLine(valPrice, 'VAL');
    }

    // 1.5 Manual Time Range Selection Highlight Band
    if (timeSelection && bars.length >= 2) {
      const sTime = Math.min(timeSelection.startTime, timeSelection.endTime);
      const eTime = Math.max(timeSelection.startTime, timeSelection.endTime);
      const i1 = findBarIndex(sTime);
      const i2 = findBarIndex(eTime);
      const startBar = bars[i1];
      const endBar = bars[i2];
      const x1 = chart.timeScale().timeToCoordinate(startBar.time as Time);
      const x2 = chart.timeScale().timeToCoordinate(endBar.time as Time);
      if (x1 != null && x2 != null) {
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2);
        const width = Math.max(2, right - left);
        const diff = endBar.close - startBar.close;
        const pct = startBar.close > 0 ? (diff / startBar.close) * 100 : 0;
        const isFlat = Math.abs(pct) < 0.005;
        const isUp = pct > 0;
        const lineCol = isFlat ? '#94a3b8' : isUp ? (theme === 'dark' ? '#22c55e' : '#16a34a') : (theme === 'dark' ? '#ef4444' : '#dc2626');
        const fillCol = isFlat
          ? 'rgba(148, 163, 184, 0.11)'
          : isUp
            ? 'rgba(34, 197, 94, 0.11)'
            : 'rgba(239, 68, 68, 0.11)';

        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.fillRect(left, 0, width, plotH);

        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left, 0);
        ctx.lineTo(left, plotH);
        ctx.moveTo(right, 0);
        ctx.lineTo(right, plotH);
        ctx.stroke();

        // Guide line connecting start close -> end close
        const y1 = series.priceToCoordinate(startBar.close);
        const y2 = series.priceToCoordinate(endBar.close);
        if (y1 != null && y2 != null) {
          ctx.setLineDash([2, 3]);
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.globalAlpha = 1;

          ctx.setLineDash([]);
          for (const [cx, cy] of [[x1, y1], [x2, y2]]) {
            ctx.fillStyle = theme === 'dark' ? '#0b0e14' : '#ffffff';
            ctx.strokeStyle = lineCol;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Floating range summary card placed cleanly below the top OHLCV/overlay legend
        const barCount = Math.abs(i2 - i1) + 1;
        const sliceBars = bars.slice(Math.min(i1, i2), Math.max(i1, i2) + 1);
        let rangeLow = Infinity;
        let rangeHigh = -Infinity;
        let peak = startBar.close;
        let maxDd = 0;
        let sumVol = 0;
        for (const sb of sliceBars) {
          if (sb.low < rangeLow) rangeLow = sb.low;
          if (sb.high > rangeHigh) rangeHigh = sb.high;
          if (sb.high > peak) peak = sb.high;
          if (peak > 0) {
            const dd = ((sb.low - peak) / peak) * 100;
            if (dd < maxDd) maxDd = dd;
          }
          sumVol += sb.volume;
        }
        const avgVol = sliceBars.length ? sumVol / sliceBars.length : 0;
        const spanDays = Math.max(0, (endBar.time - startBar.time) / 86400);
        const annRet =
          spanDays >= 20 && startBar.close > 0 && endBar.close > 0
            ? (Math.pow(endBar.close / startBar.close, 365 / spanDays) - 1) * 100
            : null;
        void getBarsPerYear(interval, intraday);

        const arrow = isFlat ? '' : isUp ? '▲ ' : '▼ ';
        const line1 = `${arrow}${formatPercent(pct)}   ${formatSignedPrice(diff, priceHint)}`;
        const line2 = `${formatShortTime(startBar.time, intraday)} → ${formatShortTime(endBar.time, intraday)} · ${barCount} ${barCount === 1 ? 'bar' : 'bars'}`;
        const line3 = `L ${formatPrice(rangeLow, priceHint)} – H ${formatPrice(rangeHigh, priceHint)}`;
        const line4 =
          annRet != null && Number.isFinite(annRet) && Math.abs(annRet) < 10000
            ? `MaxDD ${maxDd.toFixed(1)}% · Ann ${formatPercent(annRet, 1)} · AvgV ${formatVolume(avgVol)}`
            : `MaxDD ${maxDd.toFixed(1)}% · AvgV ${formatVolume(avgVol)}`;

        ctx.font = '700 12px "JetBrains Mono", monospace';
        const w1 = ctx.measureText(line1).width;
        ctx.font = '500 10px "JetBrains Mono", monospace';
        const w2 = ctx.measureText(line2).width;
        const w3 = ctx.measureText(line3).width;
        const w4 = ctx.measureText(line4).width;
        const cardW = Math.min(Math.max(150, plotW - 12), Math.max(w1, w2, w3, w4) + 20);
        const cardH = 68;
        const px = Math.max(6, Math.min(plotW - cardW - 6, left + width / 2 - cardW / 2));
        const py = Math.max(8, Math.min(plotH - cardH - 8, plotW < 440 ? 58 : 86));

        ctx.setLineDash([]);
        ctx.fillStyle = theme === 'dark' ? 'rgba(17, 22, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(px, py, cardW, cardH, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = lineCol;
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillText(line1, px + 10, py + 18);
        ctx.fillStyle = theme === 'dark' ? '#cbd5e1' : '#334155';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillText(line2, px + 10, py + 33);
        ctx.fillStyle = theme === 'dark' ? '#94a3b8' : '#64748b';
        ctx.fillText(line3, px + 10, py + 47);
        ctx.fillText(line4, px + 10, py + 60);
        ctx.restore();
      }
    }

    const renderObject = (obj: DrawingObject, isDraft = false) => {
      const pts = obj.points;
      if (!pts.length) return;
      const isSelected = !isDraft && selectedDrawingId === obj.id;
      ctx.save();
      ctx.strokeStyle = obj.color;
      ctx.fillStyle = obj.color;
      ctx.lineWidth = isSelected ? Math.max(2.25, (obj.lineWidth || 1.75) + 0.75) : obj.lineWidth || 1.75;
      const dashForStyle =
        isDraft
          ? [4, 4]
          : obj.lineStyle === 'dashed'
            ? [6, 4]
            : obj.lineStyle === 'dotted'
              ? [2, 3]
              : [];
      ctx.setLineDash(dashForStyle);

      const textBg = theme === 'dark' ? 'rgba(11,14,20,0.88)' : 'rgba(255,255,255,0.92)';

      if (obj.tool === 'horizontal') {
        const y = series.priceToCoordinate(pts[0].price);
        if (y != null) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(plotW, y);
          ctx.stroke();
          const label = formatPrice(pts[0].price, priceHint);
          ctx.font = '600 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = obj.color;
          ctx.fillRect(plotW - tw - 4, y - 9, tw, 17);
          ctx.fillStyle = '#0b0e14';
          ctx.fillText(label, plotW - tw + 1, y + 3);
        }
      } else if (obj.tool === 'vertical') {
        const xy = pointToXY(pts[0]);
        if (xy) {
          ctx.beginPath();
          ctx.moveTo(xy.x, 0);
          ctx.lineTo(xy.x, plotH);
          ctx.stroke();
        }
      } else if (obj.tool === 'trendline' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      } else if (obj.tool === 'ray' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
            const scale = (plotW + plotH) / Math.hypot(dx, dy);
            ctx.lineTo(p1.x + dx * scale, p1.y + dy * scale);
          } else {
            ctx.lineTo(p2.x, p2.y);
          }
          ctx.stroke();
        }
      } else if (obj.tool === 'channel' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          if (pts.length >= 3) {
            const p3 = pointToXY(pts[2]);
            if (p3) {
              // Vertical offset relative to baseline at p3.x
              const t = Math.abs(p2.x - p1.x) > 0.001 ? (p3.x - p1.x) / (p2.x - p1.x) : 0;
              const baseAt3 = p1.y + (p2.y - p1.y) * t;
              const offsetY = p3.y - baseAt3;
              ctx.fillStyle = `${obj.color}1e`;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.lineTo(p2.x, p2.y + offsetY);
              ctx.lineTo(p1.x, p1.y + offsetY);
              ctx.closePath();
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y + offsetY);
              ctx.lineTo(p2.x, p2.y + offsetY);
              ctx.stroke();
              ctx.setLineDash([3, 3]);
              ctx.globalAlpha = 0.6;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y + offsetY / 2);
              ctx.lineTo(p2.x, p2.y + offsetY / 2);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
          }
        }
      } else if (obj.tool === 'rectangle' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          const x = Math.min(p1.x, p2.x);
          const y = Math.min(p1.y, p2.y);
          const rw = Math.abs(p2.x - p1.x);
          const rh = Math.abs(p2.y - p1.y);
          ctx.fillStyle = 'rgba(99, 102, 241, 0.14)';
          ctx.fillRect(x, y, rw, rh);
          ctx.strokeRect(x, y, rw, rh);
        }
      } else if (obj.tool === 'fibonacci' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          const xStart = Math.min(p1.x, p2.x);
          const xEnd = Math.max(p1.x, p2.x, plotW - 12);
          const priceDiff = pts[1].price - pts[0].price;
          ctx.font = '500 10px "JetBrains Mono", monospace';
          for (let i = 0; i < FIB_LEVELS.length; i++) {
            const { level, color } = FIB_LEVELS[i];
            const levelPrice = pts[1].price - priceDiff * level;
            const y = series.priceToCoordinate(levelPrice);
            if (y == null) continue;
            if (i > 0) {
              const prevPrice = pts[1].price - priceDiff * FIB_LEVELS[i - 1].level;
              const py = series.priceToCoordinate(prevPrice);
              if (py != null) {
                ctx.fillStyle = `${color}12`;
                ctx.fillRect(xStart, Math.min(py, y), xEnd - xStart, Math.abs(y - py));
              }
            }
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.setLineDash(level === 0 || level === 1 ? [] : [4, 3]);
            ctx.beginPath();
            ctx.moveTo(xStart, y);
            ctx.lineTo(xEnd, y);
            ctx.stroke();

            const txt = `${(level * 100).toFixed(1)}% (${formatPrice(levelPrice, priceHint)})`;
            const tw = ctx.measureText(txt).width + 8;
            ctx.fillStyle = textBg;
            ctx.fillRect(xStart + 4, y - 14, tw, 13);
            ctx.fillStyle = color;
            ctx.fillText(txt, xStart + 8, y - 4);
          }
        }
      } else if (obj.tool === 'measure' && pts.length >= 2) {
        const p1 = pointToXY(pts[0]);
        const p2 = pointToXY(pts[1]);
        if (p1 && p2) {
          const diff = pts[1].price - pts[0].price;
          const pct = pts[0].price !== 0 ? (diff / pts[0].price) * 100 : 0;
          const up = diff >= 0;
          const tint = up ? '#22c55e' : '#ef4444';
          const bg = up ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)';
          const x = Math.min(p1.x, p2.x);
          const y = Math.min(p1.y, p2.y);
          const rw = Math.abs(p2.x - p1.x);
          const rh = Math.abs(p2.y - p1.y);
          ctx.fillStyle = bg;
          ctx.fillRect(x, y, rw, rh);
          ctx.strokeStyle = tint;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x, y, rw, rh);

          const i1 = findBarIndex(pts[0].time);
          const i2 = findBarIndex(pts[1].time);
          const barCount = Math.abs(i2 - i1);
          const label = `${up ? '+' : ''}${formatPrice(diff, priceHint)} (${up ? '+' : ''}${pct.toFixed(2)}%) · ${barCount} bars`;
          ctx.font = '600 11px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width + 14;
          const bx = Math.max(4, Math.min(plotW - tw - 4, x + rw / 2 - tw / 2));
          const by = up ? Math.max(4, y - 26) : Math.min(plotH - 24, y + rh + 6);
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 21, 4);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, bx + 7, by + 14);
        }
      }

      // Optional custom label badge
      if (!isDraft && obj.label && obj.label.trim()) {
        const anchor =
          obj.tool === 'horizontal'
            ? (() => {
                const y = series.priceToCoordinate(pts[0].price);
                return y != null ? { x: 14, y: y - 10 } : null;
              })()
            : obj.tool === 'vertical'
              ? (() => {
                  const xy = pointToXY(pts[0]);
                  return xy ? { x: xy.x + 6, y: 18 } : null;
                })()
              : (() => {
                  const p1 = pointToXY(pts[0]);
                  const p2 = pts.length >= 2 ? pointToXY(pts[1]) : null;
                  if (p1 && p2) return { x: (p1.x + p2.x) / 2, y: Math.min(p1.y, p2.y) - 10 };
                  return p1 ? { x: p1.x + 6, y: p1.y - 10 } : null;
                })();
        if (anchor) {
          const txt = obj.label.trim();
          ctx.setLineDash([]);
          ctx.font = '600 10px Inter, system-ui, sans-serif';
          const tw = ctx.measureText(txt).width + 10;
          const bx = Math.max(4, Math.min(plotW - tw - 4, anchor.x - tw / 2));
          const by = Math.max(4, Math.min(plotH - 20, anchor.y - 12));
          ctx.fillStyle = theme === 'dark' ? 'rgba(17,22,32,0.9)' : 'rgba(255,255,255,0.94)';
          ctx.strokeStyle = obj.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 16, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = obj.color;
          ctx.fillText(txt, bx + 5, by + 11);
        }
      }

      // Draw anchor dots
      ctx.setLineDash([]);
      for (const p of pts) {
        const xy = pointToXY(p);
        if (!xy) continue;
        ctx.fillStyle = isSelected ? obj.color : theme === 'dark' ? '#0b0e14' : '#ffffff';
        ctx.strokeStyle = isSelected ? '#ffffff' : obj.color;
        ctx.lineWidth = isSelected ? 2 : 2;
        ctx.beginPath();
        ctx.arc(xy.x, xy.y, isSelected ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    // Plotted auto-detected divergences
    if (plottedDivergences && plottedDivergences.length > 0) {
      for (const div of plottedDivergences) {
        const p1 = pointToXY({ time: div.startTime, price: div.startPrice });
        const p2 = pointToXY({ time: div.endTime, price: div.endPrice });
        if (!p1 || !p2) continue;
        const col = div.direction === 'bullish' ? '#22c55e' : '#ef4444';
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.setLineDash([]);
        for (const pt of [p1, p2]) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        const badge = `${div.indicator} ${div.direction === 'bullish' ? 'Bull' : 'Bear'}`;
        ctx.font = '700 9px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(badge).width + 8;
        const bx = Math.max(4, Math.min(plotW - tw - 4, p2.x - tw / 2));
        const by = div.direction === 'bullish' ? Math.min(plotH - 18, p2.y + 6) : Math.max(4, p2.y - 20);
        ctx.fillStyle = theme === 'dark' ? 'rgba(11,14,20,0.9)' : 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 15, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.fillText(badge, bx + 4, by + 10.5);
        ctx.restore();
      }
    }

    for (const d of drawings) renderObject(d, false);

    if (activeTool !== 'cursor' && draftPoints.length > 0 && hoverPoint) {
      renderObject(
        {
          id: 'draft',
          tool: activeTool,
          points: [...draftPoints, hoverPoint],
          color: defaultColorForTool(activeTool),
          lineWidth: 1.75,
        },
        true,
      );
    }

    ctx.restore();
  };

  // Schedule animation redraws when chart moves/zooms/resizes
  useEffect(() => {
    if (!chart || !series || !isAlive()) return;
    let localDisposed = false;
    const schedule = () => {
      if (localDisposed || !isAlive()) return;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (!localDisposed && isAlive()) draw();
      });
    };
    schedule();
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    ts.subscribeVisibleTimeRangeChange(schedule);
    const ro = new ResizeObserver(schedule);
    if (canvasRef.current?.parentElement) ro.observe(canvasRef.current.parentElement);

    // Extra redraws during inertia / zoom animations
    const timer = window.setInterval(schedule, 150);
    return () => {
      localDisposed = true;
      try {
        ts.unsubscribeVisibleLogicalRangeChange(schedule);
        ts.unsubscribeVisibleTimeRangeChange(schedule);
      } catch {
        // chart already removed
      }
      ro.disconnect();
      window.clearInterval(timer);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, series, bars, drawings, selectedDrawingId, plottedDivergences, draftPoints, hoverPoint, volumeProfile, clouds, priceScaleMode, interval, timeSelection, theme, priceHint, intraday, activeTool]);

  // Passive click hit-testing on parent container so native chart pan/zoom/crosshair are untouched
  useEffect(() => {
    const parent = canvasRef.current?.parentElement;
    if (!parent || !chart || !series || !onSelectDrawing) return;
    if (activeTool !== 'cursor' || rangeSelectMode) return;

    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const distToSegment = (
      px: number,
      py: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
    ): number => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downX = e.clientX;
      downY = e.clientY;
      downTime = Date.now();
    };

    const onUp = (e: PointerEvent) => {
      if (!isAlive()) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-drawing-popover]') || target?.closest('button')) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (Date.now() - downTime > 500) return;

      const rect = parent.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      let rightScaleWidth = 68;
      let timeAxisHeight = 26;
      try {
        rightScaleWidth = chart.priceScale('right').width();
        timeAxisHeight = chart.timeScale().height();
      } catch {
        return;
      }
      const plotW = Math.max(0, rect.width - rightScaleWidth);
      const plotH = Math.max(0, rect.height - timeAxisHeight);
      if (x < 0 || x > plotW || y < 0 || y > plotH) return;

      const tol = e.pointerType === 'touch' ? 14 : 8;
      let hitId: string | null = null;
      for (let i = drawings.length - 1; i >= 0; i--) {
        const d = drawings[i];
        const pts = d.points;
        if (!pts.length) continue;
        if (d.tool === 'horizontal') {
          const hy = series.priceToCoordinate(pts[0].price);
          if (hy != null && Math.abs(y - hy) <= tol) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'vertical') {
          const xy = pointToXY(pts[0]);
          if (xy && Math.abs(x - xy.x) <= tol) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'trendline' && pts.length >= 2) {
          const p1 = pointToXY(pts[0]);
          const p2 = pointToXY(pts[1]);
          if (p1 && p2 && distToSegment(x, y, p1.x, p1.y, p2.x, p2.y) <= tol) {
            hitId = d.id;
            break;
          }
        } else if (d.tool === 'ray' && pts.length >= 2) {
          const p1 = pointToXY(pts[0]);
          const p2 = pointToXY(pts[1]);
          if (p1 && p2) {
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            const scale = len > 0.001 ? (plotW + plotH) / len : 1;
            if (distToSegment(x, y, p1.x, p1.y, p1.x + dx * scale, p1.y + dy * scale) <= tol) {
              hitId = d.id;
              break;
            }
          }
        } else if ((d.tool === 'rectangle' || d.tool === 'measure') && pts.length >= 2) {
          const p1 = pointToXY(pts[0]);
          const p2 = pointToXY(pts[1]);
          if (p1 && p2) {
            const minX = Math.min(p1.x, p2.x) - tol;
            const maxX = Math.max(p1.x, p2.x) + tol;
            const minY = Math.min(p1.y, p2.y) - tol;
            const maxY = Math.max(p1.y, p2.y) + tol;
            const onEdge =
              distToSegment(x, y, p1.x, p1.y, p2.x, p1.y) <= tol ||
              distToSegment(x, y, p1.x, p2.y, p2.x, p2.y) <= tol ||
              distToSegment(x, y, p1.x, p1.y, p1.x, p2.y) <= tol ||
              distToSegment(x, y, p2.x, p1.y, p2.x, p2.y) <= tol;
            if (onEdge || (x >= minX && x <= maxX && y >= minY && y <= maxY)) {
              hitId = d.id;
              break;
            }
          }
        } else if (d.tool === 'fibonacci' && pts.length >= 2) {
          const p1 = pointToXY(pts[0]);
          const p2 = pointToXY(pts[1]);
          if (p1 && p2) {
            const xStart = Math.min(p1.x, p2.x);
            const xEnd = Math.max(p1.x, p2.x, plotW - 12);
            const diff = pts[1].price - pts[0].price;
            if (x >= xStart - tol && x <= xEnd + tol) {
              for (const fl of FIB_LEVELS) {
                const fy = series.priceToCoordinate(pts[1].price - diff * fl.level);
                if (fy != null && Math.abs(y - fy) <= tol) {
                  hitId = d.id;
                  break;
                }
              }
            }
            if (hitId) break;
          }
        } else if (d.tool === 'channel' && pts.length >= 2) {
          const p1 = pointToXY(pts[0]);
          const p2 = pointToXY(pts[1]);
          if (p1 && p2) {
            if (distToSegment(x, y, p1.x, p1.y, p2.x, p2.y) <= tol) {
              hitId = d.id;
              break;
            }
            if (pts.length >= 3) {
              const p3 = pointToXY(pts[2]);
              if (p3) {
                const t = Math.abs(p2.x - p1.x) > 0.001 ? (p3.x - p1.x) / (p2.x - p1.x) : 0;
                const offsetY = p3.y - (p1.y + (p2.y - p1.y) * t);
                if (distToSegment(x, y, p1.x, p1.y + offsetY, p2.x, p2.y + offsetY) <= tol) {
                  hitId = d.id;
                  break;
                }
              }
            }
          }
        }
      }

      if (hitId) {
        onSelectDrawing(hitId, { x: e.clientX, y: e.clientY });
      } else if (selectedDrawingId) {
        onSelectDrawing(null, null);
      }
    };

    parent.addEventListener('pointerdown', onDown);
    parent.addEventListener('pointerup', onUp);
    return () => {
      parent.removeEventListener('pointerdown', onDown);
      parent.removeEventListener('pointerup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, series, bars, drawings, activeTool, rangeSelectMode, selectedDrawingId, onSelectDrawing]);

  const commitDrawing = (pts: DrawingPoint[]) => {
    if (activeTool === 'cursor') return;
    onAddDrawing({
      id: `${activeTool}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: activeTool,
      points: pts,
      color: defaultColorForTool(activeTool),
      lineWidth: 1.75,
    });
    setDraftPoints([]);
    setHoverPoint(null);
    onToolComplete();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (canDragRange) {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const t = xToBarTime(e.clientX - rect.left);
      if (t == null) return;
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      dragStartTimeRef.current = t;
      setIsDraggingRange(true);
      onTimeSelectionChange({ startTime: t, endTime: t });
      return;
    }

    if (activeTool !== 'cursor') {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const pt = xyToPoint(x, y);
      if (!pt) return;
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      downPosRef.current = { x, y, pt };
      setHoverPoint(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingRange && dragStartTimeRef.current != null) {
      if (activePointerIdRef.current != null && e.pointerId !== activePointerIdRef.current) return;
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const t = xToBarTime(e.clientX - rect.left);
      if (t == null) return;
      onTimeSelectionChange({
        startTime: Math.min(dragStartTimeRef.current, t),
        endTime: Math.max(dragStartTimeRef.current, t),
      });
      return;
    }

    if (activeTool === 'cursor') return;
    if (activePointerIdRef.current != null && e.pointerId !== activePointerIdRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = xyToPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (!pt) return;
    // Preview live drag for first stroke on 2- or 3-point tools
    if (downPosRef.current && draftPoints.length === 0 && toolPointCount(activeTool) >= 2) {
      setDraftPoints([downPosRef.current.pt]);
    }
    setHoverPoint(pt);
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>, cancelled = false) => {
    if (activePointerIdRef.current != null && e.pointerId !== activePointerIdRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    activePointerIdRef.current = null;

    if (isDraggingRange) {
      dragStartTimeRef.current = null;
      setIsDraggingRange(false);
      onRangeSelectComplete();
      return;
    }

    const down = downPosRef.current;
    downPosRef.current = null;
    if (cancelled || activeTool === 'cursor' || !down) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const endX = e.clientX - rect.left;
    const endY = e.clientY - rect.top;
    const endPt = xyToPoint(endX, endY) || down.pt;
    const dist = Math.hypot(endX - down.x, endY - down.y);
    const needed = toolPointCount(activeTool);

    // 1-point tools commit immediately on pointerup
    if (needed === 1) {
      commitDrawing([endPt]);
      return;
    }

    // Press-drag-release gesture support on first stroke
    if (dist > 10 && draftPoints.length <= 1) {
      if (needed === 2) {
        commitDrawing([down.pt, endPt]);
        return;
      }
      // For 3-point channel, lock in first 2 points and await 3rd tap
      setDraftPoints([down.pt, endPt]);
      setHoverPoint(endPt);
      return;
    }

    // Standard click-click / tap-tap flow
    const base = draftPoints.length === 1 && draftPoints[0].time === down.pt.time && draftPoints[0].price === down.pt.price
      ? draftPoints
      : [...draftPoints, endPt];
    if (base.length >= needed) {
      commitDrawing(base.slice(0, needed));
    } else {
      setDraftPoints(base);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onPointerLeave={() => {
        if (!downPosRef.current && !isDraggingRange) setHoverPoint(null);
      }}
      className={`absolute inset-0 z-10 ${
        activeTool !== 'cursor'
          ? 'cursor-crosshair pointer-events-auto touch-none'
          : canDragRange
            ? 'cursor-col-resize pointer-events-auto touch-none'
            : 'pointer-events-none'
      }`}
    />
  );
}
