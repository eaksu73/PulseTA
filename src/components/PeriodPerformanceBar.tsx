import { BarChart3, Minus, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { PeriodPerformance } from '../types/market';
import {
  currencySymbol,
  formatPercent,
  formatPrice,
  formatShortTime,
  formatSignedPrice,
  formatTimezoneAbbr,
  formatVolume,
} from '../utils/format';

interface PeriodPerformanceBarProps {
  performance: PeriodPerformance | null;
  hasSelection: boolean;
  currency: string;
  priceHint: number;
  intraday: boolean;
  timezone?: string;
  loading: boolean;
  rangeSelectMode: boolean;
  isMobile?: boolean;
  isTouch?: boolean;
  onClearSelection: () => void;
  onOpenStats: () => void;
}

export function PeriodPerformanceBar({
  performance,
  hasSelection,
  currency,
  priceHint,
  intraday,
  timezone,
  loading,
  rangeSelectMode,
  isMobile = false,
  isTouch = false,
  onClearSelection,
  onOpenStats,
}: PeriodPerformanceBarProps) {
  if (!performance) {
    if (!loading) return null;
    return (
      <div className="h-[34px] md:h-[36px] shrink-0 px-2.5 md:px-3 flex items-center gap-3 bg-surface/65 border-b border-border">
        <div className="h-5 w-24 rounded-md bg-surface-2 animate-pulse" />
        <div className="h-3.5 w-16 rounded bg-surface-2 animate-pulse" />
        <div className="h-3.5 w-36 rounded bg-surface-2 animate-pulse hidden sm:block" />
      </div>
    );
  }

  const isFlat = Math.abs(performance.changePct) < 0.005;
  const isUp = performance.changePct > 0;
  const curr = currencySymbol(currency);

  const pillClass = isFlat
    ? 'bg-surface-2 border-border-strong text-fg-muted'
    : isUp
      ? 'bg-bull/14 border-bull/35 text-bull'
      : 'bg-bear/14 border-bear/35 text-bear';

  const textTone = isFlat ? 'text-fg-muted' : isUp ? 'text-bull' : 'text-bear';
  const rangeBarFill = isFlat ? 'bg-fg-subtle' : isUp ? 'bg-bull' : 'bg-bear';
  const Icon = isFlat ? Minus : isUp ? TrendingUp : TrendingDown;

  return (
    <div className="h-[34px] md:h-[36px] shrink-0 px-2.5 md:px-3 flex items-center justify-between gap-2 border-b bg-surface/65 border-border select-none overflow-hidden">
      {/* Left: Prominent % Change for the pre-defined timeframe + Supporting Metrics */}
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Primary focal badge (Inter sans tabular-nums prevents dotted-zero 0 vs 8 misreads) */}
        <div
          className={`flex items-center gap-1.5 h-[24px] px-2 rounded-md border font-sans text-[13px] font-bold tabular-nums tracking-tight shrink-0 ${pillClass}`}
          title={`${performance.label} price change: ${formatSignedPrice(performance.change, Math.max(2, priceHint))} (${formatPercent(performance.changePct)})`}
        >
          <Icon className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
          <span>{formatPercent(performance.changePct)}</span>
          <span className="font-sans text-[10px] font-semibold uppercase tracking-wide opacity-80 border-l border-current/25 pl-1.5 ml-0.5">
            {performance.label}
          </span>
        </div>

        {/* Absolute price change */}
        <span className={`font-sans text-xs font-semibold tabular-nums shrink-0 ${textTone}`}>
          {formatSignedPrice(performance.change, Math.max(2, priceHint))}
        </span>

        {/* Date span */}
        <span className="hidden sm:flex items-center gap-1 text-[11px] text-fg-subtle font-sans tabular-nums shrink-0 whitespace-nowrap">
          <span>{formatShortTime(performance.startTime, intraday, timezone)}</span>
          <span className="opacity-60">→</span>
          <span>{formatShortTime(performance.endTime, intraday, timezone)}</span>
          {intraday && timezone && (
            <span className="text-[10px] opacity-75 ml-0.5">{formatTimezoneAbbr(timezone)}</span>
          )}
        </span>

        {/* Secondary metrics (progressively disclosed on wider viewports) */}
        <div className="hidden xl:flex items-center gap-3 border-l border-border pl-2.5 text-[10.5px] shrink-0">
          {/* Period Low–High with mini position bar */}
          <div className="flex items-center gap-1.5" title="Price position within selected range">
            <span className="font-sans font-medium text-fg-muted tabular-nums">
              {curr}
              {formatPrice(performance.low, priceHint)}
            </span>
            <div className="w-14 h-1.5 rounded-full bg-surface-2 border border-border overflow-hidden">
              <div
                className={`h-full rounded-full ${rangeBarFill}`}
                style={{ width: `${performance.rangePositionPct}%` }}
              />
            </div>
            <span className="font-sans font-medium text-fg-muted tabular-nums">
              {curr}
              {formatPrice(performance.high, priceHint)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-fg-subtle">Max DD</span>
            <span className="font-sans font-semibold text-bear tabular-nums">
              {formatPercent(performance.maxDrawdownPct, 2, false)}
            </span>
          </div>

          {performance.volatilityPct != null && (
            <div className="hidden 2xl:flex items-center gap-1">
              <span className="text-fg-subtle">Vol</span>
              <span className="font-sans font-medium text-fg-muted tabular-nums">
                {performance.volatilityPct.toFixed(1)}%
              </span>
            </div>
          )}

          <div className="hidden 2xl:flex items-center gap-1">
            <span className="text-fg-subtle">Avg Vol</span>
            <span className="font-sans font-medium text-fg-muted tabular-nums">
              {formatVolume(performance.avgVolume)}
            </span>
          </div>
        </div>
      </div>

      {/* Right: Context / Clear Range / Stats jump */}
      <div className="flex items-center gap-1.5 shrink-0">
        {hasSelection ? (
          <button
            type="button"
            onClick={onClearSelection}
            className="h-7 md:h-6 px-2.5 md:px-2 rounded-md flex items-center gap-1 bg-surface hover:bg-surface-hover border border-border-strong text-[10px] font-medium text-fg transition-colors whitespace-nowrap"
            title="Clear range selection on chart (Esc)"
          >
            <X className="w-3 h-3" />
            <span>Clear range</span>
          </button>
        ) : rangeSelectMode ? (
          <span className="text-[10px] text-accent font-medium mr-1 whitespace-nowrap">
            Drag on chart to select range…
          </span>
        ) : !isTouch ? (
          <span className="hidden lg:inline text-[10px] text-fg-subtle mr-1 whitespace-nowrap">
            <kbd className="font-mono px-1 py-0 rounded bg-surface-2 border border-border text-[9px]">Shift</kbd>
            +Drag to select
          </span>
        ) : null}

        {!isMobile && (
          <button
            type="button"
            onClick={onOpenStats}
            className="h-6 px-2 rounded-md flex items-center gap-1 text-[10px] font-medium text-fg-muted hover:text-fg hover:bg-surface-hover border border-transparent hover:border-border transition-colors"
            title="Open detailed statistics"
          >
            <BarChart3 className="w-3 h-3" />
            <span className="hidden sm:inline">Stats</span>
          </button>
        )}
      </div>
    </div>
  );
}
