import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Trash2, X } from 'lucide-react';
import type {
  ConfluenceZone,
  DivergenceSignal,
  FundamentalsPayload,
  MiniQuote,
  PatternMatch,
  PivotMethod,
  QuoteMeta,
  RiskStats,
  SignalAction,
  SqueezeReadiness,
  SupportResistanceLevel,
  TechnicalSummary,
} from '../types/market';
import { computePivotLevels } from '../ta/analysis';
import {
  FUNDAMENTALS_EDUCATION,
  SIGNALS_EDUCATION,
  STATS_EDUCATION,
  SUMMARY_SECTION_EDUCATION,
  getPatternEducation,
  getSRLevelEducation,
  getSummarySignalEducation,
  type EducationEntry,
} from '../ta/education';
import type { Bar } from '../types/market';
import { formatPercent, formatPrice, formatVolume } from '../utils/format';
import { lookupAnalystFirm } from '../data/analystDirectory';
import { CompanyPanel, type CompanySubTabId, type OpenFinancialsModalOptions } from './CompanyPanel';
import { formatRecommendationLabel } from './financialsHelpers';
import type { FinancialsModalTabId } from './FinancialsModal';
import { InfoTooltip } from './InfoTooltip';

export type AnalysisTabId = 'summary' | 'signals' | 'stats' | 'company' | 'watchlist';
export type DrawerTextSize = 'compact' | 'comfortable' | 'large';

const DEFAULT_DRAWER_WIDTH = 380;
const MIN_DRAWER_WIDTH = 320;
const MAX_DRAWER_WIDTH = 560;
const DRAWER_WIDTH_KEY = 'pulseta:drawerWidth';
const DRAWER_TEXT_SIZE_KEY = 'pulseta:drawerTextSize';

const TEXT_SIZE_OPTIONS: { id: DrawerTextSize; label: string; desc: string }[] = [
  { id: 'compact', label: 'Compact', desc: 'High density' },
  { id: 'comfortable', label: 'Comfortable', desc: 'Balanced (Default)' },
  { id: 'large', label: 'Large', desc: 'Easy reading' },
];

function clampDrawerWidth(w: number): number {
  const maxByViewport =
    typeof window !== 'undefined'
      ? Math.max(MIN_DRAWER_WIDTH, Math.floor(window.innerWidth * 0.48))
      : MAX_DRAWER_WIDTH;
  const max = Math.min(MAX_DRAWER_WIDTH, maxByViewport);
  return Math.round(Math.max(MIN_DRAWER_WIDTH, Math.min(max, w)));
}

function readStoredDrawerWidth(): number {
  try {
    const raw = localStorage.getItem(DRAWER_WIDTH_KEY);
    if (!raw) return clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
    const parsed = Number(JSON.parse(raw));
    if (!Number.isFinite(parsed)) return clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
    return clampDrawerWidth(parsed);
  } catch {
    return clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
  }
}

function readStoredTextSize(): DrawerTextSize {
  try {
    const raw = localStorage.getItem(DRAWER_TEXT_SIZE_KEY);
    if (!raw) return 'comfortable';
    const parsed = JSON.parse(raw);
    if (parsed === 'compact' || parsed === 'comfortable' || parsed === 'large') return parsed;
    return 'comfortable';
  } catch {
    return 'comfortable';
  }
}

function writeDrawerPref(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors in restricted file:// or private browsing contexts
  }
}

interface MtfEntry {
  tf: '15m' | '1h' | '1D' | '1W' | '1M';
  summary: TechnicalSummary | null;
}

interface AnalysisDrawerProps {
  open: boolean;
  mode?: 'docked' | 'overlay' | 'inline';
  isTouch?: boolean;
  drawerWidthOverride?: number | null;
  onDrawerWidthChange?: (width: number) => void;
  textSizeOverride?: DrawerTextSize | null;
  onTextSizeChange?: (size: DrawerTextSize) => void;
  activeTab?: AnalysisTabId;
  onTabChange?: (tab: AnalysisTabId) => void;
  companySubTab?: CompanySubTabId;
  onCompanySubTabChange?: (tab: CompanySubTabId) => void;
  quote: QuoteMeta | null;
  bars: Bar[];
  summary: TechnicalSummary | null;
  summaryBasis?: string;
  summaryTf?: 'daily' | 'weekly';
  onSummaryTfChange?: (tf: 'daily' | 'weekly') => void;
  mtfMatrix?: MtfEntry[];
  mtfLoading?: boolean;
  onLoadIntradayMtf?: () => void;
  activeTimeframeLabel?: string;
  patterns: PatternMatch[];
  srLevels: SupportResistanceLevel[];
  divergences?: DivergenceSignal[];
  squeezeReadiness?: SqueezeReadiness | null;
  confluenceZones?: ConfluenceZone[];
  plotDivergencesOnChart?: boolean;
  onTogglePlotDivergences?: () => void;
  stats: RiskStats | null;
  benchmarksLoading?: boolean;
  onLoadBenchmarks?: () => void;
  plotSrOnChart?: boolean;
  onTogglePlotSr?: () => void;
  plotPivotsOnChart?: PivotMethod | null;
  onTogglePlotPivots?: (method: PivotMethod) => void;
  plotAnalystTargetsOnChart?: boolean;
  onTogglePlotAnalystTargets?: () => void;
  fundamentals: FundamentalsPayload | null;
  fundamentalsLoading: boolean;
  fundamentalsError: string | null;
  isSampleSource?: boolean;
  watchlistQuotes: MiniQuote[];
  activeSymbol: string;
  onClose: () => void;
  onInspectPattern: (pattern: PatternMatch, scrollTop: number) => void;
  onInspectDivergence: (divergence: DivergenceSignal, scrollTop: number) => void;
  activeInspectedSignalId?: string | null;
  pinnedSignalIds?: Set<string>;
  restoreSignalsScroll?: { seq: number; top: number } | null;
  onSelectSymbol: (symbol: string) => void;
  onRemoveWatch: (symbol: string) => void;
  onRetryFundamentals: () => void;
  onLoadFundamentals?: () => void;
  onOpenAnalysts?: () => void;
  onOpenFinancialsModal: (initialTab?: FinancialsModalTabId, opts?: OpenFinancialsModalOptions) => void;
}

type TabId = AnalysisTabId;

function ratingColor(rating: TechnicalSummary['rating']): string {
  switch (rating) {
    case 'Strong Buy': return '#16a34a';
    case 'Buy': return '#22c55e';
    case 'Strong Sell': return '#dc2626';
    case 'Sell': return '#ef4444';
    default: return '#94a3b8';
  }
}

function ActionBadge({ action }: { action: SignalAction }) {
  const cls =
    action === 'Buy'
      ? 'bg-bull/15 text-bull'
      : action === 'Sell'
        ? 'bg-bear/15 text-bear'
        : 'bg-surface-2 text-fg-subtle';
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wide ${cls}`}>
      {action}
    </span>
  );
}

function RatingGauge({ score, rating }: { score: number; rating: TechnicalSummary['rating'] }) {
  // score in [-1, 1] -> angle from -90deg (left) to +90deg (right)
  const clamped = Math.max(-1, Math.min(1, score));
  const angleDeg = clamped * 80;
  const color = ratingColor(rating);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 112" className="w-[190px] h-[106px]">
        <defs>
          <linearGradient id="taGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="30%" stopColor="#f97316" />
            <stop offset="50%" stopColor="#64748b" />
            <stop offset="70%" stopColor="#4ade80" />
            <stop offset="100%" stopColor="#16a34a" />
          </linearGradient>
        </defs>
        <path
          d="M 20 96 A 80 80 0 0 1 180 96"
          fill="none"
          stroke="url(#taGaugeGrad)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <g transform={`translate(100 96) rotate(${angleDeg})`}>
          <line x1="0" y1="0" x2="0" y2="-66" stroke={color} strokeWidth="3" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6" fill={color} />
        </g>
      </svg>
      <div className="text-sm font-bold tracking-tight -mt-2" style={{ color }}>
        {rating}
      </div>
    </div>
  );
}

function MiniSparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(0.0001, max - min);
  const w = 52;
  const h = 18;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / span) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} className="shrink-0 overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? '#22c55e' : '#ef4444'}
        strokeWidth="1.5"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function AnalysisDrawer({
  open,
  mode = 'docked',
  isTouch = false,
  drawerWidthOverride = null,
  onDrawerWidthChange,
  textSizeOverride = null,
  onTextSizeChange,
  activeTab,
  onTabChange,
  companySubTab,
  onCompanySubTabChange,
  quote,
  bars,
  summary,
  summaryBasis = 'Daily · Stationary',
  summaryTf = 'daily',
  onSummaryTfChange,
  mtfMatrix = [],
  mtfLoading = false,
  onLoadIntradayMtf,
  activeTimeframeLabel,
  patterns,
  srLevels,
  divergences = [],
  squeezeReadiness = null,
  confluenceZones = [],
  plotDivergencesOnChart = false,
  onTogglePlotDivergences,
  stats,
  benchmarksLoading = false,
  onLoadBenchmarks,
  plotSrOnChart = false,
  onTogglePlotSr,
  plotPivotsOnChart = null,
  onTogglePlotPivots,
  plotAnalystTargetsOnChart = false,
  onTogglePlotAnalystTargets,
  fundamentals,
  fundamentalsLoading,
  fundamentalsError,
  isSampleSource = false,
  watchlistQuotes,
  activeSymbol,
  onClose,
  onInspectPattern,
  onInspectDivergence,
  activeInspectedSignalId = null,
  pinnedSignalIds,
  restoreSignalsScroll = null,
  onSelectSymbol,
  onRemoveWatch,
  onRetryFundamentals,
  onLoadFundamentals,
  onOpenAnalysts,
  onOpenFinancialsModal,
}: AnalysisDrawerProps) {
  const [internalTab, setInternalTab] = useState<TabId>('summary');
  const tab = activeTab ?? internalTab;
  const setTab = (next: TabId) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [pivotMethod, setPivotMethod] = useState<PivotMethod>('standard');
  const [signalFilter, setSignalFilter] = useState<'all' | 'oscillator' | 'ma'>('all');
  const [patternMinStars, setPatternMinStars] = useState<1 | 2 | 3>(1);
  const [showPatternKey, setShowPatternKey] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState<number>(readStoredDrawerWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [textSize, setTextSize] = useState<DrawerTextSize>(readStoredTextSize);

  // Sync workspace overrides when signed in
  useEffect(() => {
    if (drawerWidthOverride != null && Number.isFinite(drawerWidthOverride)) {
      setDrawerWidth(clampDrawerWidth(drawerWidthOverride));
    }
  }, [drawerWidthOverride]);

  useEffect(() => {
    if (textSizeOverride === 'compact' || textSizeOverride === 'comfortable' || textSizeOverride === 'large') {
      setTextSize(textSizeOverride);
    }
  }, [textSizeOverride]);
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);
  const [sizeMenuPos, setSizeMenuPos] = useState<{ top: number; left: number }>({ top: 48, left: 0 });
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const sizeBtnRef = useRef<HTMLButtonElement | null>(null);
  const sizeMenuRef = useRef<HTMLDivElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const lastRestoredScrollSeqRef = useRef<number>(0);

  // Restore Signals scroll position when returning from signal inspection on mobile/tablet
  useEffect(() => {
    if (!open || tab !== 'signals' || !restoreSignalsScroll) return;
    if (restoreSignalsScroll.seq === lastRestoredScrollSeqRef.current) return;
    lastRestoredScrollSeqRef.current = restoreSignalsScroll.seq;
    const raf = requestAnimationFrame(() => {
      if (bodyScrollRef.current) {
        bodyScrollRef.current.scrollTop = restoreSignalsScroll.top;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open, tab, restoreSignalsScroll]);

  // Re-clamp docked width when the browser window shrinks
  useEffect(() => {
    if (mode !== 'docked') return;
    const onResize = () => {
      setDrawerWidth((prev) => {
        const clamped = clampDrawerWidth(prev);
        return clamped === prev ? prev : clamped;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mode]);

  // Restore body cursor/selection on unmount if unmounted mid-drag
  useEffect(() => {
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, []);

  // Dismiss text-size popover on outside pointerdown, Escape, or resize
  useEffect(() => {
    if (!sizeMenuOpen) return;
    const updatePos = () => {
      const rect = sizeBtnRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuW = 192;
      setSizeMenuPos({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8)),
      });
    };
    updatePos();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (sizeBtnRef.current?.contains(target) || sizeMenuRef.current?.contains(target)) return;
      setSizeMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSizeMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', updatePos);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updatePos);
    };
  }, [sizeMenuOpen]);

  const handleSelectTextSize = (next: DrawerTextSize) => {
    setTextSize(next);
    if (onTextSizeChange) {
      onTextSizeChange(next);
    } else {
      writeDrawerPref(DRAWER_TEXT_SIZE_KEY, next);
    }
    setSizeMenuOpen(false);
  };

  const endDrag = (target: HTMLElement | null, pointerId: number | null) => {
    if (target && pointerId != null) {
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore if already released
      }
    }
    dragRef.current = null;
    setIsResizing(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    setDrawerWidth((cur) => {
      if (onDrawerWidthChange) {
        onDrawerWidthChange(cur);
      } else {
        writeDrawerPref(DRAWER_WIDTH_KEY, cur);
      }
      return cur;
    });
  };

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = { startX: e.clientX, startWidth: drawerWidth };
    setIsResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = clampDrawerWidth(drag.startWidth + (drag.startX - e.clientX));
    setDrawerWidth(next);
  };

  const handleResizePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    endDrag(e.currentTarget, e.pointerId);
  };

  const handleResizeDoubleClick = () => {
    const reset = clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
    setDrawerWidth(reset);
    writeDrawerPref(DRAWER_WIDTH_KEY, reset);
  };

  const handleResizeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setDrawerWidth((prev) => {
        const next = clampDrawerWidth(prev + 20);
        writeDrawerPref(DRAWER_WIDTH_KEY, next);
        return next;
      });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setDrawerWidth((prev) => {
        const next = clampDrawerWidth(prev - 20);
        writeDrawerPref(DRAWER_WIDTH_KEY, next);
        return next;
      });
    } else if (e.key === 'Home' || e.key === '0') {
      e.preventDefault();
      handleResizeDoubleClick();
    }
  };

  if (!open) return null;

  const atrUnitLabel = (() => {
    switch (stats?.interval) {
      case '1wk': return 'ATR (14W) %';
      case '1mo': return 'ATR (14M) %';
      case '1d': return 'ATR (14D) %';
      case '1h':
      case '60m': return 'ATR (14×1h) %';
      case '1m':
      case '5m':
      case '15m':
      case '30m':
      case '90m': return `ATR (14×${stats.interval}) %`;
      default: return 'ATR (14) %';
    }
  })();

  const touchFriendly = isTouch || mode === 'inline';
  const priceHint = quote?.priceHint ?? 2;
  const pivots = computePivotLevels(bars, pivotMethod);
  const instTypeUpper = (fundamentals?.profile.instrumentType || quote?.instrumentType || '').toUpperCase();
  const isEquityForSummary = !isSampleSource && instTypeUpper === 'EQUITY';
  const analystData = fundamentals?.analyst ?? null;
  const wsBuyCount = analystData ? analystData.strongBuy + analystData.buy : 0;
  const wsHoldCount = analystData ? analystData.hold : 0;
  const wsSellCount = analystData ? analystData.sell + analystData.strongSell : 0;
  const wsTotal = wsBuyCount + wsHoldCount + wsSellCount;
  const wsRec = formatRecommendationLabel(analystData?.recommendationKey ?? null);
  const wsUpside =
    analystData?.targetMean != null && quote?.price != null && quote.price > 0
      ? ((analystData.targetMean - quote.price) / quote.price) * 100
      : null;
  const topFirmChips = (analystData?.actions || [])
    .filter((a, i, arr) => {
      const k = (lookupAnalystFirm(a.firm)?.canonicalName || a.firm).toLowerCase();
      return arr.findIndex((x) => (lookupAnalystFirm(x.firm)?.canonicalName || x.firm).toLowerCase() === k) === i;
    })
    .slice(0, 3);

  const headerEl = mode !== 'inline' && (
    <div className="flex items-center justify-between gap-1 px-2 pt-2 pb-0 border-b border-border shrink-0">
      <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'summary', label: 'Summary' },
            { id: 'signals', label: 'Signals' },
            { id: 'stats', label: 'Stats' },
            { id: 'company', label: 'Info' },
            { id: 'watchlist', label: 'Watch' },
          ] as { id: TabId; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-2.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'border-accent text-accent'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-0.5 mb-1 shrink-0">
        <button
          ref={sizeBtnRef}
          type="button"
          onClick={() => {
            const rect = sizeBtnRef.current?.getBoundingClientRect();
            if (rect) {
              const menuW = 192;
              setSizeMenuPos({
                top: rect.bottom + 6,
                left: Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8)),
              });
            }
            setSizeMenuOpen((v) => !v);
          }}
          aria-haspopup="menu"
          aria-expanded={sizeMenuOpen}
          title={`Text size: ${TEXT_SIZE_OPTIONS.find((o) => o.id === textSize)?.label ?? textSize}`}
          className={`h-7 px-1.5 rounded-md text-[11px] font-semibold tracking-tight transition-colors ${
            sizeMenuOpen
              ? 'bg-accent-soft text-accent'
              : 'text-fg-subtle hover:text-fg hover:bg-surface-hover'
          }`}
        >
          Aa
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-surface-hover text-fg-subtle hover:text-fg"
          title="Close panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  const sizeMenuEl =
    mode !== 'inline' &&
    sizeMenuOpen &&
    createPortal(
      <div
        ref={sizeMenuRef}
        role="menu"
        aria-label="Analysis panel text size"
        style={{ top: sizeMenuPos.top, left: sizeMenuPos.left }}
        className="fixed z-[130] w-48 rounded-xl bg-surface border border-border-strong shadow-2xl p-1.5 space-y-0.5"
      >
        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
          Panel Text Size
        </div>
        {TEXT_SIZE_OPTIONS.map((opt) => {
          const active = textSize === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              onClick={() => handleSelectTextSize(opt.id)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                active ? 'bg-accent-soft text-accent' : 'text-fg hover:bg-surface-hover'
              }`}
            >
              <div>
                <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                <div className={`text-[10px] leading-tight mt-0.5 ${active ? 'text-accent/80' : 'text-fg-subtle'}`}>
                  {opt.desc}
                </div>
              </div>
              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>
          );
        })}
      </div>,
      document.body,
    );

  const bodyEl = (
      <div
        ref={bodyScrollRef}
        className="analysis-drawer-body flex-1 overflow-y-auto p-3.5 space-y-4"
        data-text-size={mode === 'inline' ? undefined : textSize}
      >
        {tab === 'summary' && (
          <>
            {summary ? (
              <>
                <div className="rounded-xl bg-surface-2/60 border border-border p-3 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-2 mb-0.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                      <span>Technical Consensus</span>
                      <InfoTooltip entry={SUMMARY_SECTION_EDUCATION.technicalConsensus} trigger="icon" placement="left" />
                    </div>
                    {onSummaryTfChange && (
                      <div className="inline-flex rounded-md bg-surface border border-border p-0.5 shrink-0">
                        {(['daily', 'weekly'] as const).map((tf) => (
                          <button
                            key={tf}
                            type="button"
                            onClick={() => onSummaryTfChange(tf)}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold capitalize transition-colors ${
                              summaryTf === tf ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                            }`}
                          >
                            {tf === 'daily' ? '1D' : '1W'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="text-[9px] text-fg-subtle/80 mb-1 self-start">{summaryBasis}</div>
                  <RatingGauge score={summary.score} rating={summary.rating} />
                  <div className="grid grid-cols-3 gap-4 w-full mt-2 pt-2 border-t border-border text-center">
                    <div>
                      <div className="text-xs font-mono font-semibold text-bear">{summary.sellCount}</div>
                      <div className="text-[10px] text-fg-subtle">Sell</div>
                    </div>
                    <div>
                      <div className="text-xs font-mono font-semibold text-fg-muted">{summary.neutralCount}</div>
                      <div className="text-[10px] text-fg-subtle">Neutral</div>
                    </div>
                    <div>
                      <div className="text-xs font-mono font-semibold text-bull">{summary.buyCount}</div>
                      <div className="text-[10px] text-fg-subtle">Buy</div>
                    </div>
                  </div>
                </div>

                {/* Multi-Timeframe Consensus Matrix */}
                {mtfMatrix.length > 0 && (
                  <div className="rounded-xl bg-surface-2/60 border border-border p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                        Multi-TF Matrix
                      </span>
                      {onLoadIntradayMtf &&
                        mtfMatrix.some((m) => (m.tf === '15m' || m.tf === '1h') && !m.summary) && (
                          <button
                            type="button"
                            onClick={onLoadIntradayMtf}
                            disabled={mtfLoading}
                            className="text-[9.5px] font-semibold text-accent hover:underline disabled:opacity-50"
                          >
                            {mtfLoading ? 'Loading…' : 'Load 15m/1h'}
                          </button>
                        )}
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {mtfMatrix.map((m) => {
                        const r = m.summary?.rating;
                        const shortLabel =
                          r === 'Strong Buy'
                            ? 'S.Buy'
                            : r === 'Strong Sell'
                              ? 'S.Sell'
                              : r ?? '—';
                        const col = r ? ratingColor(r) : '#94a3b8';
                        return (
                          <div
                            key={m.tf}
                            className="rounded-lg bg-surface/80 border border-border px-1 py-1.5 text-center min-w-0"
                          >
                            <div className="text-[9px] font-mono font-semibold text-fg-subtle">
                              {m.tf}
                            </div>
                            <div
                              className="text-[9.5px] font-bold leading-tight mt-0.5 truncate"
                              style={{ color: col }}
                            >
                              {mtfLoading && (m.tf === '15m' || m.tf === '1h') && !m.summary
                                ? '…'
                                : shortLabel}
                            </div>
                            {m.summary && (
                              <div className="text-[8px] font-mono text-fg-subtle mt-0.5 tabular-nums">
                                <span className="text-bull">{m.summary.buyCount}</span>/
                                {m.summary.neutralCount}/
                                <span className="text-bear">{m.summary.sellCount}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Setup Pulse (Squeeze / Divergences shortcut) */}
                {(squeezeReadiness?.squeezeActive ||
                  squeezeReadiness?.status === 'squeeze-firing' ||
                  divergences.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setTab('signals')}
                    className="w-full rounded-xl bg-surface-2/60 hover:bg-surface-hover border border-border px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-fg-subtle">
                        Setup
                      </span>
                      {(squeezeReadiness?.squeezeActive || squeezeReadiness?.status === 'squeeze-firing') && (
                        <span
                          className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                            squeezeReadiness.status === 'squeeze-firing'
                              ? squeezeReadiness.firedDirection === 'up'
                                ? 'bg-bull/15 text-bull'
                                : 'bg-bear/15 text-bear'
                              : 'bg-warn/15 text-warn'
                          }`}
                        >
                          {squeezeReadiness.label}
                        </span>
                      )}
                      {divergences.length > 0 && (
                        <span
                          className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                            divergences[0].direction === 'bullish'
                              ? 'bg-bull/15 text-bull'
                              : 'bg-bear/15 text-bear'
                          }`}
                        >
                          {divergences.length} Div ({divergences[0].indicator})
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-semibold text-accent shrink-0">Signals →</span>
                  </button>
                )}

                {/* Wall Street Analyst Sentiment Comparison (equities only) */}
                {isEquityForSummary && (
                  <div className="rounded-xl bg-surface-2/60 border border-border p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                        Wall Street Sentiment
                      </span>
                      {analystData && (wsTotal > 0 || analystData.recommendationKey) ? (
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${wsRec.cls}`}>
                          {wsRec.label}
                        </span>
                      ) : analystData?.research?.valuation ? (
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            analystData.research.valuation.description.toLowerCase().includes('undervalued')
                              ? 'bg-bull/15 text-bull'
                              : analystData.research.valuation.description.toLowerCase().includes('overvalued')
                                ? 'bg-bear/15 text-bear'
                                : 'bg-surface border border-border text-fg-muted'
                          }`}
                        >
                          {analystData.research.valuation.description}
                        </span>
                      ) : null}
                    </div>

                    {fundamentalsLoading && !fundamentals ? (
                      <div className="text-[10px] text-fg-subtle py-1 animate-pulse">
                        Loading Wall Street sentiment…
                      </div>
                    ) : analystData && (wsTotal > 0 || analystData.targetMean != null) ? (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="font-mono tabular-nums text-fg-muted">
                            {wsTotal > 0 && (
                              <>
                                <span className="text-bull font-semibold">{wsBuyCount}B</span>
                                {' / '}
                                <span>{wsHoldCount}H</span>
                                {' / '}
                                <span className="text-bear font-semibold">{wsSellCount}S</span>
                              </>
                            )}
                            {analystData.recommendationMean != null && (
                              <span className="text-fg-subtle text-[10px] ml-1.5">
                                ({analystData.recommendationMean.toFixed(2)}/5)
                              </span>
                            )}
                          </div>
                          {analystData.targetMean != null && (
                            <div className="font-mono tabular-nums text-[10px] shrink-0">
                              <span className="text-fg font-semibold">
                                Tgt {formatPrice(analystData.targetMean, 2)}
                              </span>
                              {wsUpside != null && (
                                <span className={`ml-1.5 font-semibold ${wsUpside >= 0 ? 'text-bull' : 'text-bear'}`}>
                                  {formatPercent(wsUpside, 1)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {topFirmChips.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {topFirmChips.map((fc) => {
                              const firmName = lookupAnalystFirm(fc.firm)?.canonicalName || fc.firm;
                              const chipCls =
                                fc.sentiment === 'buy'
                                  ? 'bg-bull/10 text-bull border-bull/25'
                                  : fc.sentiment === 'sell'
                                    ? 'bg-bear/10 text-bear border-bear/25'
                                    : 'bg-surface text-fg-muted border-border';
                              return (
                                <span
                                  key={`${fc.firm}-${fc.date}`}
                                  className={`text-[9px] font-medium px-1.5 py-0.5 rounded border truncate max-w-full ${chipCls}`}
                                  title={`${firmName}: ${fc.toGrade || fc.fromGrade || ''}`}
                                >
                                  {firmName} · {fc.toGrade || fc.sentiment}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {analystData.research?.valuation && (
                          <div className="text-[9px] text-fg-subtle">
                            {analystData.research.valuation.provider}:{' '}
                            <span
                              className={
                                analystData.research.valuation.description.toLowerCase().includes('undervalued')
                                  ? 'text-bull font-semibold'
                                  : analystData.research.valuation.description.toLowerCase().includes('overvalued')
                                    ? 'text-bear font-semibold'
                                    : 'text-fg-muted font-medium'
                              }
                            >
                              {analystData.research.valuation.description}
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={onOpenAnalysts}
                          className="w-full py-1 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent transition-colors"
                        >
                          Full Analyst View →
                        </button>
                      </>
                    ) : analystData?.research?.valuation ? (
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-fg-subtle">
                          {analystData.research.valuation.provider} valuation
                        </span>
                        <button
                          type="button"
                          onClick={onOpenAnalysts}
                          className="font-semibold text-accent hover:underline"
                        >
                          Analyst Links →
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={onLoadFundamentals ?? onOpenAnalysts}
                        className="w-full py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent transition-colors"
                      >
                        Load &amp; Compare Wall Street →
                      </button>
                    )}
                  </div>
                )}

                {/* Group pills */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-surface-2/50 border border-border p-2.5 text-center">
                    <div className="inline-flex items-center justify-center gap-1 text-[10px] text-fg-subtle">
                      <span>Oscillators</span>
                      <InfoTooltip entry={SUMMARY_SECTION_EDUCATION.oscillatorsGroup} trigger="icon" placement="left" />
                    </div>
                    <div
                      className="text-xs font-bold mt-0.5"
                      style={{ color: ratingColor(summary.oscillators.rating) }}
                    >
                      {summary.oscillators.rating}
                    </div>
                    <div className="text-[10px] font-mono text-fg-subtle mt-1">
                      <span className="text-bear">{summary.oscillators.sell}</span> /{' '}
                      {summary.oscillators.neutral} /{' '}
                      <span className="text-bull">{summary.oscillators.buy}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-2/50 border border-border p-2.5 text-center">
                    <div className="inline-flex items-center justify-center gap-1 text-[10px] text-fg-subtle">
                      <span>Moving Avgs</span>
                      <InfoTooltip entry={SUMMARY_SECTION_EDUCATION.movingAveragesGroup} trigger="icon" placement="left" />
                    </div>
                    <div
                      className="text-xs font-bold mt-0.5"
                      style={{ color: ratingColor(summary.movingAverages.rating) }}
                    >
                      {summary.movingAverages.rating}
                    </div>
                    <div className="text-[10px] font-mono text-fg-subtle mt-1">
                      <span className="text-bear">{summary.movingAverages.sell}</span> /{' '}
                      {summary.movingAverages.neutral} /{' '}
                      <span className="text-bull">{summary.movingAverages.buy}</span>
                    </div>
                  </div>
                </div>

                {/* Filter + Signal Table */}
                <div>
                  <div className="flex items-center gap-1 mb-2">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'oscillator', label: 'Oscillators' },
                        { id: 'ma', label: 'MAs' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSignalFilter(f.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                          signalFilter === f.id
                            ? 'bg-accent-soft text-accent'
                            : 'text-fg-subtle hover:text-fg hover:bg-surface-hover'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                    {[
                      ...(signalFilter !== 'ma' ? summary.oscillators.items : []),
                      ...(signalFilter !== 'oscillator' ? summary.movingAverages.items : []),
                    ].map((it) => (
                      <div
                        key={it.name}
                        title={it.tooltipNote}
                        className="group flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] bg-surface hover:bg-surface-2/60"
                      >
                        <InfoTooltip
                          entry={
                            it.tooltipNote
                              ? {
                                  ...getSummarySignalEducation(it),
                                  signalRule: it.tooltipNote,
                                }
                              : getSummarySignalEducation(it)
                          }
                          trigger="label"
                          placement="left"
                          className="text-fg-muted shrink-0"
                        >
                          {it.name}
                        </InfoTooltip>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div className="text-right leading-tight">
                            <div className="font-mono tabular-nums text-fg inline-flex items-center gap-1">
                              <span>{it.displayValue}</span>
                              {it.slope && (
                                <span
                                  title={
                                    it.slope === 'up'
                                      ? 'Rising slope'
                                      : it.slope === 'down'
                                        ? 'Falling slope'
                                        : 'Flat slope'
                                  }
                                  className={`text-[10px] font-bold ${
                                    it.slope === 'up'
                                      ? 'text-bull'
                                      : it.slope === 'down'
                                        ? 'text-bear'
                                        : 'text-fg-subtle'
                                  }`}
                                >
                                  {it.slope === 'up' ? '↗' : it.slope === 'down' ? '↘' : '→'}
                                </span>
                              )}
                            </div>
                            {it.subText && (
                              <div className="text-[9px] font-mono tabular-nums text-fg-subtle">
                                {it.subText}
                              </div>
                            )}
                          </div>
                          <ActionBadge action={it.action} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-fg-subtle text-center py-8">
                Need at least 20 bars to compute consensus ratings.
              </div>
            )}
          </>
        )}

        {tab === 'signals' && (
          <>
            {/* Breakout / Squeeze Readiness */}
            {squeezeReadiness && (
              <div className="rounded-xl bg-surface-2/60 border border-border p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    <span>Squeeze Readiness</span>
                    <InfoTooltip entry={FUNDAMENTALS_EDUCATION.squeezeReadiness} trigger="icon" placement="left" />
                  </span>
                  <span
                    className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                      squeezeReadiness.status === 'squeeze-firing'
                        ? squeezeReadiness.firedDirection === 'up'
                          ? 'bg-bull/15 text-bull'
                          : 'bg-bear/15 text-bear'
                        : squeezeReadiness.status === 'squeeze-active'
                          ? 'bg-warn/15 text-warn'
                          : squeezeReadiness.status === 'coiling'
                            ? 'bg-accent-soft text-accent'
                            : 'bg-surface border border-border text-fg-muted'
                    }`}
                  >
                    {squeezeReadiness.label}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg bg-surface/70 border border-border px-1.5 py-1">
                    <div className="text-[8.5px] text-fg-subtle">BB %B</div>
                    <div className="text-[11px] font-mono font-semibold tabular-nums text-fg">
                      {squeezeReadiness.percentB != null ? squeezeReadiness.percentB.toFixed(2) : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface/70 border border-border px-1.5 py-1">
                    <div className="text-[8.5px] text-fg-subtle">BW Pctile</div>
                    <div className="text-[11px] font-mono font-semibold tabular-nums text-fg">
                      {squeezeReadiness.bandWidthPercentile != null
                        ? `${squeezeReadiness.bandWidthPercentile}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface/70 border border-border px-1.5 py-1">
                    <div className="text-[8.5px] text-fg-subtle">ADX (14)</div>
                    <div className="text-[11px] font-mono font-semibold tabular-nums text-fg">
                      {squeezeReadiness.adx != null ? squeezeReadiness.adx.toFixed(1) : '—'}
                    </div>
                  </div>
                </div>
                {squeezeReadiness.bandWidthPercentile != null && (
                  <div className="h-1.5 rounded-full bg-surface border border-border overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        squeezeReadiness.bandWidthPercentile <= 25
                          ? 'bg-warn'
                          : squeezeReadiness.bandWidthPercentile >= 75
                            ? 'bg-bear'
                            : 'bg-accent'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, squeezeReadiness.bandWidthPercentile))}%` }}
                    />
                  </div>
                )}
                {(squeezeReadiness.distToResPct != null || squeezeReadiness.distToSupPct != null) && (
                  <div className="flex items-center justify-between text-[9.5px] font-mono text-fg-subtle">
                    <span className="text-bear">
                      {squeezeReadiness.distToResPct != null
                        ? `↑ RES +${squeezeReadiness.distToResPct.toFixed(1)}%`
                        : 'No RES above'}
                    </span>
                    <span className="text-bull">
                      {squeezeReadiness.distToSupPct != null
                        ? `↓ SUP -${squeezeReadiness.distToSupPct.toFixed(1)}%`
                        : 'No SUP below'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Auto-Detected Divergences */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <span>Divergences ({divergences.length})</span>
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.divergences} trigger="icon" placement="left" />
                </span>
                {onTogglePlotDivergences && divergences.length > 0 && (
                  <button
                    type="button"
                    onClick={onTogglePlotDivergences}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 transition-colors ${
                      plotDivergencesOnChart
                        ? 'bg-accent-soft border-accent/40 text-accent'
                        : 'bg-surface-2 border-border text-fg-subtle hover:text-fg'
                    }`}
                  >
                    {plotDivergencesOnChart ? 'Plotted ✓' : 'Plot'}
                  </button>
                )}
              </div>
              {divergences.length === 0 ? (
                <div className="text-[11px] text-fg-subtle py-1">
                  No recent RSI, OBV, or MACD divergences detected.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {divergences.map((d) => {
                    const isBull = d.direction === 'bullish';
                    const isActive = activeInspectedSignalId === `div_${d.id}`;
                    const isPinned = Boolean(pinnedSignalIds?.has(`div_${d.id}`));
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onInspectDivergence(d, bodyScrollRef.current?.scrollTop ?? 0)}
                        className={`w-full text-left rounded-lg border px-2.5 py-1.5 transition-colors ${
                          isActive
                            ? 'bg-accent-soft/40 border-accent/60'
                            : isPinned
                              ? 'bg-accent-soft/20 border-accent/35 hover:bg-surface-hover'
                              : 'bg-surface-2/50 hover:bg-surface-hover border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                isBull ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                              }`}
                            >
                              {d.indicator} {isBull ? 'Bull' : 'Bear'}
                            </span>
                            <span className="text-[9px] font-medium text-fg-subtle capitalize">
                              {d.kind}
                            </span>
                            {isPinned && (
                              <span className="text-[8.5px] font-semibold px-1 py-0 rounded bg-accent-soft text-accent">
                                Pinned
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] font-mono text-fg-subtle">
                            {new Date(d.endTime * 1000).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                        <div className="text-[10px] text-fg-muted mt-0.5 leading-snug">{d.summary}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Confluence Zones */}
            {confluenceZones.length > 0 && (
              <div>
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                  <span>Confluence Zones</span>
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.confluenceZones} trigger="icon" placement="left" />
                </div>
                <div className="space-y-1.5">
                  {confluenceZones.map((cz) => (
                    <div
                      key={cz.id}
                      className="rounded-lg bg-surface-2/50 border border-border px-2.5 py-1.5 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono font-semibold text-fg tabular-nums">
                          {formatPrice(cz.midPrice, priceHint)}
                        </span>
                        <span
                          className={`text-[9.5px] font-mono font-semibold ${
                            cz.side === 'at'
                              ? 'text-warn'
                              : cz.side === 'above'
                                ? 'text-bear'
                                : 'text-bull'
                          }`}
                        >
                          {cz.distancePct >= 0 ? '+' : ''}
                          {cz.distancePct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {cz.sources.map((src) => (
                          <span
                            key={src}
                            className="text-[9px] font-mono px-1 py-0 rounded bg-surface border border-border text-fg-muted"
                          >
                            {src}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Key Support & Resistance */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle min-w-0">
                  <span className="truncate">Support &amp; Resistance</span>
                  <InfoTooltip entry={SIGNALS_EDUCATION.supportResistance} trigger="icon" placement="left" />
                  {activeTimeframeLabel && (
                    <span className="px-1 py-0 rounded bg-surface-2 border border-border text-[8.5px] font-mono text-fg-muted shrink-0">
                      {activeTimeframeLabel}
                    </span>
                  )}
                </div>
                {onTogglePlotSr && srLevels.length > 0 && (
                  <button
                    type="button"
                    onClick={onTogglePlotSr}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 transition-colors ${
                      plotSrOnChart
                        ? 'bg-accent-soft border-accent/40 text-accent'
                        : 'bg-surface-2 border-border text-fg-subtle hover:text-fg'
                    }`}
                  >
                    {plotSrOnChart ? 'Plotted ✓' : 'Plot'}
                  </button>
                )}
              </div>
              {srLevels.length === 0 ? (
                <div className="text-[11px] text-fg-subtle py-2">No clustered swing levels detected in this range.</div>
              ) : (
                <div className="space-y-1">
                  {srLevels.map((lvl, idx) => (
                    <div
                      key={`${lvl.type}-${idx}`}
                      className="group flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-surface-2/50 border border-border text-[11px]"
                    >
                      <InfoTooltip
                        entry={getSRLevelEducation(lvl)}
                        trigger="label"
                        placement="left"
                        className={`text-[10px] font-semibold uppercase ${
                          lvl.type === 'resistance' ? 'text-bear' : 'text-bull'
                        }`}
                      >
                        {lvl.type === 'resistance' ? 'Res' : 'Sup'} · {lvl.touches}x
                      </InfoTooltip>
                      <span className="font-mono font-semibold tabular-nums text-fg">
                        {formatPrice(lvl.price, priceHint)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pivot Points Table */}
            <div>
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle min-w-0">
                  <span>Pivot Points</span>
                  <InfoTooltip entry={SIGNALS_EDUCATION.pivotPoints(pivotMethod)} trigger="icon" placement="left" />
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {onTogglePlotPivots && pivots && (
                    <button
                      type="button"
                      onClick={() => onTogglePlotPivots(pivotMethod)}
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold transition-colors ${
                        plotPivotsOnChart === pivotMethod
                          ? 'bg-accent-soft border-accent/40 text-accent'
                          : 'bg-surface-2 border-border text-fg-subtle hover:text-fg'
                      }`}
                    >
                      {plotPivotsOnChart === pivotMethod ? 'Plotted ✓' : 'Plot'}
                    </button>
                  )}
                  <select
                    value={pivotMethod}
                    onChange={(e) => setPivotMethod(e.target.value as PivotMethod)}
                    className="h-9 md:h-6 px-2 md:px-1.5 rounded bg-surface-2 border border-border text-base md:text-[10px] text-fg outline-none"
                  >
                    <option value="standard" className="bg-surface">Standard</option>
                    <option value="fibonacci" className="bg-surface">Fibonacci</option>
                    <option value="camarilla" className="bg-surface">Camarilla</option>
                    <option value="woodie" className="bg-surface">Woodie</option>
                  </select>
                </div>
              </div>
              {pivots && (
                <div className="rounded-xl border border-border divide-y divide-border overflow-hidden text-[11px]">
                  {[...pivots.resistances].reverse().map((r) => (
                    <div key={r.label} className="flex justify-between px-2.5 py-1.5">
                      <span className="text-bear font-mono">{r.label}</span>
                      <span className="font-mono tabular-nums text-fg">{formatPrice(r.value, priceHint)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between px-2.5 py-1.5 bg-warn/10">
                    <span className="text-warn font-mono font-semibold">Pivot</span>
                    <span className="font-mono font-semibold tabular-nums text-warn">
                      {formatPrice(pivots.pivot, priceHint)}
                    </span>
                  </div>
                  {pivots.supports.map((s) => (
                    <div key={s.label} className="flex justify-between px-2.5 py-1.5">
                      <span className="text-bull font-mono">{s.label}</span>
                      <span className={`font-mono tabular-nums ${s.value != null ? 'text-fg' : 'text-fg-subtle'}`}>
                        {s.value != null ? formatPrice(s.value, priceHint) : 'N/A'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Candlestick Patterns */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle min-w-0">
                  <span className="truncate">Patterns ({patterns.filter((p) => p.reliability >= patternMinStars).length})</span>
                  <InfoTooltip entry={SIGNALS_EDUCATION.candlestickPatterns} trigger="icon" placement="left" />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <div className="inline-flex rounded bg-surface-2 border border-border p-0.5">
                    {([
                      { v: 1 as const, label: 'All' },
                      { v: 2 as const, label: '★2+' },
                      { v: 3 as const, label: '★3' },
                    ]).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => setPatternMinStars(opt.v)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                          patternMinStars === opt.v ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPatternKey((v) => !v)}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                      showPatternKey
                        ? 'bg-accent-soft border-accent/40 text-accent'
                        : 'bg-surface-2 border-border text-fg-subtle hover:text-fg'
                    }`}
                  >
                    Key
                  </button>
                </div>
              </div>
              {showPatternKey && (
                <div className="mb-2 rounded-lg bg-surface-2/60 border border-border px-2 py-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px] text-fg-muted font-mono">
                  <span>MS: Morning Star</span>
                  <span>ES: Evening Star</span>
                  <span>BE: Bull Engulfing</span>
                  <span>SE: Bear Engulfing</span>
                  <span>3WS: 3 White Soldiers</span>
                  <span>3BC: 3 Black Crows</span>
                  <span>HAM: Hammer</span>
                  <span>SS: Shooting Star</span>
                  <span>DOJI: Doji</span>
                  <span>HAR: Harami</span>
                </div>
              )}
              {patterns.filter((p) => p.reliability >= patternMinStars).length === 0 ? (
                <div className="text-[11px] text-fg-subtle py-2">No classic patterns match this filter.</div>
              ) : (
                <div className="space-y-1.5">
                  {[...patterns]
                    .filter((p) => p.reliability >= patternMinStars)
                    .reverse()
                    .slice(0, 12)
                    .map((p, idx) => {
                      const isActive = activeInspectedSignalId === `pat_${p.time}_${p.name}`;
                      const isPinned = Boolean(pinnedSignalIds?.has(`pat_${p.time}_${p.name}`));
                      return (
                      <div
                        key={`${p.time}-${p.name}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onInspectPattern(p, bodyScrollRef.current?.scrollTop ?? 0)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onInspectPattern(p, bodyScrollRef.current?.scrollTop ?? 0);
                          }
                        }}
                        className={`group w-full text-left px-2.5 ${touchFriendly ? 'py-2.5' : 'py-2'} rounded-lg border transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent/60 ${
                          isActive
                            ? 'bg-accent-soft/40 border-accent/60'
                            : isPinned
                              ? 'bg-accent-soft/20 border-accent/35 hover:bg-surface-hover'
                              : 'bg-surface-2/50 hover:bg-surface-hover border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] font-semibold text-fg truncate">{p.name}</span>
                            {isPinned && (
                              <span className="text-[8.5px] font-semibold px-1 py-0 rounded bg-accent-soft text-accent shrink-0">
                                Pinned
                              </span>
                            )}
                            <InfoTooltip
                              entry={getPatternEducation(p)}
                              trigger="icon"
                              iconVisibility="group-hover"
                              placement="left"
                            />
                          </div>
                          <span
                            className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                              p.direction === 'bullish'
                                ? 'bg-bull/15 text-bull'
                                : p.direction === 'bearish'
                                  ? 'bg-bear/15 text-bear'
                                  : 'bg-warn/15 text-warn'
                            }`}
                          >
                            {p.direction}
                          </span>
                        </div>
                        <div className="text-[10px] text-fg-subtle mt-0.5 flex justify-between">
                          <span>{new Date(p.time * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })}</span>
                          <span className="font-mono">★{p.reliability}</span>
                        </div>
                      </div>
                      );
                    })}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'stats' && stats && (
          <div className="space-y-3">
            {/* 52-Week Range Bar */}
            {quote?.fiftyTwoWeekLow != null && quote?.fiftyTwoWeekHigh != null && stats.rangePosition52W != null && (
              <div className="group rounded-xl bg-surface-2/60 border border-border p-3">
                <div className="flex justify-between text-[10px] text-fg-subtle mb-1.5">
                  <InfoTooltip entry={STATS_EDUCATION.range52W} trigger="label" placement="left">
                    52-Week Range
                  </InfoTooltip>
                  <span className="font-mono text-fg-muted">{stats.rangePosition52W.toFixed(0)}%</span>
                </div>
                <div className="relative h-2 rounded-full bg-surface overflow-hidden border border-border">
                  <div
                    className="h-full bg-accent rounded-full"
                    style={{ width: `${stats.rangePosition52W}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-fg-muted mt-1.5 tabular-nums">
                  <span>{formatPrice(quote.fiftyTwoWeekLow, priceHint)}</span>
                  <span>{formatPrice(quote.fiftyTwoWeekHigh, priceHint)}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <StatCard
                label="Period Return"
                value={formatPercent(stats.periodReturnPct)}
                tone={stats.periodReturnPct >= 0 ? 'bull' : 'bear'}
              />
              <StatCard
                label="Ann. Return"
                value={formatPercent(stats.annualizedReturnPct)}
                tone={stats.annualizedReturnPct >= 0 ? 'bull' : 'bear'}
              />
              <StatCard label="Ann. Volatility" value={`${stats.annualizedVolPct.toFixed(1)}%`} />
              <StatCard
                label="Max Drawdown"
                value={formatPercent(stats.maxDrawdownPct)}
                tone="bear"
              />
              <StatCard
                label="Sharpe (Rf 4%)"
                value={stats.sharpeRatio.toFixed(2)}
                tone={stats.sharpeRatio >= 1 ? 'bull' : stats.sharpeRatio < 0 ? 'bear' : 'neutral'}
              />
              <StatCard
                label="Sortino (Rf 4%)"
                value={stats.sortinoRatio.toFixed(2)}
                tone={stats.sortinoRatio >= 1.5 ? 'bull' : stats.sortinoRatio < 0 ? 'bear' : 'neutral'}
              />
              <StatCard
                label="Calmar Ratio"
                value={stats.calmarRatio != null ? stats.calmarRatio.toFixed(2) : '—'}
                tone={stats.calmarRatio != null ? (stats.calmarRatio >= 1 ? 'bull' : stats.calmarRatio < 0 ? 'bear' : 'neutral') : 'neutral'}
              />
              <StatCard label="Green Bars" value={`${stats.greenDayPct.toFixed(1)}%`} />
              <StatCard label="Best Bar" value={formatPercent(stats.bestBarPct)} tone="bull" />
              <StatCard label="Worst Bar" value={formatPercent(stats.worstBarPct)} tone="bear" />
              <StatCard label="Avg Volume" value={formatVolume(stats.avgVolume)} />
              <StatCard
                label="Rel. Volume"
                value={`${stats.relativeVolume.toFixed(2)}x${stats.relVolIsPartial ? ' live' : ''}`}
                tone={stats.relativeVolume >= 1.5 ? 'bull' : 'neutral'}
              />
              <StatCard
                label={atrUnitLabel}
                value={stats.atrPct != null ? `${stats.atrPct.toFixed(2)}%` : '—'}
                education={STATS_EDUCATION.cards['ATR (14) %']}
              />
              <StatCard label="Bars Analyzed" value={String(stats.barCount)} />
              <StatCard
                label="Beta (vs SPY)"
                value={stats.betaVsSpy != null ? stats.betaVsSpy.toFixed(2) : '—'}
              />
              <StatCard
                label="RS vs SPY"
                value={stats.rsVsSpyPct != null ? `${stats.rsVsSpyPct >= 0 ? '+' : ''}${stats.rsVsSpyPct.toFixed(1)} pp` : '—'}
                tone={stats.rsVsSpyPct != null ? (stats.rsVsSpyPct >= 0 ? 'bull' : 'bear') : 'neutral'}
              />
              <StatCard
                label="RS vs QQQ"
                value={stats.rsVsQqqPct != null ? `${stats.rsVsQqqPct >= 0 ? '+' : ''}${stats.rsVsQqqPct.toFixed(1)} pp` : '—'}
                tone={stats.rsVsQqqPct != null ? (stats.rsVsQqqPct >= 0 ? 'bull' : 'bear') : 'neutral'}
              />
            </div>
            {onLoadBenchmarks && stats.rsVsSpyPct == null && stats.rsVsQqqPct == null && (
              <button
                type="button"
                onClick={onLoadBenchmarks}
                disabled={benchmarksLoading}
                className="w-full py-1.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent disabled:opacity-50"
              >
                {benchmarksLoading ? 'Loading SPY & QQQ benchmarks…' : 'Load Beta & RS vs SPY / QQQ'}
              </button>
            )}
          </div>
        )}

        {tab === 'company' && (
          <CompanyPanel
            symbol={activeSymbol}
            quote={quote}
            fundamentals={fundamentals}
            loading={fundamentalsLoading}
            error={fundamentalsError}
            isSampleSource={isSampleSource}
            subTab={companySubTab}
            onSubTabChange={onCompanySubTabChange}
            plotAnalystTargetsOnChart={plotAnalystTargetsOnChart}
            onTogglePlotAnalystTargets={onTogglePlotAnalystTargets}
            onRetry={onRetryFundamentals}
            onOpenModal={onOpenFinancialsModal}
          />
        )}

        {tab === 'watchlist' && (
          <div className="space-y-1.5">
            {watchlistQuotes.length === 0 ? (
              <div className="text-xs text-fg-subtle text-center py-8">
                Star a ticker in the top bar to pin it here.
              </div>
            ) : (
              watchlistQuotes.map((wq) => {
                const up = wq.changePercent >= 0;
                const isActive = wq.symbol === activeSymbol;
                return (
                  <div
                    key={wq.symbol}
                    onClick={() => onSelectSymbol(wq.symbol)}
                    className={`flex items-center justify-between gap-2 px-2.5 ${touchFriendly ? 'py-2.5' : 'py-2'} rounded-xl border cursor-pointer transition-colors group ${
                      isActive
                        ? 'bg-accent-soft border-accent/40'
                        : 'bg-surface-2/40 hover:bg-surface-hover border-border'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-xs font-semibold text-fg">{wq.symbol}</div>
                      <div className="text-[10px] text-fg-subtle truncate">{wq.name}</div>
                    </div>

                    <MiniSparkline data={wq.sparkline} positive={up} />

                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-medium text-fg tabular-nums">
                        {wq.price != null ? formatPrice(wq.price, wq.priceHint) : '—'}
                      </div>
                      <div
                        className={`font-mono text-[10px] font-medium tabular-nums ${
                          up ? 'text-bull' : 'text-bear'
                        }`}
                      >
                        {formatPercent(wq.changePercent)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveWatch(wq.symbol);
                      }}
                      className={`${touchFriendly ? 'p-2 opacity-60' : 'p-1 opacity-0 group-hover:opacity-100'} rounded hover:bg-bear/15 text-fg-subtle hover:text-bear transition-all`}
                      title="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5 md:w-3 md:h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
  );

  if (mode === 'inline') {
    return (
      <section className="flex-1 min-h-0 w-full bg-surface flex flex-col overflow-hidden">
        {bodyEl}
      </section>
    );
  }

  if (mode === 'overlay') {
    return (
      <>
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px]"
          onClick={onClose}
        />
        <aside className="fixed inset-y-0 right-0 z-40 w-[380px] max-w-[88vw] bg-surface border-l border-border-strong shadow-2xl flex flex-col overflow-hidden">
          {headerEl}
          {bodyEl}
        </aside>
        {sizeMenuEl}
      </>
    );
  }

  return (
    <aside
      style={{ width: `${drawerWidth}px` }}
      className="relative max-w-[92vw] shrink-0 bg-surface border-l border-border flex flex-col z-20 overflow-visible"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize analysis panel"
        aria-valuenow={drawerWidth}
        aria-valuemin={MIN_DRAWER_WIDTH}
        aria-valuemax={MAX_DRAWER_WIDTH}
        tabIndex={0}
        title="Drag to resize · Double-click to reset (380px)"
        onPointerDown={handleResizePointerDown}
        onPointerMove={handleResizePointerMove}
        onPointerUp={handleResizePointerUp}
        onPointerCancel={handleResizePointerUp}
        onDoubleClick={handleResizeDoubleClick}
        onKeyDown={handleResizeKeyDown}
        className="absolute inset-y-0 -left-1.5 w-3 z-30 cursor-col-resize group flex items-center justify-center touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-accent/60"
      >
        <div
          className={`w-[2px] h-full transition-colors ${
            isResizing ? 'bg-accent' : 'bg-transparent group-hover:bg-accent/70'
          }`}
        />
        <div
          className={`absolute w-1 h-8 rounded-full transition-opacity ${
            isResizing ? 'bg-accent opacity-100' : 'bg-fg-subtle/70 opacity-0 group-hover:opacity-100'
          }`}
        />
      </div>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {headerEl}
        {bodyEl}
      </div>
      {sizeMenuEl}
    </aside>
  );
}

function StatCard({
  label,
  value,
  tone = 'neutral',
  education,
}: {
  label: string;
  value: string;
  tone?: 'bull' | 'bear' | 'neutral';
  education?: EducationEntry;
}) {
  const valCls =
    tone === 'bull' ? 'text-bull' : tone === 'bear' ? 'text-bear' : 'text-fg';
  const entry = education ?? STATS_EDUCATION.cards[label];
  return (
    <div className="group rounded-xl bg-surface-2/50 border border-border p-2.5">
      <div className="text-[10px] text-fg-subtle">
        {entry ? (
          <InfoTooltip entry={entry} trigger="label" placement="left">
            {label}
          </InfoTooltip>
        ) : (
          label
        )}
      </div>
      <div className={`text-xs font-mono font-semibold tabular-nums mt-0.5 ${valCls}`}>{value}</div>
    </div>
  );
}
