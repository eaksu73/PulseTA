import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type {
  FundamentalsPayload,
  MiniQuote,
  PatternMatch,
  PivotMethod,
  QuoteMeta,
  RiskStats,
  SignalAction,
  SupportResistanceLevel,
  TechnicalSummary,
} from '../types/market';
import { computePivotLevels } from '../ta/analysis';
import {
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
import { CompanyPanel, type CompanySubTabId } from './CompanyPanel';
import { formatRecommendationLabel } from './financialsHelpers';
import type { FinancialsModalTabId } from './FinancialsModal';
import { InfoTooltip } from './InfoTooltip';

export type AnalysisTabId = 'summary' | 'signals' | 'stats' | 'company' | 'watchlist';

interface AnalysisDrawerProps {
  open: boolean;
  mode?: 'docked' | 'overlay' | 'inline';
  isTouch?: boolean;
  activeTab?: AnalysisTabId;
  onTabChange?: (tab: AnalysisTabId) => void;
  companySubTab?: CompanySubTabId;
  onCompanySubTabChange?: (tab: CompanySubTabId) => void;
  quote: QuoteMeta | null;
  bars: Bar[];
  summary: TechnicalSummary | null;
  summaryBasis?: string;
  patterns: PatternMatch[];
  srLevels: SupportResistanceLevel[];
  stats: RiskStats | null;
  fundamentals: FundamentalsPayload | null;
  fundamentalsLoading: boolean;
  fundamentalsError: string | null;
  isSampleSource?: boolean;
  watchlistQuotes: MiniQuote[];
  activeSymbol: string;
  onClose: () => void;
  onFocusPattern: (time: number) => void;
  onSelectSymbol: (symbol: string) => void;
  onRemoveWatch: (symbol: string) => void;
  onRetryFundamentals: () => void;
  onLoadFundamentals?: () => void;
  onOpenAnalysts?: () => void;
  onOpenFinancialsModal: (initialTab?: FinancialsModalTabId) => void;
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
  activeTab,
  onTabChange,
  companySubTab,
  onCompanySubTabChange,
  quote,
  bars,
  summary,
  summaryBasis = 'Daily · Stationary',
  patterns,
  srLevels,
  stats,
  fundamentals,
  fundamentalsLoading,
  fundamentalsError,
  isSampleSource = false,
  watchlistQuotes,
  activeSymbol,
  onClose,
  onFocusPattern,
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

  if (!open) return null;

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
    <div className="flex items-center justify-between px-2 pt-2 pb-0 border-b border-border shrink-0">
      <div className="flex items-center gap-0.5 min-w-0">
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
            className={`px-2 py-2 text-[11px] font-semibold border-b-2 whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'border-accent text-accent'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="p-1.5 mb-1 rounded-md hover:bg-surface-hover text-fg-subtle hover:text-fg"
        title="Close panel"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const bodyEl = (
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {tab === 'summary' && (
          <>
            {summary ? (
              <>
                <div className="rounded-xl bg-surface-2/60 border border-border p-3 flex flex-col items-center">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    <span>Technical Consensus</span>
                    <InfoTooltip entry={SUMMARY_SECTION_EDUCATION.technicalConsensus} trigger="icon" placement="left" />
                  </div>
                  <div className="text-[9px] text-fg-subtle/80 mb-1">{summaryBasis}</div>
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
                                <span className={`ml-1 font-semibold ${wsUpside >= 0 ? 'text-bull' : 'text-bear'}`}>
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
                                  className={`text-[9px] font-medium px-1.5 py-0.5 rounded border truncate max-w-[145px] ${chipCls}`}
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
                        className="group flex items-center justify-between px-2.5 py-1.5 text-[11px] bg-surface hover:bg-surface-2/60"
                      >
                        <InfoTooltip
                          entry={getSummarySignalEducation(it)}
                          trigger="label"
                          placement="left"
                          className="text-fg-muted"
                        >
                          {it.name}
                        </InfoTooltip>
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-fg">{it.displayValue}</span>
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
            {/* Key Support & Resistance */}
            <div>
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                <span>Support &amp; Resistance Zones</span>
                <InfoTooltip entry={SIGNALS_EDUCATION.supportResistance} trigger="icon" placement="left" />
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
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <span>Pivot Points</span>
                  <InfoTooltip entry={SIGNALS_EDUCATION.pivotPoints(pivotMethod)} trigger="icon" placement="left" />
                </span>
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
                      <span className="font-mono tabular-nums text-fg">{formatPrice(s.value, priceHint)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Candlestick Patterns */}
            <div>
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                <span>Recent Candlestick Patterns ({patterns.length})</span>
                <InfoTooltip entry={SIGNALS_EDUCATION.candlestickPatterns} trigger="icon" placement="left" />
              </div>
              {patterns.length === 0 ? (
                <div className="text-[11px] text-fg-subtle py-2">No classic patterns detected.</div>
              ) : (
                <div className="space-y-1.5">
                  {[...patterns]
                    .reverse()
                    .slice(0, 12)
                    .map((p, idx) => (
                      <div
                        key={`${p.time}-${p.name}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onFocusPattern(p.time)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onFocusPattern(p.time);
                          }
                        }}
                        className={`group w-full text-left px-2.5 ${touchFriendly ? 'py-2.5' : 'py-2'} rounded-lg bg-surface-2/50 hover:bg-surface-hover border border-border transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent/60`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] font-semibold text-fg truncate">{p.name}</span>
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
                    ))}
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
                label="Sharpe (est.)"
                value={stats.sharpeRatio.toFixed(2)}
                tone={stats.sharpeRatio >= 1 ? 'bull' : stats.sharpeRatio < 0 ? 'bear' : 'neutral'}
              />
              <StatCard label="Green Bars" value={`${stats.greenDayPct.toFixed(1)}%`} />
              <StatCard label="Best Bar" value={formatPercent(stats.bestBarPct)} tone="bull" />
              <StatCard label="Worst Bar" value={formatPercent(stats.worstBarPct)} tone="bear" />
              <StatCard label="Avg Volume" value={formatVolume(stats.avgVolume)} />
              <StatCard
                label="Rel. Volume"
                value={`${stats.relativeVolume.toFixed(2)}x`}
                tone={stats.relativeVolume >= 1.5 ? 'bull' : 'neutral'}
              />
              <StatCard
                label="ATR (14) %"
                value={stats.atrPct != null ? `${stats.atrPct.toFixed(2)}%` : '—'}
              />
              <StatCard label="Bars Analyzed" value={String(stats.barCount)} />
            </div>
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
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-fg">{wq.symbol}</div>
                      <div className="text-[10px] text-fg-subtle truncate max-w-[100px]">{wq.name}</div>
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
        <aside className="fixed inset-y-0 right-0 z-40 w-[360px] max-w-[85vw] bg-surface border-l border-border-strong shadow-2xl flex flex-col overflow-hidden">
          {headerEl}
          {bodyEl}
        </aside>
      </>
    );
  }

  return (
    <aside className="w-[310px] max-w-[92vw] shrink-0 bg-surface border-l border-border flex flex-col z-20 overflow-hidden">
      {headerEl}
      {bodyEl}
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
