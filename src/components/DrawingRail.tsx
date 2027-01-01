import { useEffect, useState } from 'react';
import {
  AlignCenterHorizontal,
  ArrowUpRight,
  Crosshair,
  Magnet,
  Minus,
  MousePointer2,
  MoveVertical,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { DrawingTool } from '../types/market';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

interface DrawingRailProps {
  activeTool: DrawingTool;
  magnet: boolean;
  drawingCount: number;
  orientation?: 'vertical' | 'horizontal';
  onSelectTool: (tool: DrawingTool) => void;
  onToggleMagnet: () => void;
  onUndo: () => void;
  onClearAll: () => void;
  onClose?: () => void;
}

const TOOLS: { id: DrawingTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'cursor', label: 'Crosshair / Pan (Esc)', icon: MousePointer2 },
  { id: 'trendline', label: 'Trendline (2 clicks)', icon: Minus },
  { id: 'ray', label: 'Ray (2 clicks)', icon: ArrowUpRight },
  { id: 'horizontal', label: 'Horizontal Level (1 click)', icon: AlignCenterHorizontal },
  { id: 'vertical', label: 'Vertical Line (1 click)', icon: MoveVertical },
  { id: 'channel', label: 'Parallel Channel (3 clicks)', icon: SlidersHorizontal },
  { id: 'rectangle', label: 'Rectangle Zone (2 clicks)', icon: Square },
  { id: 'fibonacci', label: 'Fibonacci Retracement (2 clicks)', icon: Crosshair },
  { id: 'measure', label: 'Price / Bar Range Measure (2 clicks)', icon: Ruler },
];

export function DrawingRail({
  activeTool,
  magnet,
  drawingCount,
  orientation = 'vertical',
  onSelectTool,
  onToggleMagnet,
  onUndo,
  onClearAll,
  onClose,
}: DrawingRailProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!confirmClear) return;
    const t = window.setTimeout(() => setConfirmClear(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmClear]);

  useEffect(() => {
    if (drawingCount === 0 && confirmClear) setConfirmClear(false);
  }, [drawingCount, confirmClear]);

  const handleClearClick = () => {
    if (drawingCount === 0) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    onClearAll();
  };

  if (orientation === 'horizontal') {
    return (
      <div
        role="toolbar"
        aria-label="Drawing tools"
        className="h-[48px] shrink-0 bg-surface border-t border-border px-2 flex items-center gap-1 z-20 select-none"
      >
        <HorizontalScrollStrip
          className="flex-1 min-w-0"
          contentClassName="flex items-center gap-1"
          ariaLabel="Drawing tool buttons"
        >
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTool(t.id)}
                title={t.label}
                aria-label={t.label}
                aria-pressed={active}
                className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-accent text-white shadow-xs'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="h-6 w-px bg-border mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={onToggleMagnet}
            title="OHLC Magnet Snap"
            aria-label="OHLC Magnet Snap"
            aria-pressed={magnet}
            className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center transition-colors ${
              magnet
                ? 'bg-warn/15 text-warn border border-warn/30'
                : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
            }`}
          >
            <Magnet className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={drawingCount === 0}
            title="Undo last drawing"
            aria-label="Undo last drawing"
            className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover disabled:opacity-30 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClearClick}
            disabled={drawingCount === 0}
            title={confirmClear ? 'Tap again to clear all drawings' : 'Clear all drawings'}
            aria-label={confirmClear ? 'Confirm clear all drawings' : 'Clear all drawings'}
            className={`h-9 shrink-0 rounded-lg flex items-center justify-center transition-colors disabled:opacity-30 ${
              confirmClear
                ? 'px-2 bg-bear text-white text-[10px] font-semibold'
                : 'w-9 text-fg-muted hover:text-bear hover:bg-bear/10'
            }`}
          >
            {confirmClear ? 'Confirm?' : <Trash2 className="w-4 h-4" />}
          </button>
        </HorizontalScrollStrip>

        {onClose && (
          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-border">
            <button
              type="button"
              onClick={onClose}
              title="Hide drawing tools"
              aria-label="Hide drawing tools"
              className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-fg-subtle hover:text-fg hover:bg-surface-hover transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="w-[42px] shrink-0 bg-surface border-r border-border flex flex-col items-center py-2 gap-1 z-20 select-none">
      {TOOLS.map((t) => {
        const Icon = t.icon;
        const active = activeTool === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTool(t.id)}
            title={t.label}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              active
                ? 'bg-accent text-white shadow-xs'
                : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="w-5 h-px bg-border my-1" />

      <button
        type="button"
        onClick={onToggleMagnet}
        title="OHLC Magnet Snap"
        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
          magnet
            ? 'bg-warn/15 text-warn border border-warn/30'
            : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
        }`}
      >
        <Magnet className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onUndo}
        disabled={drawingCount === 0}
        title="Undo last drawing"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover disabled:opacity-30 transition-colors"
      >
        <Undo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={handleClearClick}
        disabled={drawingCount === 0}
        title={confirmClear ? 'Click again to confirm clearing all drawings' : 'Clear all drawings'}
        aria-label={confirmClear ? 'Confirm clear all drawings' : 'Clear all drawings'}
        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors disabled:opacity-30 ${
          confirmClear
            ? 'bg-bear text-white text-[9px] font-bold'
            : 'text-fg-muted hover:text-bear hover:bg-bear/10'
        }`}
      >
        {confirmClear ? 'Sure?' : <Trash2 className="w-4 h-4" />}
      </button>
    </aside>
  );
}
