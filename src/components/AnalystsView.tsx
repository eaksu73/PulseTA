import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Maximize2,
  UserCheck,
} from 'lucide-react';
import type {
  AnalystConsensus,
  AnalystFirmAction,
  AnalystSentiment,
  AnalystTrendPoint,
} from '../types/market';
import {
  NOTABLE_ANALYSTS,
  analystMatchesSector,
  findNotableAnalystForFirm,
  getAnalystPlatformLinks,
  lookupAnalystFirm,
} from '../data/analystDirectory';
import { FUNDAMENTALS_EDUCATION } from '../ta/education';
import {
  computeRecentPtSummary,
  filterActionsByRecency,
  isStaleAction,
  type RecencyFilter,
} from '../utils/analystMetrics';
import { formatPercent, formatPrice } from '../utils/format';
import { InfoTooltip } from './InfoTooltip';
import { formatRecommendationLabel } from './financialsHelpers';

interface AnalystsViewProps {
  mode: 'drawer' | 'modal';
  symbol: string;
  sector: string | null;
  currency: string;
  currentPrice: number | null;
  analyst: AnalystConsensus | null;
  coverage: 'full' | 'partial';
  instrumentType: string;
  initialViewMode?: 'latest' | 'all';
  plotTargetsOnChart?: boolean;
  onTogglePlotTargets?: () => void;
  onOpenModal?: (viewMode?: 'latest' | 'all') => void;
}

type RatingFilter = 'all' | 'buy' | 'hold' | 'sell' | 'tier1';

function sentimentBadge(s: AnalystSentiment): { label: string; cls: string } {
  switch (s) {
    case 'buy':
      return { label: 'Buy', cls: 'bg-bull/15 text-bull' };
    case 'sell':
      return { label: 'Sell', cls: 'bg-bear/15 text-bear' };
    case 'hold':
      return { label: 'Hold', cls: 'bg-warn/15 text-warn' };
    default:
      return { label: '—', cls: 'bg-surface-2 text-fg-subtle' };
  }
}

function actionLabel(action: string): string {
  switch (action.toLowerCase()) {
    case 'up':
      return 'Upgrade';
    case 'down':
      return 'Downgrade';
    case 'init':
      return 'Initiates';
    case 'reit':
      return 'Reiterates';
    case 'main':
    default:
      return 'Maintains';
  }
}

function actionTone(action: string): string {
  switch (action.toLowerCase()) {
    case 'up':
      return 'text-bull';
    case 'down':
      return 'text-bear';
    case 'init':
      return 'text-accent';
    default:
      return 'text-fg-subtle';
  }
}

function formatTrendPeriod(p: string): string {
  const s = p.toLowerCase();
  if (s === '0m') return 'Now';
  const m = /^-(\d+)m$/.exec(s);
  return m ? `${m[1]}M ago` : p;
}

function formatShortDate(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '—';
  return new Date(unixSec * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: '2-digit',
  });
}

function ConsensusTrendChart({ trend, compact }: { trend: AnalystTrendPoint[]; compact: boolean }) {
  if (!trend.length) return null;
  const maxTotal = Math.max(
    1,
    ...trend.map((t) => t.strongBuy + t.buy + t.hold + t.sell + t.strongSell),
  );
  const vw = compact ? 260 : 460;
  const vh = compact ? 104 : 132;
  const padT = 14;
  const padB = 22;
  const padX = compact ? 12 : 24;
  const plotH = vh - padT - padB;
  const slotW = (vw - padX * 2) / trend.length;
  const barW = Math.min(compact ? 34 : 56, slotW * 0.56);

  return (
    <div className="pt-2 border-t border-border/70">
      <div className="flex items-center justify-between text-[10px] mb-1">
        <span className="text-fg-subtle font-medium">4-Month Consensus Trend</span>
        <div className="flex items-center gap-2 text-[9px] text-fg-subtle">
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-sm bg-bull" />
            Buy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-sm bg-warn" />
            Hold
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-sm bg-bear" />
            Sell
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${vw} ${vh}`}
        className={`w-full h-auto block select-none ${compact ? '' : 'max-h-[132px]'}`}
      >
        {trend.map((pt, i) => {
          const buyCnt = pt.strongBuy + pt.buy;
          const holdCnt = pt.hold;
          const sellCnt = pt.sell + pt.strongSell;
          const total = buyCnt + holdCnt + sellCnt;
          const cx = padX + slotW * i + slotW / 2;
          const x = cx - barW / 2;
          const baseY = padT + plotH;

          const sellH = (sellCnt / maxTotal) * plotH;
          const holdH = (holdCnt / maxTotal) * plotH;
          const buyH = (buyCnt / maxTotal) * plotH;

          const sellY = baseY - sellH;
          const holdY = sellY - holdH;
          const buyY = holdY - buyH;

          return (
            <g key={pt.period}>
              {sellCnt > 0 && (
                <rect x={x} y={sellY} width={barW} height={sellH} fill="var(--bear)" fillOpacity={0.9} rx={1.5} />
              )}
              {holdCnt > 0 && (
                <rect x={x} y={holdY} width={barW} height={holdH} fill="var(--warn)" fillOpacity={0.9} rx={1.5} />
              )}
              {buyCnt > 0 && (
                <rect x={x} y={buyY} width={barW} height={buyH} fill="var(--bull)" fillOpacity={0.92} rx={1.5} />
              )}
              <text
                x={cx}
                y={Math.max(9, buyY - 4)}
                textAnchor="middle"
                className="fill-fg-muted font-mono"
                fontSize={compact ? 8.5 : 10}
              >
                {total}
              </text>
              <text
                x={cx}
                y={vh - 6}
                textAnchor="middle"
                className="fill-fg-subtle font-mono"
                fontSize={compact ? 8.5 : 10}
              >
                {formatTrendPeriod(pt.period)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function valuationTone(desc: string): string {
  const d = desc.toLowerCase();
  if (d.includes('undervalued')) return 'bg-bull/15 text-bull border-bull/30';
  if (d.includes('overvalued')) return 'bg-bear/15 text-bear border-bear/30';
  return 'bg-surface border-border text-fg-muted';
}

export function AnalystsView({
  mode,
  symbol,
  sector,
  currency,
  currentPrice,
  analyst,
  coverage,
  instrumentType,
  initialViewMode = 'latest',
  plotTargetsOnChart = false,
  onTogglePlotTargets,
  onOpenModal,
}: AnalystsViewProps) {
  const isModal = mode === 'modal';
  const [filter, setFilter] = useState<RatingFilter>('all');
  const [recency, setRecency] = useState<RecencyFilter>('all');
  const [viewMode, setViewMode] = useState<'latest' | 'all'>(initialViewMode);
  const [reportExpanded, setReportExpanded] = useState(false);
  const [showAllNotable, setShowAllNotable] = useState(false);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  const actions = analyst?.actions ?? [];
  const recentPt = useMemo(() => computeRecentPtSummary(actions), [actions]);
  const rec = formatRecommendationLabel(analyst?.recommendationKey ?? null);
  const totalRatings = analyst
    ? analyst.strongBuy + analyst.buy + analyst.hold + analyst.sell + analyst.strongSell
    : 0;

  const targetLow = analyst?.targetLow ?? null;
  const targetMean = analyst?.targetMean ?? null;
  const targetHigh = analyst?.targetHigh ?? null;
  const targetCurr = currentPrice ?? analyst?.targetCurrent ?? null;
  const targetMinBound =
    targetLow != null && targetCurr != null ? Math.min(targetLow, targetCurr) : targetLow;
  const targetMaxBound =
    targetHigh != null && targetCurr != null ? Math.max(targetHigh, targetCurr) : targetHigh;
  const targetSpan =
    targetMinBound != null && targetMaxBound != null && targetMaxBound > targetMinBound
      ? targetMaxBound - targetMinBound
      : null;
  const targetPct = (v: number | null) =>
    v == null || targetMinBound == null || targetSpan == null
      ? null
      : ((v - targetMinBound) / targetSpan) * 100;
  const upsidePct =
    targetMean != null && targetCurr != null && targetCurr > 0
      ? ((targetMean - targetCurr) / targetCurr) * 100
      : null;

  // Deduplicate to most recent action per canonical firm
  const latestByFirm = useMemo(() => {
    const seen = new Set<string>();
    const out: AnalystFirmAction[] = [];
    for (const a of actions) {
      const info = lookupAnalystFirm(a.firm);
      const key = (info?.canonicalName || a.firm).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
    return out;
  }, [actions]);

  const coveringFirmSet = useMemo(() => {
    const set = new Set<string>();
    for (const a of actions) {
      const info = lookupAnalystFirm(a.firm);
      set.add((info?.canonicalName || a.firm).toLowerCase());
    }
    return set;
  }, [actions]);

  const filteredActions = useMemo(() => {
    const source = filterActionsByRecency(
      viewMode === 'latest' ? latestByFirm : actions,
      recency,
    );
    return source.filter((a) => {
      if (filter === 'all') return true;
      if (filter === 'tier1') return lookupAnalystFirm(a.firm)?.tier === 'tier1';
      return a.sentiment === filter;
    });
  }, [actions, latestByFirm, viewMode, filter, recency]);

  const displayedActions = isModal ? filteredActions : filteredActions.slice(0, 12);

  const sectorNotable = useMemo(
    () => NOTABLE_ANALYSTS.filter((a) => analystMatchesSector(a, sector)),
    [sector],
  );
  const notableToShow =
    sectorNotable.length > 0 && !showAllNotable ? sectorNotable : NOTABLE_ANALYSTS;

  const platforms = useMemo(
    () => getAnalystPlatformLinks(symbol, instrumentType),
    [symbol, instrumentType],
  );

  const research = analyst?.research ?? null;
  const tcInfo = lookupAnalystFirm('Trading Central');
  const argusInfo = lookupAnalystFirm('Argus Research');

  return (
    <div className="space-y-3">
      {/* 1. Wall Street Consensus & 4-Month Trend (Server Mode) */}
      {(totalRatings > 0 || targetMean != null || analyst?.recommendationMean != null) && (
        <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                <span>Wall Street Consensus</span>
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.analystConsensus} trigger="icon" placement="left" />
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className={`text-[11px] font-bold uppercase px-1.5 py-0.5 rounded ${rec.cls}`}>
                  {rec.label}
                </span>
                {analyst?.recommendationMean != null && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-fg tabular-nums">
                    <InfoTooltip entry={FUNDAMENTALS_EDUCATION.analystScore} trigger="label" placement="left">
                      {analyst.recommendationMean.toFixed(2)} / 5.0
                    </InfoTooltip>
                  </span>
                )}
              </div>
            </div>
            {(totalRatings > 0 || analyst?.numberOfAnalysts != null) && (
              <span className="text-[10px] font-mono text-fg-subtle shrink-0 text-right">
                {totalRatings > 0 && analyst?.numberOfAnalysts != null && totalRatings !== analyst.numberOfAnalysts
                  ? `${totalRatings} ratings · ${analyst.numberOfAnalysts} targets`
                  : totalRatings > 0
                    ? `${totalRatings} ratings`
                    : `${analyst?.numberOfAnalysts} targets`}
              </span>
            )}
          </div>

          {totalRatings > 0 && (
            <div className="space-y-1">
              <div className="flex h-2 rounded-full overflow-hidden border border-border bg-surface">
                {analyst!.strongBuy > 0 && (
                  <div className="bg-bull" style={{ width: `${(analyst!.strongBuy / totalRatings) * 100}%` }} />
                )}
                {analyst!.buy > 0 && (
                  <div className="bg-bull/65" style={{ width: `${(analyst!.buy / totalRatings) * 100}%` }} />
                )}
                {analyst!.hold > 0 && (
                  <div className="bg-warn" style={{ width: `${(analyst!.hold / totalRatings) * 100}%` }} />
                )}
                {analyst!.sell > 0 && (
                  <div className="bg-bear/65" style={{ width: `${(analyst!.sell / totalRatings) * 100}%` }} />
                )}
                {analyst!.strongSell > 0 && (
                  <div className="bg-bear" style={{ width: `${(analyst!.strongSell / totalRatings) * 100}%` }} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] font-mono text-fg-subtle">
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bull" />SB {analyst!.strongBuy}</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bull/65" />B {analyst!.buy}</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-warn" />H {analyst!.hold}</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bear/65" />S {analyst!.sell}</span>
                <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bear" />SS {analyst!.strongSell}</span>
              </div>
            </div>
          )}

          {targetMean != null && targetSpan != null && (
            <div className="pt-2 border-t border-border/70 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.priceTarget} trigger="label" placement="left" className="text-fg-subtle">
                    12M Price Target ({currency})
                  </InfoTooltip>
                  {onTogglePlotTargets && (
                    <button
                      type="button"
                      onClick={onTogglePlotTargets}
                      className={`px-1.5 py-0 rounded border text-[9px] font-semibold transition-colors shrink-0 ${
                        plotTargetsOnChart
                          ? 'bg-accent-soft border-accent/40 text-accent'
                          : 'bg-surface border-border text-fg-subtle hover:text-fg'
                      }`}
                    >
                      {plotTargetsOnChart ? 'Plotted ✓' : 'Plot PT'}
                    </button>
                  )}
                </div>
                {upsidePct != null && (
                  <span className={`font-mono font-semibold shrink-0 ${upsidePct >= 0 ? 'text-bull' : 'text-bear'}`}>
                    {formatPercent(upsidePct)} vs price
                  </span>
                )}
              </div>
              <div className="relative h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-surface border border-border" />
                {targetPct(targetMean) != null && (
                  <div
                    className="absolute w-2.5 h-2.5 rounded-full bg-accent border border-surface -translate-x-1/2"
                    style={{ left: `${targetPct(targetMean)}%` }}
                    title={`Mean Target: ${formatPrice(targetMean, 2)}`}
                  />
                )}
                {targetPct(targetCurr) != null && (
                  <div
                    className="absolute w-0.5 h-4 bg-fg -translate-x-1/2"
                    style={{ left: `${targetPct(targetCurr)}%` }}
                    title={`Current Price: ${formatPrice(targetCurr, 2)}`}
                  />
                )}
              </div>
              <div className="flex justify-between text-[10px] font-mono tabular-nums text-fg-muted">
                <span>Low {formatPrice(targetLow, 2)}</span>
                <span className="text-accent font-semibold">Avg {formatPrice(targetMean, 2)}</span>
                <span>High {formatPrice(targetHigh, 2)}</span>
              </div>
              {recentPt && (
                <div className="mt-1.5 rounded-lg bg-surface/75 border border-border px-2.5 py-1.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-fg-subtle font-medium">
                      Recent Target Pulse ({recentPt.windowDays}D)
                    </span>
                    {recentPt.medianTarget != null && (
                      <span className="font-mono font-semibold text-fg tabular-nums">
                        Med {formatPrice(recentPt.medianTarget, 2)}
                        {targetCurr != null && targetCurr > 0 && (
                          <span
                            className={`ml-1 ${
                              recentPt.medianTarget >= targetCurr ? 'text-bull' : 'text-bear'
                            }`}
                          >
                            ({formatPercent(((recentPt.medianTarget - targetCurr) / targetCurr) * 100, 1)})
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9.5px] font-mono">
                    <div className="flex items-center gap-2">
                      <span className="text-bull font-semibold">↑ {recentPt.raises} raises</span>
                      <span className="text-bear font-semibold">↓ {recentPt.cuts} cuts</span>
                      {(recentPt.upgrades > 0 || recentPt.downgrades > 0) && (
                        <span className="text-fg-subtle">
                          ({recentPt.upgrades}↑ / {recentPt.downgrades}↓ rating)
                        </span>
                      )}
                    </div>
                    {recentPt.medianTarget != null &&
                      targetMean != null &&
                      targetMean > 0 &&
                      Math.abs(recentPt.medianTarget - targetMean) / targetMean >= 0.12 && (
                        <span className="text-[9px] font-sans font-semibold text-warn">
                          Repricing vs headline avg
                        </span>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}

          {analyst?.trend && analyst.trend.length >= 2 && (
            <ConsensusTrendChart trend={analyst.trend} compact={!isModal} />
          )}
        </div>
      )}

      {/* 2. Independent Research Card (Server + Standalone) */}
      {(research?.valuation || research?.argusReport) && (
        <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
              Independent Research
            </span>
            {research.valuation && (
              <span className="inline-flex items-center gap-1">
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.tradingCentralValuation} trigger="icon" placement="left" />
                <a
                  href={tcInfo?.url || 'https://www.tradingcentral.com/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border inline-flex items-center gap-1 hover:opacity-90 transition-opacity ${valuationTone(research.valuation.description)}`}
                >
                  {research.valuation.provider}: {research.valuation.description}
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </span>
            )}
          </div>

          {research.argusReport && (
            <div className="rounded-lg bg-surface/70 border border-border p-2.5 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-fg leading-snug">
                    Argus Coverage Profile
                  </div>
                  <div className="text-[9px] text-fg-subtle">
                    Company profile excerpt via Yahoo · Full analyst thesis on Argus
                  </div>
                </div>
                <a
                  href={argusInfo?.url || 'https://www.argusresearch.com/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] font-semibold text-accent hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  Argus <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              {research.argusReport.publishedOn && (
                <div className="text-[9px] font-mono text-fg-subtle">
                  {research.argusReport.publishedOn.slice(0, 10)}
                </div>
              )}
              {research.argusReport.summary && (
                <div>
                  <p className={`text-[11px] text-fg-muted leading-relaxed ${reportExpanded ? '' : 'line-clamp-2'}`}>
                    {research.argusReport.summary}
                  </p>
                  {research.argusReport.summary.length > 180 && (
                    <button
                      type="button"
                      onClick={() => setReportExpanded((v) => !v)}
                      className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-accent hover:underline"
                    >
                      {reportExpanded ? (
                        <>Show less <ChevronUp className="w-3 h-3" /></>
                      ) : (
                        <>Read more <ChevronDown className="w-3 h-3" /></>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Wall Street Firm Ratings (Server Mode) */}
      {actions.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                {viewMode === 'all' ? 'Analyst Actions' : 'Firm Ratings'} ({filteredActions.length})
              </span>
            </div>
            <div className="inline-flex rounded-lg bg-surface-2 border border-border p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('latest')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  viewMode === 'latest' ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                }`}
              >
                By Firm
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  viewMode === 'all' ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                }`}
              >
                Actions
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'buy', label: 'Buy' },
                  { id: 'hold', label: 'Hold' },
                  { id: 'sell', label: 'Sell' },
                  { id: 'tier1', label: 'Major Banks' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                    filter === f.id
                      ? 'bg-accent-soft text-accent border-accent/40'
                      : 'bg-surface-2/40 text-fg-subtle border-border hover:text-fg'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-md bg-surface-2 border border-border p-0.5 shrink-0">
              {(
                [
                  { id: '6m', label: '6M' },
                  { id: '12m', label: '12M' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRecency(r.id)}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold transition-colors ${
                    recency === r.id ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {displayedActions.length === 0 ? (
            <div className="text-[11px] text-fg-subtle text-center py-4 rounded-xl bg-surface-2/40 border border-border">
              No ratings match this filter.
            </div>
          ) : isModal ? (
            <div className="rounded-xl border border-border overflow-x-auto bg-surface">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-surface-2/80 border-b border-border text-fg-subtle">
                    <th className="text-left px-3 py-2 font-semibold sticky left-0 bg-surface-2 z-10 min-w-[170px]">Firm</th>
                    <th className="text-left px-3 py-2 font-semibold">Action</th>
                    <th className="text-left px-3 py-2 font-semibold">Rating</th>
                    <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Price Target ({currency})</th>
                    <th className="text-right px-3 py-2 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayedActions.map((a, idx) => {
                    const info = lookupAnalystFirm(a.firm);
                    const badge = sentimentBadge(a.sentiment);
                    const notable = info ? findNotableAnalystForFirm(info.canonicalName, sector) : null;
                    const rowUpside =
                      a.currentTarget != null && targetCurr != null && targetCurr > 0
                        ? ((a.currentTarget - targetCurr) / targetCurr) * 100
                        : null;
                    return (
                      <tr key={`${a.firm}-${a.date}-${idx}`} className="hover:bg-surface-2/40">
                        <td className="px-3 py-2 sticky left-0 bg-surface z-10">
                          <div className="flex items-center gap-1.5">
                            {info ? (
                              <a
                                href={info.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-fg hover:text-accent inline-flex items-center gap-1"
                              >
                                {info.canonicalName}
                                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                              </a>
                            ) : (
                              <span className="font-semibold text-fg">{a.firm}</span>
                            )}
                            {info?.tier === 'tier1' && (
                              <span className="text-[9px] font-semibold uppercase px-1 py-0.5 rounded bg-accent-soft text-accent">
                                Bank
                              </span>
                            )}
                          </div>
                          {notable && (
                            <a
                              href={notable.tipRanksUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-fg-subtle hover:text-accent inline-flex items-center gap-1 mt-0.5"
                              title="Firm sector lead on TipRanks (not necessarily author of this specific note)"
                            >
                              <UserCheck className="w-2.5 h-2.5" />
                              Sector lead: {notable.name}
                            </a>
                          )}
                        </td>
                        <td className={`px-3 py-2 font-medium whitespace-nowrap ${actionTone(a.action)}`}>
                          {actionLabel(a.action)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-[11px] text-fg-muted">
                              {a.fromGrade && a.fromGrade !== a.toGrade ? (
                                <>{a.fromGrade} <ArrowRight className="w-2.5 h-2.5 inline mx-0.5" /> {a.toGrade || '—'}</>
                              ) : (
                                a.toGrade || a.fromGrade || '—'
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {a.currentTarget != null ? (
                            <div className="flex items-center justify-end gap-1.5">
                              {a.priorTarget != null && a.priorTarget !== a.currentTarget && (
                                <span className="text-[10px] text-fg-subtle line-through">
                                  {formatPrice(a.priorTarget, 2)}
                                </span>
                              )}
                              <span className="font-semibold text-fg">
                                {formatPrice(a.currentTarget, 2)}
                              </span>
                              {a.priorTarget != null && a.currentTarget > a.priorTarget && (
                                <ArrowUpRight className="w-3 h-3 text-bull" />
                              )}
                              {a.priorTarget != null && a.currentTarget < a.priorTarget && (
                                <ArrowDownRight className="w-3 h-3 text-bear" />
                              )}
                              {rowUpside != null && (
                                <span className={`text-[10px] ${rowUpside >= 0 ? 'text-bull' : 'text-bear'}`}>
                                  ({formatPercent(rowUpside, 0)})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-fg-subtle">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] text-fg-subtle whitespace-nowrap">
                          <span>{formatShortDate(a.date)}</span>
                          {isStaleAction(a.date) && (
                            <span
                              className="ml-1.5 px-1 py-0 rounded bg-warn/15 text-warn text-[8.5px] font-sans font-semibold"
                              title="Older than 12 months"
                            >
                              &gt;1Y
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-1.5">
              {displayedActions.map((a, idx) => {
                const info = lookupAnalystFirm(a.firm);
                const badge = sentimentBadge(a.sentiment);
                const notable = info ? findNotableAnalystForFirm(info.canonicalName, sector) : null;
                return (
                  <div
                    key={`${a.firm}-${a.date}-${idx}`}
                    className="rounded-xl bg-surface-2/45 border border-border p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {info ? (
                          <a
                            href={info.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-fg hover:text-accent truncate inline-flex items-center gap-1"
                          >
                            <span className="truncate">{info.canonicalName}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                          </a>
                        ) : (
                          <span className="text-[11px] font-semibold text-fg truncate">{a.firm}</span>
                        )}
                        {info?.tier === 'tier1' && (
                          <span className="text-[8px] font-bold uppercase px-1 py-0.5 rounded bg-accent-soft text-accent shrink-0">
                            Bank
                          </span>
                        )}
                      </div>
                      <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-fg-muted truncate">
                        <span className={actionTone(a.action)}>{actionLabel(a.action)}</span>
                        {' · '}
                        {a.fromGrade && a.fromGrade !== a.toGrade
                          ? `${a.fromGrade} → ${a.toGrade || '—'}`
                          : a.toGrade || a.fromGrade || '—'}
                      </span>
                      <span className="font-mono text-fg-subtle shrink-0 inline-flex items-center gap-1">
                        {isStaleAction(a.date) && (
                          <span
                            className="px-1 py-0 rounded bg-warn/15 text-warn text-[8.5px] font-sans font-semibold"
                            title="Older than 12 months"
                          >
                            &gt;1Y
                          </span>
                        )}
                        <span>{formatShortDate(a.date)}</span>
                      </span>
                    </div>

                    {(a.currentTarget != null || notable) && (
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
                        {notable ? (
                          <a
                            href={notable.tipRanksUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-fg-subtle hover:text-accent truncate inline-flex items-center gap-1"
                            title="Firm sector lead on TipRanks (not necessarily author of this specific note)"
                          >
                            <UserCheck className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{notable.name}</span>
                          </a>
                        ) : <span />}
                        {a.currentTarget != null && (
                          <span className="font-mono tabular-nums text-fg shrink-0 inline-flex items-center gap-1">
                            {a.priorTarget != null && a.priorTarget !== a.currentTarget && (
                              <span className="text-fg-subtle">{formatPrice(a.priorTarget, 2)} →</span>
                            )}
                            <span className="font-semibold">{formatPrice(a.currentTarget, 2)}</span>
                            {a.priorTarget != null && a.currentTarget > a.priorTarget && (
                              <ArrowUpRight className="w-2.5 h-2.5 text-bull" />
                            )}
                            {a.priorTarget != null && a.currentTarget < a.priorTarget && (
                              <ArrowDownRight className="w-2.5 h-2.5 text-bear" />
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {onOpenModal && (
                <button
                  type="button"
                  onClick={() => onOpenModal('all')}
                  className="w-full py-2 rounded-xl bg-accent-soft hover:bg-accent/20 border border-accent/30 text-[11px] font-semibold text-accent inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Maximize2 className="w-3 h-3" />
                  View All {actions.length} Actions &amp; Export CSV
                </button>
              )}
            </div>
          )}
        </div>
      ) : coverage === 'partial' ? (
        <div className="rounded-xl bg-surface-2/40 border border-border p-3 text-[11px] text-fg-subtle leading-relaxed">
          Individual firm-by-firm Wall Street ratings and the 4-month consensus trend require server mode (<span className="font-mono text-fg-muted">npm start</span>). Use the independent research above or platform links below for live coverage.
        </div>
      ) : null}

      {/* 4. Top-Ranked Analysts Directory (Names, Firms, Sectors & TipRanks links only) */}
      <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
            <UserCheck className="w-3 h-3 text-accent" />
            <span>Top-Ranked Analysts</span>
          </div>
          {sectorNotable.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllNotable((v) => !v)}
              className="text-[10px] font-semibold text-accent hover:underline"
            >
              {showAllNotable ? `Sector (${sectorNotable.length})` : `All (${NOTABLE_ANALYSTS.length})`}
            </button>
          )}
        </div>

        <div className={isModal ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'space-y-1.5'}>
          {notableToShow.map((an) => {
            const coversStock = coveringFirmSet.has(an.firmCanonical.toLowerCase());
            return (
              <div
                key={an.name}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface/70 border border-border"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <a
                      href={an.tipRanksUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-fg hover:text-accent truncate inline-flex items-center gap-1"
                    >
                      <span className="truncate">{an.name}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
                    </a>
                    {coversStock && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-bull shrink-0"
                        title={`${an.firmCanonical} actively covers ${symbol}`}
                      />
                    )}
                  </div>
                  <div className="text-[10px] text-fg-subtle truncate flex items-center gap-1">
                    <a
                      href={an.firmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-fg-muted hover:underline"
                    >
                      {an.firmCanonical}
                    </a>
                    <span>·</span>
                    <span className="truncate">{an.sector}</span>
                  </div>
                </div>
                <a
                  href={an.tipRanksUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-surface-2 hover:bg-surface-hover border border-border text-fg-muted hover:text-accent shrink-0"
                >
                  TipRanks
                </a>
              </div>
            );
          })}
        </div>
        <div className="text-[9px] text-fg-subtle/90 leading-snug">
          Individual analyst scorecards open on TipRanks; live ratings above are firm-level from Yahoo Finance.
        </div>
      </div>

      {/* 5. Global Analyst Consensus Platforms */}
      {platforms.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
            <Building2 className="w-3 h-3" />
            <span>Global Analyst Platforms · {symbol}</span>
          </div>
          <div className={isModal ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 gap-1.5'}>
            {platforms.map((p) => (
              <a
                key={p.name}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-surface-2/50 hover:bg-surface-hover border border-border p-2 transition-colors group flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-fg group-hover:text-accent truncate">
                    {p.name}
                  </span>
                  <ExternalLink className="w-2.5 h-2.5 text-fg-subtle group-hover:text-accent shrink-0" />
                </div>
                <span className="text-[9px] text-fg-subtle truncate mt-0.5">{p.description}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
