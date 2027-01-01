import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Calendar,
  CalendarRange,
  CandlestickChart,
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FunctionSquare,
  GitCompare,
  MoreHorizontal,
  PenTool,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type { ChartType, DrawingTool } from '../types/market';
import { INTERVAL_MAX_RANGE_HINT, isIntervalAllowedForRange } from '../services/yahooCore.mjs';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

interface ChartToolbarProps {
  range: string;
  interval: string;
  chartType: ChartType;
  priceScaleMode?: 'linear' | 'log';
  logScaleDisabled?: boolean;
  activeIndicatorCount: number;
  indicatorsHidden?: boolean;
  showPatterns: boolean;
  showEvents?: boolean;
  rangeSelectMode: boolean;
  compareSymbol: string | null;
  compareNormalized?: boolean;
  isPhone?: boolean;
  isMobile?: boolean;
  isDesktop?: boolean;
  isWideToolbar?: boolean;
  drawToolsOpen?: boolean;
  activeTool?: DrawingTool;
  onChangeRange: (range: string) => void;
  onChangeInterval: (interval: string) => void;
  onChangeChartType: (type: ChartType) => void;
  onTogglePriceScaleMode?: () => void;
  onOpenIndicators: () => void;
  onToggleIndicatorsHidden?: () => void;
  onTogglePatterns: () => void;
  onToggleEvents?: () => void;
  onToggleRangeSelect: () => void;
  onToggleDrawTools?: () => void;
  onSetCompare: (symbol: string | null) => void;
  onToggleCompareNormalized?: () => void;
  onShareWorkspace?: () => void;
  shareCopied?: boolean;
  canGoBackView?: boolean;
  onPreviousView?: () => void;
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
  priceScaleMode = 'linear',
  logScaleDisabled = false,
  activeIndicatorCount,
  indicatorsHidden = false,
  showPatterns,
  showEvents = true,
  rangeSelectMode,
  compareSymbol,
  compareNormalized = true,
  isPhone = false,
  isMobile = false,
  isDesktop = true,
  isWideToolbar,
  drawToolsOpen = false,
  activeTool = 'cursor',
  onChangeRange,
  onChangeInterval,
  onChangeChartType,
  onTogglePriceScaleMode,
  onOpenIndicators,
  onToggleIndicatorsHidden,
  onTogglePatterns,
  onToggleEvents,
  onToggleRangeSelect,
  onToggleDrawTools,
  onSetCompare,
  onToggleCompareNormalized,
  onShareWorkspace,
  shareCopied = false,
  canGoBackView = false,
  onPreviousView,
  onExportCsv,
  onResetView,
}: ChartToolbarProps) {
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [intervalMenuOpen, setIntervalMenuOpen] = useState(false);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [typeMenuPos, setTypeMenuPos] = useState<MenuPos>({ top: 0, left: 0 });
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparePos, setComparePos] = useState<MenuPos>({ top: 0, left: 0 });
  const [compareInput, setCompareInput] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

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
    setRangeMenuOpen(false);
    setIntervalMenuOpen(false);
    setTypeMenuOpen(false);
    setCompareOpen(false);
    setMoreMenuOpen(false);
  }, []);

  const toggleTypeMenu = () => {
    setRangeMenuOpen(false);
    setIntervalMenuOpen(false);
    setCompareOpen(false);
    setMoreMenuOpen(false);
    setTypeMenuOpen((prev) => {
      const next = !prev;
      if (next && !isMobile) setTypeMenuPos(computePos(typeBtnRef.current, 196));
      return next;
    });
  };

  const toggleCompareMenu = () => {
    setRangeMenuOpen(false);
    setIntervalMenuOpen(false);
    setTypeMenuOpen(false);
    setMoreMenuOpen(false);
    setCompareOpen((prev) => {
      const next = !prev;
      if (next && !isMobile) setComparePos(computePos(cmpBtnRef.current, 232));
      return next;
    });
  };

  const repositionOpenMenus = useCallback(() => {
    if (isMobile) return;
    if (typeMenuOpen) setTypeMenuPos(computePos(typeBtnRef.current, 196));
    if (compareOpen) setComparePos(computePos(cmpBtnRef.current, 232));
  }, [isMobile, typeMenuOpen, compareOpen]);

  useEffect(() => {
    if (!typeMenuOpen && !compareOpen && !intervalMenuOpen && !rangeMenuOpen && !moreMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (isMobile) return;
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
      repositionOpenMenus();
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [typeMenuOpen, compareOpen, intervalMenuOpen, rangeMenuOpen, moreMenuOpen, isMobile, closeAll, repositionOpenMenus]);

  const currentTypeLabel = CHART_TYPES.find((t) => t.value === chartType)?.label || 'Candles';
  const currentRangeLabel = RANGES.find((r) => r.value === range)?.label || range.toUpperCase();
  const currentIntervalLabel = INTERVALS.find((iv) => iv.value === interval)?.label || interval;
  const drawActive = drawToolsOpen || activeTool !== 'cursor';
  const hasActiveMoreTools =
    showPatterns ||
    priceScaleMode === 'log' ||
    rangeSelectMode ||
    Boolean(compareSymbol) ||
    Boolean(canGoBackView) ||
    (indicatorsHidden && activeIndicatorCount > 0);

  const rangePills = (compact = false) => (
    <div className="flex items-center gap-0.5 bg-surface-2/70 rounded-lg p-0.5 shrink-0">
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          onClick={() => onChangeRange(r.value)}
          className={`${compact ? 'h-7 px-2' : 'h-8 md:h-auto px-2.5 md:px-2 py-1'} rounded-md text-[11px] font-medium transition-colors shrink-0 ${
            range === r.value
              ? 'bg-accent text-white shadow-xs'
              : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );

  const intervalControl = isMobile ? (
    <button
      type="button"
      onClick={() => {
        closeAll();
        setIntervalMenuOpen(true);
      }}
      className={`${isPhone ? 'h-9 px-1.5' : 'h-7 px-2'} rounded-lg bg-surface-2 border border-border text-[11px] font-mono text-fg-muted hover:text-fg flex items-center gap-0.5 shrink-0`}
      title="Bar interval"
    >
      <span>{currentIntervalLabel}</span>
      <ChevronDown className="w-3 h-3 opacity-70" />
    </button>
  ) : (
    <select
      value={interval}
      onChange={(e) => onChangeInterval(e.target.value)}
      className="h-7 px-2 rounded-lg bg-surface-2 border border-border text-[11px] font-mono text-fg-muted hover:text-fg outline-none cursor-pointer shrink-0"
      title="Bar interval"
    >
      {INTERVALS.map((iv) => {
        const allowed = isIntervalAllowedForRange(range, iv.value);
        const hint = INTERVAL_MAX_RANGE_HINT[iv.value];
        return (
          <option
            key={iv.value}
            value={iv.value}
            disabled={!allowed}
            className="bg-surface text-fg disabled:text-fg-subtle"
          >
            {allowed ? iv.label : `${iv.label} (${hint})`}
          </option>
        );
      })}
    </select>
  );

  const utilityButtons = (
    <div className="flex items-center gap-1 shrink-0">
      {onPreviousView && (
        <button
          type="button"
          disabled={!canGoBackView}
          onClick={onPreviousView}
          aria-label="Previous chart view"
          title={canGoBackView ? 'Return to previous chart view (Alt+←)' : 'No previous chart view'}
          className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors ${
            canGoBackView
              ? 'text-accent bg-accent-soft/70 hover:bg-accent-soft'
              : 'text-fg-subtle/40 cursor-not-allowed'
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={onResetView}
        className="h-7 w-7 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors"
        title="Fit chart to view"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>
      {onShareWorkspace && (
        <button
          type="button"
          onClick={onShareWorkspace}
          className={`h-7 px-1.5 rounded-lg flex items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
            shareCopied
              ? 'bg-bull/15 text-bull'
              : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Copy shareable link to this chart setup"
          aria-label="Share chart setup link"
        >
          {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
          {shareCopied && <span>Copied</span>}
        </button>
      )}
      <button
        type="button"
        onClick={onExportCsv}
        className="h-7 w-7 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors"
        title="Export OHLCV history as CSV"
      >
        <Download className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const toolButtons = (
    <>
      {/* Chart Type Picker */}
      <button
        ref={typeBtnRef}
        type="button"
        onClick={toggleTypeMenu}
        aria-haspopup="listbox"
        aria-expanded={typeMenuOpen}
        title="Switch chart type (Candles, Heikin-Ashi, OHLC Bars, Line, Area, Baseline)"
        className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
          typeMenuOpen
            ? 'bg-surface-hover border-border-strong text-fg'
            : 'bg-surface-2 hover:bg-surface-hover border-border text-fg-muted hover:text-fg'
        }`}
      >
        <CandlestickChart className="w-3.5 h-3.5" />
        <span>{currentTypeLabel}</span>
        <ChevronDown className={`w-3 h-3 opacity-70 transition-transform ${typeMenuOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Indicators Button / Split Visibility Control */}
      {activeIndicatorCount > 0 && onToggleIndicatorsHidden ? (
        <div
          className={`inline-flex items-center h-7 rounded-lg border overflow-hidden shrink-0 ${
            indicatorsHidden
              ? 'bg-surface-2 border-border-strong'
              : 'bg-accent-soft border-accent/30'
          }`}
        >
          <button
            type="button"
            onClick={onOpenIndicators}
            className={`h-full px-2.5 flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
              indicatorsHidden
                ? 'text-fg-muted hover:text-fg hover:bg-surface-hover'
                : 'text-accent hover:bg-accent/20'
            }`}
          >
            <FunctionSquare className="w-3.5 h-3.5" />
            <span>Indicators</span>
            <span
              className={`ml-0.5 px-1.5 py-0 rounded-full text-[10px] font-mono tabular-nums ${
                indicatorsHidden
                  ? 'bg-surface-hover text-fg-subtle'
                  : 'bg-accent text-white'
              }`}
            >
              {activeIndicatorCount}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleIndicatorsHidden}
            aria-pressed={indicatorsHidden}
            aria-label={indicatorsHidden ? 'Show all indicators' : 'Hide all indicators'}
            title={indicatorsHidden ? 'Show all indicators' : 'Hide all indicators'}
            className={`h-full w-7 flex items-center justify-center border-l transition-colors ${
              indicatorsHidden
                ? 'border-border bg-warn/15 text-warn hover:bg-warn/25'
                : 'border-accent/25 text-accent hover:bg-accent/20'
            }`}
          >
            {indicatorsHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onOpenIndicators}
          className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium bg-accent-soft hover:bg-accent/20 border border-accent/30 text-accent transition-colors shrink-0"
        >
          <FunctionSquare className="w-3.5 h-3.5" />
          <span>Indicators</span>
          {activeIndicatorCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0 rounded-full bg-accent text-white text-[10px] font-mono tabular-nums">
              {activeIndicatorCount}
            </span>
          )}
        </button>
      )}

      {/* Draw Tools Toggle (phones & tablets only) */}
      {!isDesktop && onToggleDrawTools && (
        <button
          type="button"
          onClick={onToggleDrawTools}
          aria-pressed={drawToolsOpen}
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
            drawActive
              ? 'bg-accent text-white border-accent shadow-xs'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Toggle drawing tools"
        >
          <PenTool className="w-3.5 h-3.5" />
          <span>Draw</span>
        </button>
      )}

      {/* Pattern Markers Toggle */}
      <button
        type="button"
        onClick={onTogglePatterns}
        className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
          showPatterns
            ? 'bg-warn/15 border-warn/40 text-warn'
            : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
        }`}
        title="Toggle Candlestick Pattern Recognition Markers"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>Patterns</span>
      </button>

      {/* Earnings / Dividend / Split Event Pins Toggle */}
      {onToggleEvents && (
        <button
          type="button"
          onClick={onToggleEvents}
          aria-pressed={showEvents}
          className={`h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] font-medium border transition-colors shrink-0 ${
            showEvents
              ? 'bg-accent-soft border-accent/35 text-accent'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
          title="Toggle Earnings, Dividend & Split event pins on chart"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Events</span>
        </button>
      )}

      {/* Logarithmic Price Scale Toggle */}
      {onTogglePriceScaleMode && (
        <button
          type="button"
          disabled={logScaleDisabled}
          onClick={onTogglePriceScaleMode}
          aria-pressed={priceScaleMode === 'log' && !logScaleDisabled}
          title={
            logScaleDisabled
              ? 'Log scale unavailable in % Compare mode'
              : 'Toggle logarithmic Y-axis price scale'
          }
          className={`h-7 px-2 rounded-lg flex items-center text-[11px] font-mono font-semibold border transition-colors shrink-0 ${
            logScaleDisabled
              ? 'bg-surface-2/40 border-border text-fg-subtle/50 cursor-not-allowed'
              : priceScaleMode === 'log'
                ? 'bg-accent-soft border-accent/40 text-accent'
                : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
        >
          Log
        </button>
      )}

      {/* Manual Range Select Toggle */}
      <button
        type="button"
        onClick={onToggleRangeSelect}
        className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
          rangeSelectMode
            ? 'bg-accent text-white border-accent shadow-xs'
            : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
        }`}
        title="Drag across the chart to measure % change (or hold Shift + Drag anytime)"
      >
        <CalendarRange className="w-3.5 h-3.5" />
        <span>Range</span>
      </button>

      {/* Compare Overlay */}
      <button
        ref={cmpBtnRef}
        type="button"
        onClick={toggleCompareMenu}
        aria-expanded={compareOpen}
        className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
          compareSymbol || compareOpen
            ? 'bg-surface-hover border-border-strong text-fg'
            : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
        }`}
        title="Compare normalized % return with another symbol"
      >
        <GitCompare className="w-3.5 h-3.5" />
        <span>{compareSymbol ? `vs ${compareSymbol}` : 'Compare'}</span>
      </button>
    </>
  );

  const portals = (
    <>
      {/* Portal: Phone Range Bottom Sheet */}
      {rangeMenuOpen &&
        isPhone &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px]"
              onClick={() => setRangeMenuOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Timeframe Range"
              className="fixed inset-x-0 bottom-0 z-[111] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
            >
              <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Timeframe
                </div>
                <button
                  type="button"
                  onClick={() => setRangeMenuOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {RANGES.map((r) => {
                  const active = range === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => {
                        onChangeRange(r.value);
                        setRangeMenuOpen(false);
                      }}
                      className={`min-h-[44px] px-3 rounded-xl flex items-center justify-between text-sm font-medium border transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/40 text-accent font-semibold'
                          : 'bg-surface-2/60 border-border text-fg hover:bg-surface-hover'
                      }`}
                    >
                      <span>{r.label}</span>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </>,
          document.body,
        )}

      {/* Portal: Phone More Chart Tools Bottom Sheet */}
      {moreMenuOpen &&
        isPhone &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px]"
              onClick={() => setMoreMenuOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="More Chart Tools"
              className="fixed inset-x-0 bottom-0 z-[111] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
            >
              <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Chart Tools
                </div>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">
                {activeIndicatorCount > 0 && onToggleIndicatorsHidden && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleIndicatorsHidden();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                      {indicatorsHidden ? (
                        <EyeOff className="w-4 h-4 text-warn" />
                      ) : (
                        <Eye className="w-4 h-4 text-accent" />
                      )}
                      <span>{indicatorsHidden ? 'Show Indicators' : 'Hide Indicators'}</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        indicatorsHidden ? 'bg-warn/15 text-warn' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {indicatorsHidden ? `Hidden (${activeIndicatorCount})` : `Visible (${activeIndicatorCount})`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onTogglePatterns();
                    setMoreMenuOpen(false);
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                    <Sparkles className={`w-4 h-4 ${showPatterns ? 'text-warn' : 'text-fg-muted'}`} />
                    <span>Candlestick Patterns</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      showPatterns ? 'bg-warn/15 text-warn' : 'bg-surface-2 text-fg-subtle'
                    }`}
                  >
                    {showPatterns ? 'On' : 'Off'}
                  </span>
                </button>

                {onToggleEvents && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleEvents();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                      <Calendar className={`w-4 h-4 ${showEvents ? 'text-accent' : 'text-fg-muted'}`} />
                      <span>Chart Events (E / D / S)</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        showEvents ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-fg-subtle'
                      }`}
                    >
                      {showEvents ? 'On' : 'Off'}
                    </span>
                  </button>
                )}

                {onTogglePriceScaleMode && (
                  <button
                    type="button"
                    disabled={logScaleDisabled}
                    onClick={() => {
                      if (logScaleDisabled) return;
                      onTogglePriceScaleMode();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                      <span className="w-4 text-center font-mono text-xs font-bold text-accent">lg</span>
                      <span>Logarithmic Scale</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        priceScaleMode === 'log' && !logScaleDisabled
                          ? 'bg-accent-soft text-accent'
                          : 'bg-surface-2 text-fg-subtle'
                      }`}
                    >
                      {logScaleDisabled ? '% Mode' : priceScaleMode === 'log' ? 'Log' : 'Linear'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onToggleRangeSelect();
                    setMoreMenuOpen(false);
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                    <CalendarRange className={`w-4 h-4 ${rangeSelectMode ? 'text-accent' : 'text-fg-muted'}`} />
                    <span>Measure Range</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      rangeSelectMode ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-fg-subtle'
                    }`}
                  >
                    {rangeSelectMode ? 'Active' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setCompareOpen(true);
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center justify-between gap-3 hover:bg-surface-hover text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium text-fg">
                    <GitCompare className={`w-4 h-4 ${compareSymbol ? 'text-accent' : 'text-fg-muted'}`} />
                    <span>Compare Symbol</span>
                  </div>
                  <span
                    className={`text-xs font-mono ${
                      compareSymbol ? 'text-accent font-semibold' : 'text-fg-subtle'
                    }`}
                  >
                    {compareSymbol ? `vs ${compareSymbol}` : 'None'}
                  </span>
                </button>

                <div className="h-px bg-border my-1.5" />

                {canGoBackView && onPreviousView && (
                  <button
                    type="button"
                    onClick={() => {
                      onPreviousView();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-accent hover:bg-accent-soft/60 text-left transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Previous Chart View</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onResetView();
                    setMoreMenuOpen(false);
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium text-fg hover:bg-surface-hover text-left transition-colors"
                >
                  <RotateCcw className="w-4 h-4 text-fg-muted" />
                  <span>Fit Chart to View</span>
                </button>

                {onShareWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      onShareWorkspace();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium text-fg hover:bg-surface-hover text-left transition-colors"
                  >
                    {shareCopied ? (
                      <Check className="w-4 h-4 text-bull" />
                    ) : (
                      <Share2 className="w-4 h-4 text-fg-muted" />
                    )}
                    <span>{shareCopied ? 'Link Copied!' : 'Share Chart Setup'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onExportCsv();
                    setMoreMenuOpen(false);
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium text-fg hover:bg-surface-hover text-left transition-colors"
                >
                  <Download className="w-4 h-4 text-fg-muted" />
                  <span>Export OHLCV CSV</span>
                </button>
              </div>
            </div>
          </>,
          document.body,
        )}

      {/* Portal: Mobile Interval Bottom Sheet */}
      {intervalMenuOpen &&
        isMobile &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px]"
              onClick={() => setIntervalMenuOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Bar Interval"
              className="fixed inset-x-0 bottom-0 z-[111] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe max-h-[75dvh] overflow-y-auto"
            >
              <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Bar Interval
                </div>
                <button
                  type="button"
                  onClick={() => setIntervalMenuOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-0.5">
                {INTERVALS.map((iv) => {
                  const active = interval === iv.value;
                  const allowed = isIntervalAllowedForRange(range, iv.value);
                  const hint = INTERVAL_MAX_RANGE_HINT[iv.value];
                  return (
                    <button
                      key={iv.value}
                      type="button"
                      disabled={!allowed}
                      onClick={() => {
                        if (!allowed) return;
                        onChangeInterval(iv.value);
                        setIntervalMenuOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between font-mono text-sm transition-colors ${
                        active
                          ? 'bg-accent-soft text-accent font-semibold'
                          : allowed
                            ? 'text-fg hover:bg-surface-hover'
                            : 'text-fg-subtle/50 cursor-not-allowed'
                      }`}
                    >
                      <span>{iv.label}</span>
                      {active ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : !allowed && hint ? (
                        <span className="text-[10px] font-sans text-fg-subtle">{hint}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </>,
          document.body,
        )}

      {/* Portal: Chart Type Menu / Mobile Bottom Sheet */}
      {typeMenuOpen &&
        createPortal(
          isMobile ? (
            <>
              <div
                className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px]"
                onClick={() => setTypeMenuOpen(false)}
              />
              <div
                ref={typeMenuRef}
                role="listbox"
                aria-label="Chart Type"
                className="fixed inset-x-0 bottom-0 z-[111] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe max-h-[80dvh] overflow-y-auto"
              >
                <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                    Chart Type
                  </div>
                  <button
                    type="button"
                    onClick={() => setTypeMenuOpen(false)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-hover"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-0.5">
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
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors ${
                          active ? 'bg-accent-soft text-accent' : 'text-fg hover:bg-surface-hover'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight">{t.label}</div>
                          <div className="text-[11px] text-fg-subtle leading-tight mt-0.5">{t.hint}</div>
                        </div>
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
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
            </div>
          ),
          document.body,
        )}

      {/* Portal: Compare Ticker Popover / Mobile Bottom Sheet */}
      {compareOpen &&
        createPortal(
          isMobile ? (
            <>
              <div
                className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px]"
                onClick={() => setCompareOpen(false)}
              />
              <div
                ref={cmpMenuRef}
                role="dialog"
                aria-modal="true"
                aria-label="Compare Symbol"
                className="fixed inset-x-0 bottom-0 z-[111] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
              >
                <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                    Compare Return (%)
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompareOpen(false)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-hover"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const s = compareInput.trim().toUpperCase();
                    if (s) onSetCompare(s);
                    setCompareInput('');
                    setCompareOpen(false);
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={compareInput}
                    onChange={(e) => setCompareInput(e.target.value)}
                    placeholder="Ticker (e.g. SPY)"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-surface-2 border border-border text-base font-mono text-fg outline-none focus:border-accent"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-accent text-white text-sm font-medium shrink-0"
                  >
                    Add
                  </button>
                </form>
                {onToggleCompareNormalized && (
                  <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between gap-2">
                    <span className="text-[11px] text-fg-subtle">Scale Mode</span>
                    <div className="inline-flex rounded-lg bg-surface-2 border border-border p-0.5">
                      <button
                        type="button"
                        onClick={() => { if (!compareNormalized) onToggleCompareNormalized(); }}
                        className={`px-2 py-1 rounded text-[11px] font-semibold ${compareNormalized ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'}`}
                      >
                        % Norm
                      </button>
                      <button
                        type="button"
                        onClick={() => { if (compareNormalized) onToggleCompareNormalized(); }}
                        className={`px-2 py-1 rounded text-[11px] font-semibold ${!compareNormalized ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'}`}
                      >
                        Dual $
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  {['SPY', 'QQQ', '^GSPC', 'IWM', 'BTC-USD'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        onSetCompare(s);
                        setCompareOpen(false);
                      }}
                      className="h-9 px-3 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-xs font-mono text-fg-muted hover:text-fg"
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
                      className="h-9 px-3 rounded-lg bg-bear/15 text-bear text-xs font-medium flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Clear
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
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
              {onToggleCompareNormalized && (
                <div className="mt-2 pt-2 border-t border-border flex items-center justify-between gap-2">
                  <span className="text-[10px] text-fg-subtle">Compare Mode</span>
                  <div className="inline-flex rounded-md bg-surface-2 border border-border p-0.5">
                    <button
                      type="button"
                      onClick={() => { if (!compareNormalized) onToggleCompareNormalized(); }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${compareNormalized ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'}`}
                    >
                      % Norm
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (compareNormalized) onToggleCompareNormalized(); }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${!compareNormalized ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'}`}
                    >
                      Dual $
                    </button>
                  </div>
                </div>
              )}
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
            </div>
          ),
          document.body,
        )}
    </>
  );

  // Mode 1: Phone / Very Narrow PC (< 640px) — single compact 46px row with dropdown sheets + More
  if (isPhone) {
    return (
      <div className="h-[46px] shrink-0 bg-surface border-b border-border z-20 flex items-center gap-1 pr-2">
        <HorizontalScrollStrip
          className="flex-1 min-w-0"
          contentClassName="flex items-center gap-1 pl-2 pr-1"
          ariaLabel="Chart toolbar"
        >
          <button
            type="button"
            onClick={() => {
              closeAll();
              setRangeMenuOpen(true);
            }}
            className="h-9 px-1.5 rounded-lg bg-accent-soft border border-accent/30 text-accent text-[11px] font-semibold flex items-center gap-0.5 shrink-0"
            title="Timeframe range"
          >
            <span>{currentRangeLabel}</span>
            <ChevronDown className="w-3 h-3 opacity-80" />
          </button>

          {intervalControl}

          <button
            ref={typeBtnRef}
            type="button"
            onClick={toggleTypeMenu}
            aria-haspopup="listbox"
            aria-expanded={typeMenuOpen}
            title="Switch chart type"
            className={`h-9 px-1.5 rounded-lg flex items-center gap-1 text-[11px] font-medium border transition-colors shrink-0 max-w-[104px] ${
              typeMenuOpen
                ? 'bg-surface-hover border-border-strong text-fg'
                : 'bg-surface-2 hover:bg-surface-hover border-border text-fg-muted hover:text-fg'
            }`}
          >
            <CandlestickChart className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{currentTypeLabel}</span>
            <ChevronDown className={`w-3 h-3 opacity-70 shrink-0 transition-transform ${typeMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenIndicators}
            className={`h-9 px-1.5 rounded-lg flex items-center gap-1 text-[11px] font-medium border transition-colors shrink-0 ${
              indicatorsHidden && activeIndicatorCount > 0
                ? 'bg-surface-2 border-border-strong text-fg-muted hover:text-fg hover:bg-surface-hover'
                : 'bg-accent-soft hover:bg-accent/20 border-accent/30 text-accent'
            }`}
          >
            <FunctionSquare className="w-3.5 h-3.5 shrink-0" />
            <span className="min-[420px]:hidden">Ind</span>
            <span className="hidden min-[420px]:inline">Indicators</span>
            {activeIndicatorCount > 0 && (
              <span
                className={`px-1.5 py-0 rounded-full text-[10px] font-mono tabular-nums ${
                  indicatorsHidden
                    ? 'bg-surface-hover text-fg-subtle'
                    : 'bg-accent text-white'
                }`}
              >
                {activeIndicatorCount}
              </span>
            )}
          </button>

          {onToggleDrawTools && (
            <button
              type="button"
              onClick={onToggleDrawTools}
              aria-pressed={drawToolsOpen}
              aria-label="Toggle drawing tools"
              className={`h-9 w-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
                drawActive
                  ? 'bg-accent text-white border-accent shadow-xs'
                  : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
              }`}
              title="Toggle drawing tools"
            >
              <PenTool className="w-3.5 h-3.5" />
            </button>
          )}
        </HorizontalScrollStrip>

        <button
          type="button"
          onClick={() => {
            closeAll();
            setMoreMenuOpen(true);
          }}
          aria-expanded={moreMenuOpen}
          aria-label="More chart tools"
          title="More chart tools"
          className={`relative h-9 w-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
            moreMenuOpen || hasActiveMoreTools
              ? 'bg-surface-hover border-border-strong text-fg'
              : 'bg-surface-2 border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
          {hasActiveMoreTools && (
            <span className="w-2 h-2 rounded-full bg-accent absolute top-1.5 right-1.5" />
          )}
        </button>
        {portals}
      </div>
    );
  }

  // Mode 2: Narrowed PC & Tablet (640px – 1179px) — adaptive 2-row toolbar
  if (!(isWideToolbar ?? isDesktop)) {
    return (
      <div className="bg-surface border-b border-border shrink-0 z-20">
        {/* Row 1: Timeframes (scrollable with chevrons/wheel) + pinned Interval */}
        <div className="h-[38px] px-2.5 flex items-center justify-between gap-2 border-b border-border/60">
          <HorizontalScrollStrip
            className="flex-1 min-w-0"
            contentClassName="flex items-center"
            ariaLabel="Timeframe ranges"
          >
            {rangePills(true)}
          </HorizontalScrollStrip>
          {intervalControl}
        </div>

        {/* Row 2: Chart Controls (all 1-click) + pinned Reset/Export */}
        <div className="h-[38px] px-2.5 flex items-center justify-between gap-2">
          <HorizontalScrollStrip
            className="flex-1 min-w-0"
            contentClassName="flex items-center gap-1.5"
            onScroll={repositionOpenMenus}
            ariaLabel="Chart tools"
          >
            {toolButtons}
          </HorizontalScrollStrip>
          <div className="pl-1.5 border-l border-border shrink-0">{utilityButtons}</div>
        </div>
        {portals}
      </div>
    );
  }

  // Mode 3: Wide Desktop (>= 1024px) — single 40px row (zero regression, scroll safety net)
  return (
    <div className="h-[40px] shrink-0 bg-surface border-b border-border z-20 flex items-center">
      <HorizontalScrollStrip
        className="w-full"
        contentClassName="flex items-center justify-between gap-2 px-3 min-w-full"
        onScroll={repositionOpenMenus}
        ariaLabel="Chart toolbar"
      >
        <div className="flex items-center gap-2 shrink-0">
          {rangePills(false)}
          {intervalControl}
          <div className="h-4 w-px bg-border mx-0.5" />
          {toolButtons}
        </div>
        {utilityButtons}
      </HorizontalScrollStrip>
      {portals}
    </div>
  );
}
