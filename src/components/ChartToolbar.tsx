import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarRange,
  CandlestickChart,
  Check,
  ChevronDown,
  Download,
  FunctionSquare,
  GitCompare,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { ChartType } from '../types/market';

interface ChartToolbarProps {
  range: string;
  interval: string;
  chartType: ChartType;
  activeIndicatorCount: number;
  showPatterns: boolean;
  rangeSelectMode: boolean;
  compareSymbol: string | null;
  onChangeRange: (range: string) => void;
  onChangeInterval: (interval: string) => void;
  onChangeChartType: (type: ChartType) => void;
  onOpenIndicators: () => void;
  onTogglePatterns: () => void;
  onToggleRangeSelect: () => void;
  onSetCompare: (symbol: string | null) => void;
  onExportCsv: () => void;
  onResetView: () => void;
}

const RANGES = [
  { value: '1d', label: '1D' },
  { value: '5d', label: '5D' },
  { value: '1mo', label: '1M' },
  { value: '3mo', label: '3M' },
  { value: '6mo', label: '6M' },
  { value: 'ytd', label: 'YTD' },
  { value: '1y', label: '1Y' },
  { value: '2y', label: '2Y' },
  { value: '5y', label: '5Y' },
  { value: 'max', label: 'MAX' },
];

const INTERVALS = [
  { value: '1m', label: '1m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '1d', label: '1D' },
  { value: '1wk', label: '1W' },
  { value: '1mo', label: '1M' },
];

const CHART_TYPES: { value: ChartType; label: string; hint: string }[] = [
  { value: 'candlestick', label: 'Candles', hint: 'Standard OHLC candlesticks' },
  { value: 'hollow', label: 'Hollow', hint: 'Hollow bullish candles' },
  { value: 'heikin-ashi', label: 'Heikin-Ashi', hint: 'Smoothed trend candles' },
  { value: 'bar', label: 'OHLC Bars', hint: 'Classic open/high/low/close bars' },
  { value: 'line', label: 'Line', hint: 'Closing price line' },
  { value: 'area', label: 'Area', hint: 'Shaded closing price curve' },
  { value: 'baseline', label: 'Baseline', hint: 'Above/below period open' },
];

interface MenuPos {
  top: number;
  left: number;
}

export function ChartToolbar({
  range,
  interval,
  chartType,
  activeIndicatorCount,
  showPatterns,
  rangeSelectMode,
  compareSymbol,
  onChangeRange,
  onChangeInterval,
  onChangeChartType,
  onOpenIndicators,
  onTogglePatterns,
  onToggleRangeSelect,
  onSetCompare,
  onExportCsv,
  onResetView,
}: ChartToolbarProps) {
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [typeMenuPos, setTypeMenuPos] = useState<MenuPos>({ top: 0, left: 0 });
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparePos, setComparePos] = useState<MenuPos>({ top: 0, left: 0 });
  const [compareInput, setCompareInput] = useState('');

  const typeBtnRef = useRef<HTMLButtonElement | null>(null);
  const typeMenuRef = useRef<HTMLDivElement | null>(null);
  const cmpBtnRef = useRef<HTMLButtonElement | null>(null);
  const cmpMenuRef = useRef<HTMLDivElement | null>(null);

  const computePos = (btn: HTMLButtonElement | null, menuWidth: number): MenuPos => {
    if (!btn) return { top: 96, left: 12 };
    const r = btn.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
    return { top: r.bottom + 4, left: Math.min(r.left, maxLeft) };
  };

  const closeAll = useCallback(() => {
    setTypeMenuOpen(false);
    setCompareOpen(false);
  }, []);

  const toggleTypeMenu = () => {
    setCompareOpen(false);
    setTypeMenuOpen((prev) => {
      const next = !prev;
      if (next) setTypeMenuPos(computePos(typeBtnRef.current, 196));
      return next;
    });
  };

  const toggleCompareMenu = () => {
    setTypeMenuOpen(false);
    setCompareOpen((prev) => {
      const next = !prev;
      if (next) setComparePos(computePos(cmpBtnRef.current, 232));
      return next;
    });
  };

  useEffect(() => {
    if (!typeMenuOpen && !compareOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        typeMenuOpen &&
        !typeBtnRef.current?.contains(target) &&
        !typeMenuRef.current?.contains(target)
      ) {
        setTypeMenuOpen(false);
      }
      if (
        compareOpen &&
        !cmpBtnRef.current?.contains(target) &&
        !cmpMenuRef.current?.contains(target)
      ) {
        setCompareOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    const onResize = () => {
      if (typeMenuOpen) setTypeMenuPos(computePos(typeBtnRef.current, 196));
      if (compareOpen) setComparePos(computePos(cmpBtnRef.current, 232));
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [typeMenuOpen, compareOpen, closeAll]);

  const currentTypeLabel = CHART_TYPES.find((t) => t.value === chartType)?.label || 'Candles';

  return (
    <div
      className="h-[40px] shrink-0 flex items-center justify-between gap-2 px-3 bg-surface border-b border-border overflow-x-auto no-scrollbar z-20"
      onScroll={() => {
        if (typeMenuOpen) setTypeMenuPos(computePos(typeBtnRef.current, 196));
        if (compareOpen) setComparePos(computePos(cmpBtnRef.current, 232));
      }}
    >
      {/* Left: Timeframes + Interval + Chart Type */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 bg-surface-2/70 rounded-lg p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => onChangeRange(r.value)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                range === r.value
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <select
          value={interval}
          onChange={(e) => onChangeInterval(e.target.value)}
          className="h-7 px-2 rounded-lg bg-surface-2 border border-border text-[11px] font-mono text-fg-muted hover:text-fg outline-none cursor-pointer"
          title="Bar interval"
        >
          {INTERVALS.map((iv) => (
            <option key={iv.value} value={iv.value} className="bg-surface text-fg">
              {iv.label}
            </option>
          ))}
        </select>

        <div className="h-4 w-px bg-border mx-0.5" />

        {/* Chart Type Picker */}
        <button
          ref={typeBtnRef}
          type="button"
          onClick={toggleTypeMenu}
          aria-haspopup="listbox"
          aria-expanded={typeMenuOpen}
          title="Switch chart type (Candles, Heikin-Ashi, OHLC Bars, Line, Area, Baseline)"
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors ${
            typeMenuOpen
              ? 'bg-surface-hover border-border-strong text-fg'
              : 'bg-surface-2 hover:bg-surface-hover border-border text-fg-muted hover:text-fg'
          }`}
        >
          <CandlestickChart className="w-3.5 h-3.5" />
          <span>{currentTypeLabel}</span>
          <ChevronDown className={`w-3 h-3 opacity-70 transition-transform ${typeMenuOpen ? 'rotate-180' : ''}`} />
        </button>

        {/* Indicators Button */}
        <button
          type="button"
          onClick={onOpenIndicators}
          className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium bg-accent-soft hover:bg-accent/20 border border-accent/30 text-accent transition-colors"
        >
          <FunctionSquare className="w-3.5 h-3.5" />
          <span>Indicators</span>
          {activeIndicatorCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0 rounded-full bg-accent text-white text-[10px] font-mono tabular-nums">
              {activeIndicatorCount}
            </span>
          )}
        </button>

        {/* Pattern Markers Toggle */}
        <button
          type="button"
          onClick={onTogglePatterns}
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors ${
            showPatterns
              ? 'bg-warn/15 border-warn/40 text-warn'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Toggle Candlestick Pattern Recognition Markers"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Patterns</span>
        </button>

        {/* Manual Range Select Toggle */}
        <button
          type="button"
          onClick={onToggleRangeSelect}
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors ${
            rangeSelectMode
              ? 'bg-accent text-white border-accent shadow-xs'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Drag across the chart to measure % change (or hold Shift + Drag anytime)"
        >
          <CalendarRange className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Range</span>
        </button>

        {/* Compare Overlay */}
        <button
          ref={cmpBtnRef}
          type="button"
          onClick={toggleCompareMenu}
          aria-expanded={compareOpen}
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors ${
            compareSymbol || compareOpen
              ? 'bg-surface-hover border-border-strong text-fg'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Compare normalized % return with another symbol"
        >
          <GitCompare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{compareSymbol ? `vs ${compareSymbol}` : 'Compare'}</span>
        </button>
      </div>

      {/* Right Utility Icons */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onResetView}
          className="h-7 w-7 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors"
          title="Fit chart to view"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          className="h-7 w-7 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors"
          title="Export OHLCV history as CSV"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Portal: Chart Type Menu (avoids clipping by toolbar overflow-x-auto) */}
      {typeMenuOpen &&
        createPortal(
          <div
            ref={typeMenuRef}
            role="listbox"
            style={{ top: typeMenuPos.top, left: typeMenuPos.left }}
            className="fixed w-[196px] rounded-xl bg-surface border border-border-strong shadow-2xl py-1.5 z-[100]"
          >
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
              Chart Type
            </div>
            {CHART_TYPES.map((t) => {
              const active = chartType === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChangeChartType(t.value);
                    setTypeMenuOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-fg hover:bg-surface-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium leading-tight">{t.label}</div>
                    <div className="text-[10px] text-fg-subtle leading-tight mt-0.5">{t.hint}</div>
                  </div>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}

      {/* Portal: Compare Ticker Popover */}
      {compareOpen &&
        createPortal(
          <div
            ref={cmpMenuRef}
            style={{ top: comparePos.top, left: comparePos.left }}
            className="fixed w-[232px] rounded-xl bg-surface border border-border-strong shadow-2xl p-2.5 z-[100]"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const s = compareInput.trim().toUpperCase();
                if (s) onSetCompare(s);
                setCompareInput('');
                setCompareOpen(false);
              }}
              className="flex gap-1.5"
            >
              <input
                autoFocus
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value)}
                placeholder="Ticker (e.g. SPY)"
                className="flex-1 min-w-0 h-7 px-2 rounded-md bg-surface-2 border border-border text-xs font-mono text-fg outline-none focus:border-accent"
              />
              <button
                type="submit"
                className="h-7 px-2.5 rounded-md bg-accent text-white text-xs font-medium"
              >
                Add
              </button>
            </form>
            <div className="flex flex-wrap gap-1 mt-2">
              {['SPY', 'QQQ', '^GSPC', 'IWM', 'BTC-USD'].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    onSetCompare(s);
                    setCompareOpen(false);
                  }}
                  className="px-2 py-0.5 rounded bg-surface-2 hover:bg-surface-hover text-[10px] font-mono text-fg-muted hover:text-fg"
                >
                  {s}
                </button>
              ))}
              {compareSymbol && (
                <button
                  type="button"
                  onClick={() => {
                    onSetCompare(null);
                    setCompareOpen(false);
                  }}
                  className="px-2 py-0.5 rounded bg-bear/15 text-bear text-[10px] flex items-center gap-0.5"
                >
                  <X className="w-2.5 h-2.5" /> Clear
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
