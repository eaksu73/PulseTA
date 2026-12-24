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
} from 'lucide-react';
import type { DrawingTool } from '../types/market';

interface DrawingRailProps {
  activeTool: DrawingTool;
  magnet: boolean;
  drawingCount: number;
  onSelectTool: (tool: DrawingTool) => void;
  onToggleMagnet: () => void;
  onUndo: () => void;
  onClearAll: () => void;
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
  onSelectTool,
  onToggleMagnet,
  onUndo,
  onClearAll,
}: DrawingRailProps) {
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
        onClick={onClearAll}
        disabled={drawingCount === 0}
        title="Clear all drawings"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:text-bear hover:bg-bear/10 disabled:opacity-30 transition-colors"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </aside>
  );
}
