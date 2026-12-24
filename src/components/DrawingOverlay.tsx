import { useEffect, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, SeriesType, Time } from 'lightweight-charts';
import type { Bar, DrawingObject, DrawingPoint, DrawingTool, VolumeProfileBucket } from '../types/market';
import { formatPrice } from '../utils/format';

interface DrawingOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<SeriesType> | null;
  isAlive: () => boolean;
  bars: Bar[];
  activeTool: DrawingTool;
  magnet: boolean;
  drawings: DrawingObject[];
  volumeProfile: VolumeProfileBucket[] | null;
  theme: 'dark' | 'light';
  priceHint: number;
  onAddDrawing: (d: DrawingObject) => void;
  onToolComplete: () => void;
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
  magnet,
  drawings,
  volumeProfile,
  theme,
  priceHint,
  onAddDrawing,
  onToolComplete,
}: DrawingOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const rafRef = useRef<number | null>(null);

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

    // 1. Volume Profile overlay (behind drawings)
    if (volumeProfile && volumeProfile.length > 0) {
      const maxVol = Math.max(...volumeProfile.map((b) => b.totalVolume), 1);
      const vpWidth = Math.min(180, plotW * 0.24);
      for (const b of volumeProfile) {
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
    }

    const renderObject = (obj: DrawingObject, isDraft = false) => {
      const pts = obj.points;
      if (!pts.length) return;
      ctx.save();
      ctx.strokeStyle = obj.color;
      ctx.fillStyle = obj.color;
      ctx.lineWidth = obj.lineWidth || 1.75;
      if (isDraft) ctx.setLineDash([4, 4]);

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

      // Draw anchor dots
      ctx.setLineDash([]);
      for (const p of pts) {
        const xy = pointToXY(p);
        if (!xy) continue;
        ctx.fillStyle = theme === 'dark' ? '#0b0e14' : '#ffffff';
        ctx.strokeStyle = obj.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(xy.x, xy.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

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
  }, [chart, series, bars, drawings, draftPoints, hoverPoint, volumeProfile, theme, priceHint, activeTool]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool === 'cursor') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = xyToPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (!pt) return;
    const needed = toolPointCount(activeTool);
    const next = [...draftPoints, pt];
    if (next.length >= needed) {
      onAddDrawing({
        id: `${activeTool}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool: activeTool,
        points: next,
        color: defaultColorForTool(activeTool),
        lineWidth: 1.75,
      });
      setDraftPoints([]);
      setHoverPoint(null);
      onToolComplete();
    } else {
      setDraftPoints(next);
    }
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool === 'cursor') return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverPoint(xyToPoint(e.clientX - rect.left, e.clientY - rect.top));
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      onMouseMove={handleMove}
      onMouseLeave={() => setHoverPoint(null)}
      className={`absolute inset-0 z-10 ${
        activeTool === 'cursor' ? 'pointer-events-none' : 'cursor-crosshair pointer-events-auto'
      }`}
    />
  );
}
