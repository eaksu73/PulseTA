import type { ActiveIndicator, ChartType, DivergenceSignal, PatternMatch } from '../types/market';

export interface LogicalViewRange {
  from: number;
  to: number;
}

export interface SignalInspectionTarget {
  kind: 'pattern' | 'divergence';
  id: string;
  label: string;
  subLabel?: string;
  direction: 'bullish' | 'bearish' | 'neutral';
  time: number;
  startTime?: number;
  pattern?: PatternMatch;
  divergence?: DivergenceSignal;
}

export interface SignalInspectionSnapshot {
  datasetKey: string;
  logicalRange: LogicalViewRange | null;
  fromMobileTab: 'chart' | 'summary' | 'signals' | 'stats' | 'company' | 'watchlist';
  fromTabletDrawerOpen: boolean;
  fromDrawerTab: 'summary' | 'signals' | 'stats' | 'company' | 'watchlist';
  signalsScrollTop: number;
}

export interface SignalInspectionState {
  snapshot: SignalInspectionSnapshot;
  target: SignalInspectionTarget;
}

export type ViewportCommand =
  | { seq: number; kind: 'focus'; time: number; startTime?: number }
  | { seq: number; kind: 'restore'; range: LogicalViewRange };

export interface ViewHistoryEntry {
  datasetKey: string;
  range: LogicalViewRange;
  label: string;
}

export interface IndicatorUndoSnapshot {
  label: string;
  indicators: ActiveIndicator[];
  indicatorsHidden: boolean;
  chartType: ChartType;
  priceScaleMode: 'linear' | 'log';
  showEvents: boolean;
}

export function isValidLogicalRange(range: LogicalViewRange | null | undefined): range is LogicalViewRange {
  return (
    range != null &&
    Number.isFinite(range.from) &&
    Number.isFinite(range.to) &&
    range.to > range.from
  );
}

export function shiftLogicalRange(
  range: LogicalViewRange | null,
  delta: number,
): LogicalViewRange | null {
  if (!range || !delta) return range;
  return { from: range.from + delta, to: range.to + delta };
}

export function pushViewHistory(
  stack: ViewHistoryEntry[],
  entry: ViewHistoryEntry,
  maxSize = 10,
): ViewHistoryEntry[] {
  if (!isValidLogicalRange(entry.range)) return stack;
  const top = stack[stack.length - 1];
  if (
    top &&
    top.datasetKey === entry.datasetKey &&
    Math.abs(top.range.from - entry.range.from) < 0.5 &&
    Math.abs(top.range.to - entry.range.to) < 0.5
  ) {
    return stack;
  }
  const next = [...stack, entry];
  return next.length > maxSize ? next.slice(next.length - maxSize) : next;
}

export function popViewHistory(
  stack: ViewHistoryEntry[],
  datasetKey: string,
): { entry: ViewHistoryEntry | null; nextStack: ViewHistoryEntry[] } {
  const matching = stack.filter((e) => e.datasetKey === datasetKey);
  if (matching.length === 0) {
    return { entry: null, nextStack: [] };
  }
  return {
    entry: matching[matching.length - 1],
    nextStack: matching.slice(0, -1),
  };
}

export function shiftViewHistory(
  stack: ViewHistoryEntry[],
  datasetKey: string,
  delta: number,
): ViewHistoryEntry[] {
  if (!delta || stack.length === 0) return stack;
  let changed = false;
  const next = stack.map((e) => {
    if (e.datasetKey !== datasetKey) return e;
    changed = true;
    return { ...e, range: { from: e.range.from + delta, to: e.range.to + delta } };
  });
  return changed ? next : stack;
}

export function enterSignalInspection(
  prev: SignalInspectionState | null,
  snapshot: SignalInspectionSnapshot,
  target: SignalInspectionTarget,
): SignalInspectionState {
  if (prev && prev.snapshot.datasetKey === snapshot.datasetKey) {
    return { snapshot: prev.snapshot, target };
  }
  return { snapshot, target };
}

export function computeFocusLogicalRange(
  bars: { time: number }[],
  target: { time: number; startTime?: number },
  isMobile: boolean,
): LogicalViewRange | null {
  if (!bars.length) return null;
  const findIdx = (t: number): number => {
    const idx = bars.findIndex((b) => b.time >= t);
    return idx >= 0 ? idx : bars.length - 1;
  };

  if (target.startTime != null && target.startTime < target.time) {
    const i1 = findIdx(target.startTime);
    const i2 = findIdx(target.time);
    const lo = Math.min(i1, i2);
    const hi = Math.max(i1, i2);
    const span = Math.max(10, hi - lo);
    const pad = Math.max(isMobile ? 8 : 12, Math.round(span * 0.45));
    return {
      from: Math.max(0, lo - pad),
      to: Math.min(bars.length - 1 + 4, hi + pad),
    };
  }

  const idx = findIdx(target.time);
  const span = isMobile ? 32 : 45;
  return {
    from: Math.max(0, idx - span / 2),
    to: Math.min(bars.length - 1 + 4, idx + span / 2),
  };
}

export function resolveVisiblePatterns(
  patterns: PatternMatch[],
  showPatterns: boolean,
  inspectedPattern: PatternMatch | null,
): PatternMatch[] {
  if (showPatterns) {
    const base = patterns.slice(-40);
    if (
      inspectedPattern &&
      !base.some((p) => p.time === inspectedPattern.time && p.name === inspectedPattern.name)
    ) {
      return [...base, inspectedPattern];
    }
    return base;
  }
  if (inspectedPattern) {
    return [inspectedPattern];
  }
  return [];
}

export interface PulsetaHistoryState {
  pulsetaNav: 'chart' | 'tab' | 'drawer' | 'inspect';
  depth: 0 | 1 | 2;
  tab?: 'summary' | 'signals' | 'stats' | 'company' | 'watchlist';
}

export type NavHistoryAction =
  | { type: 'none' }
  | { type: 'push'; state: PulsetaHistoryState }
  | { type: 'replace'; state: PulsetaHistoryState }
  | { type: 'pop'; steps: number };

export function computeTabHistoryAction(
  currentDepth: number,
  fromTab: 'chart' | 'summary' | 'signals' | 'stats' | 'company' | 'watchlist',
  toTab: 'chart' | 'summary' | 'signals' | 'stats' | 'company' | 'watchlist',
): NavHistoryAction {
  if (fromTab === toTab) return { type: 'none' };
  if (toTab === 'chart') {
    return currentDepth > 0 ? { type: 'pop', steps: currentDepth } : { type: 'none' };
  }
  if (currentDepth <= 0) {
    return { type: 'push', state: { pulsetaNav: 'tab', tab: toTab, depth: 1 } };
  }
  if (currentDepth === 1) {
    return { type: 'replace', state: { pulsetaNav: 'tab', tab: toTab, depth: 1 } };
  }
  return { type: 'pop', steps: currentDepth - 1 };
}

export function resolveVisibleDivergences(
  divergences: DivergenceSignal[],
  plotDivergencesOnChart: boolean,
  inspectedDivergence: DivergenceSignal | null,
): DivergenceSignal[] | undefined {
  if (plotDivergencesOnChart) {
    return divergences;
  }
  if (inspectedDivergence) {
    return [inspectedDivergence];
  }
  return undefined;
}
