import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import type { DrawingObject, DrawingPoint } from '../types/market';

interface DrawingPropertiesPopoverProps {
  drawing: DrawingObject | null;
  anchorPos: { x: number; y: number } | null;
  isMobile?: boolean;
  intraday?: boolean;
  priceHint?: number;
  onUpdate: (updated: DrawingObject) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const SWATCHES = [
  '#38bdf8',
  '#3b82f6',
  '#f59e0b',
  '#22c55e',
  '#ef4444',
  '#a855f7',
  '#ec4899',
  '#14b8a6',
  '#eab308',
  '#94a3b8',
];

const LINE_STYLES: { id: 'solid' | 'dashed' | 'dotted'; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
];

const LINE_WIDTHS = [1, 1.75, 2.5, 3.5];

function epochToDateInput(timeSec: number, intraday: boolean): string {
  const d = new Date(timeSec * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (!intraday) return datePart;
  return `${datePart}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function dateInputToEpoch(val: string, intraday: boolean, fallback: number): number {
  if (!val) return fallback;
  const iso = intraday ? `${val}:00Z` : `${val}T00:00:00Z`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return fallback;
  return Math.floor(ms / 1000);
}

const TOOL_LABELS: Record<DrawingObject['tool'], string> = {
  trendline: 'Trendline',
  ray: 'Ray',
  horizontal: 'Horizontal Level',
  vertical: 'Vertical Line',
  channel: 'Parallel Channel',
  rectangle: 'Rectangle Zone',
  fibonacci: 'Fibonacci Retracement',
  measure: 'Range Measure',
};

export function DrawingPropertiesPopover({
  drawing,
  anchorPos,
  isMobile = false,
  intraday = false,
  priceHint = 2,
  onUpdate,
  onDelete,
  onClose,
}: DrawingPropertiesPopoverProps) {
  const [priceDrafts, setPriceDrafts] = useState<string[]>([]);

  useEffect(() => {
    if (!drawing) return;
    setPriceDrafts(drawing.points.map((p) => p.price.toFixed(Math.max(2, priceHint))));
  }, [drawing?.id, priceHint]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawing, onClose]);

  if (!drawing) return null;

  const updatePoint = (idx: number, patch: Partial<DrawingPoint>) => {
    const nextPoints = drawing.points.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onUpdate({ ...drawing, points: nextPoints });
  };

  const stylePos = (() => {
    if (isMobile || !anchorPos) return undefined;
    const popW = 286;
    const popH = 340;
    const left = Math.max(12, Math.min(anchorPos.x + 12, window.innerWidth - popW - 12));
    const top = Math.max(60, Math.min(anchorPos.y - 20, window.innerHeight - popH - 16));
    return { left, top };
  })();

  const body = (
    <div className="space-y-3" data-drawing-popover="true">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: drawing.color }}
          />
          <span className="text-xs font-semibold text-fg truncate">
            {TOOL_LABELS[drawing.tool] || drawing.tool}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDelete(drawing.id)}
            title="Delete drawing"
            aria-label="Delete drawing"
            className="p-1.5 rounded-lg text-fg-subtle hover:text-bear hover:bg-bear/10 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawing properties"
            className="p-1.5 rounded-lg text-fg-subtle hover:text-fg hover:bg-surface-hover transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Color */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Color</span>
        <div className="grid grid-cols-5 gap-1.5">
          {SWATCHES.map((c) => {
            const active = drawing.color.toLowerCase() === c.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                onClick={() => onUpdate({ ...drawing, color: c })}
                aria-label={`Color ${c}`}
                className={`h-7 rounded-lg border transition-transform ${
                  active ? 'border-fg scale-[1.06] ring-1 ring-accent' : 'border-border hover:scale-[1.03]'
                }`}
                style={{ backgroundColor: c }}
              />
            );
          })}
        </div>
      </div>

      {/* Style & Width */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Style</span>
          <div className="grid grid-cols-3 gap-1">
            {LINE_STYLES.map((st) => {
              const active = (drawing.lineStyle || 'solid') === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdate({ ...drawing, lineStyle: st.id })}
                  className={`h-7 rounded-md text-[10px] font-medium border transition-colors ${
                    active
                      ? 'bg-accent-soft border-accent/40 text-accent'
                      : 'bg-surface-2 border-border text-fg-muted hover:text-fg'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Width</span>
          <div className="grid grid-cols-4 gap-1">
            {LINE_WIDTHS.map((w) => {
              const active = Math.abs(drawing.lineWidth - w) < 0.1;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => onUpdate({ ...drawing, lineWidth: w })}
                  className={`h-7 rounded-md text-[10px] font-mono border transition-colors ${
                    active
                      ? 'bg-accent-soft border-accent/40 text-accent'
                      : 'bg-surface-2 border-border text-fg-muted hover:text-fg'
                  }`}
                >
                  {w}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Optional label */}
      <label className="block space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Label</span>
        <input
          type="text"
          maxLength={32}
          value={drawing.label || ''}
          onChange={(e) => onUpdate({ ...drawing, label: e.target.value })}
          placeholder="Optional note on chart…"
          className="w-full h-9 sm:h-8 px-2.5 rounded-lg bg-surface-2 border border-border text-base sm:text-xs text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
        />
      </label>

      {/* Anchor Points */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
          Anchor Coordinates
        </span>
        <div className="space-y-1.5">
          {drawing.points.map((pt, idx) => (
            <div key={idx} className="grid grid-cols-[26px_1fr_1fr] items-center gap-1.5">
              <span className="text-[10px] font-mono font-semibold text-fg-subtle">P{idx + 1}</span>
              <input
                type="number"
                step="any"
                aria-label={`Point ${idx + 1} price`}
                value={priceDrafts[idx] ?? pt.price.toFixed(Math.max(2, priceHint))}
                onChange={(e) => {
                  const raw = e.target.value;
                  setPriceDrafts((prev) => {
                    const next = [...prev];
                    next[idx] = raw;
                    return next;
                  });
                  const num = Number(raw);
                  if (Number.isFinite(num) && raw.trim() !== '') {
                    updatePoint(idx, { price: num });
                  }
                }}
                className="w-full h-8 sm:h-7 px-2 rounded-md bg-surface-2 border border-border font-mono text-base sm:text-[11px] text-fg outline-none focus:border-accent"
              />
              <input
                type={intraday ? 'datetime-local' : 'date'}
                aria-label={`Point ${idx + 1} date`}
                value={epochToDateInput(pt.time, intraday)}
                onChange={(e) => {
                  const nextTime = dateInputToEpoch(e.target.value, intraday, pt.time);
                  updatePoint(idx, { time: nextTime });
                }}
                className="w-full h-8 sm:h-7 px-1.5 rounded-md bg-surface-2 border border-border font-mono text-base sm:text-[10px] text-fg outline-none focus:border-accent"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <>
        <div
          className="fixed inset-0 z-[125] bg-black/45 backdrop-blur-[1px]"
          onClick={onClose}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Drawing properties"
          className="fixed inset-x-0 bottom-0 z-[126] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
          {body}
        </div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-label="Drawing properties"
      style={stylePos}
      className="fixed z-[120] w-[286px] rounded-xl bg-surface border border-border-strong shadow-2xl p-3"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {body}
    </div>,
    document.body,
  );
}
