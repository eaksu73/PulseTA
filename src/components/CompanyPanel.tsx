import { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Maximize2,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { FundamentalsPayload, QuoteMeta } from '../types/market';
import { FUNDAMENTALS_EDUCATION, type EducationEntry } from '../ta/education';
import {
  formatCompactMoney,
  formatMarginPct,
  formatPercent,
  formatPrice,
  formatRatio,
} from '../utils/format';
import { InfoTooltip } from './InfoTooltip';
import { AnalystsView } from './AnalystsView';
import {
  computeLatestQuarterInflections,
  computeQuarterlyTtmPeriod,
} from '../utils/financialsMath';
import {
  CHART_SERIES_BY_STATEMENT,
  GroupedBarChart,
  STATEMENT_ROWS,
  detectMissingQuarters,
  formatEpochDate,
  formatRecommendationLabel,
  formatStatementCell,
  type StatementTabId,
} from './financialsHelpers';

export type CompanySubTabId = 'overview' | 'analysts' | 'financials';

export interface OpenFinancialsModalOptions {
  periodType?: 'annual' | 'quarterly';
  analystsViewMode?: 'latest' | 'all';
}

interface CompanyPanelProps {
  symbol: string;
  quote: QuoteMeta | null;
  fundamentals: FundamentalsPayload | null;
  loading: boolean;
  error: string | null;
  isSampleSource?: boolean;
  subTab?: CompanySubTabId;
  onSubTabChange?: (tab: CompanySubTabId) => void;
  plotAnalystTargetsOnChart?: boolean;
  onTogglePlotAnalystTargets?: () => void;
  onRetry: () => void;
  onOpenModal: (initialTab?: StatementTabId | 'analysts' | 'profile', opts?: OpenFinancialsModalOptions) => void;
}

function MetricCard({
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
  const valCls = tone === 'bull' ? 'text-bull' : tone === 'bear' ? 'text-bear' : 'text-fg';
  return (
    <div className="group rounded-xl bg-surface-2/50 border border-border p-2.5">
      <div className="text-[10px] text-fg-subtle">
        {education ? (
          <InfoTooltip entry={education} trigger="label" placement="left">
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

function RatioBar({
  label,
  value,
  display,
  tone = 'accent',
  maxAbs = 1,
  education,
}: {
  label: string;
  value: number | null;
  display: string;
  tone?: 'bull' | 'bear' | 'accent' | 'warn';
  maxAbs?: number;
  education?: EducationEntry;
}) {
  const pct = value == null || !Number.isFinite(value) ? 0 : Math.min(100, (Math.abs(value) / maxAbs) * 100);
  const barCls =
    tone === 'bull' ? 'bg-bull' : tone === 'bear' ? 'bg-bear' : tone === 'warn' ? 'bg-warn' : 'bg-accent';
  const txtCls = value != null && value < 0 ? 'text-bear' : 'text-fg';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-fg-muted">
          {education ? (
            <InfoTooltip entry={education} trigger="label" placement="left">
              {label}
            </InfoTooltip>
          ) : (
            label
          )}
        </span>
        <span className={`font-mono font-semibold tabular-nums ${txtCls}`}>{display}</span>
      </div>
      <div className="h-1.5 rounded-full bg-surface border border-border overflow-hidden">
        <div className={`h-full rounded-full transition-all ${value != null && value < 0 ? 'bg-bear' : barCls}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function CompanyPanel({
  symbol,
  quote,
  fundamentals,
  loading,
  error,
  isSampleSource = false,
  subTab: controlledSubTab,
  onSubTabChange,
  plotAnalystTargetsOnChart = false,
  onTogglePlotAnalystTargets,
  onRetry,
  onOpenModal,
}: CompanyPanelProps) {
  const [internalSubTab, setInternalSubTab] = useState<CompanySubTabId>('overview');
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (next: CompanySubTabId) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [periodType, setPeriodType] = useState<'annual' | 'quarterly'>('annual');
  const [statementTab, setStatementTab] = useState<StatementTabId>('income');

  if (isSampleSource) {
    return (
      <div className="rounded-xl bg-surface-2/60 border border-border p-4 text-center space-y-2">
        <Building2 className="w-6 h-6 mx-auto text-fg-subtle" />
        <div className="text-xs font-semibold text-fg">Offline Sample Dataset</div>
        <p className="text-[11px] text-fg-subtle leading-relaxed">
          Company profile and financial statements require a live market data connection.
        </p>
      </div>
    );
  }

  if (loading && !fundamentals) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-24 rounded-xl bg-surface-2/70 border border-border" />
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-surface-2/60 border border-border" />
          ))}
        </div>
        <div className="h-32 rounded-xl bg-surface-2/60 border border-border" />
      </div>
    );
  }

  if (error && !fundamentals) {
    return (
      <div className="rounded-xl bg-bear/10 border border-bear/30 p-3 space-y-2.5 text-center">
        <AlertCircle className="w-5 h-5 text-bear mx-auto" />
        <div className="text-xs font-semibold text-fg">Unable to load company info</div>
        <p className="text-[11px] text-fg-muted leading-relaxed">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[11px] font-medium text-fg"
        >
          <RefreshCw className="w-3 h-3" />
          Retry
        </button>
      </div>
    );
  }

  if (!fundamentals) {
    return (
      <div className="text-xs text-fg-subtle text-center py-8">
        Select a ticker to view company profile and financials.
      </div>
    );
  }

  const { profile, metrics, analyst, statements } = fundamentals;
  const currency = profile.currency || quote?.currency || 'USD';
  const instType = (profile.instrumentType || quote?.instrumentType || 'EQUITY').toUpperCase();
  const isFund = instType === 'ETF' || instType === 'MUTUALFUND';
  const isEquity = instType === 'EQUITY' || (!isFund && (statements.annual.length > 0 || statements.quarterly.length > 0));
  const hasStatements = statements.annual.length > 0 || statements.quarterly.length > 0;

  // Non-equity, non-fund instruments (e.g. ^IXIC index, BTC-USD crypto, EURUSD=X forex)
  if (!isEquity && !isFund) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg leading-snug">{profile.name}</div>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-accent-soft text-accent">
                  {profile.symbol}
                </span>
                <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-surface border border-border text-fg-muted">
                  {instType.replace('_', ' ')}
                </span>
              </div>
            </div>
          </div>
          {profile.summary && (
            <p className="text-[11px] text-fg-muted leading-relaxed">{profile.summary}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <MetricCard label="Exchange" value={profile.exchange || quote?.exchange || '—'} />
          <MetricCard label="Currency" value={currency} />
          <MetricCard label="Timezone" value={quote?.timezone || '—'} />
          <MetricCard
            label="Market State"
            value={quote?.marketState || '—'}
            tone={quote?.marketState === 'OPEN' ? 'bull' : 'neutral'}
          />
          {quote?.fiftyTwoWeekLow != null && (
            <MetricCard label="52W Low" value={formatPrice(quote.fiftyTwoWeekLow, quote.priceHint)} />
          )}
          {quote?.fiftyTwoWeekHigh != null && (
            <MetricCard label="52W High" value={formatPrice(quote.fiftyTwoWeekHigh, quote.priceHint)} />
          )}
        </div>

        <div className="rounded-xl bg-surface-2/40 border border-border p-3 flex items-start gap-2 text-[11px] text-fg-subtle">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-accent" />
          <span>
            Financial statements apply to public equities. Search a stock ticker like{' '}
            <span className="font-mono text-fg-muted">AAPL</span>,{' '}
            <span className="font-mono text-fg-muted">MSFT</span>, or{' '}
            <span className="font-mono text-fg-muted">NVDA</span> for company info and finances.
          </span>
        </div>
      </div>
    );
  }

  // Fund view (ETF / Mutual Fund)
  if (isFund) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl bg-surface-2/60 border border-border p-3 space-y-2">
          <div className="text-sm font-semibold text-fg leading-snug">{profile.name}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-accent-soft text-accent">
              {profile.symbol}
            </span>
            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-surface border border-border text-fg-muted">
              {instType}
            </span>
            {profile.category && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-border text-fg-muted">
                {profile.category}
              </span>
            )}
          </div>
          {profile.fundFamily && (
            <div className="text-[11px] text-fg-subtle">Family: <span className="text-fg-muted">{profile.fundFamily}</span></div>
          )}
          {profile.summary && (
            <div>
              <p className={`text-[11px] text-fg-muted leading-relaxed ${summaryExpanded ? '' : 'line-clamp-4'}`}>
                {profile.summary}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                {profile.summary.length > 220 ? (
                  <button
                    type="button"
                    onClick={() => setSummaryExpanded((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-medium text-accent hover:underline"
                  >
                    {summaryExpanded ? <>Show less <ChevronUp className="w-3 h-3" /></> : <>Read more <ChevronDown className="w-3 h-3" /></>}
                  </button>
                ) : <span />}
                {profile.summarySource && profile.summaryUrl && (
                  <a
                    href={profile.summaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] text-fg-subtle hover:text-accent transition-colors"
                  >
                    {profile.summarySource}
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <MetricCard label="Net Assets" value={formatCompactMoney(metrics.totalAssets, currency)} />
          <MetricCard
            label="Expense Ratio"
            value={metrics.expenseRatio != null ? formatMarginPct(metrics.expenseRatio, 2) : '—'}
          />
          <MetricCard
            label="Yield"
            value={metrics.dividendYield != null ? formatMarginPct(metrics.dividendYield, 2) : '—'}
            education={FUNDAMENTALS_EDUCATION.dividendYield}
          />
          <MetricCard label="Beta (3Y)" value={formatRatio(metrics.beta)} education={FUNDAMENTALS_EDUCATION.beta} />
          <MetricCard
            label="YTD Return"
            value={metrics.ytdReturn != null ? formatMarginPct(metrics.ytdReturn, 2, true) : '—'}
            tone={metrics.ytdReturn != null ? (metrics.ytdReturn >= 0 ? 'bull' : 'bear') : 'neutral'}
          />
          <MetricCard
            label="3Y Avg Return"
            value={metrics.threeYearAvgReturn != null ? formatMarginPct(metrics.threeYearAvgReturn, 2, true) : '—'}
            tone={metrics.threeYearAvgReturn != null ? (metrics.threeYearAvgReturn >= 0 ? 'bull' : 'bear') : 'neutral'}
          />
          <MetricCard label="P/E Ratio" value={formatRatio(metrics.trailingPE, 'x', 1)} education={FUNDAMENTALS_EDUCATION.trailingPE} />
          <MetricCard label="Exchange" value={profile.exchange || '—'} />
        </div>

        {fundamentals.missingNote && (
          <div className="rounded-lg bg-surface-2/40 border border-border px-2.5 py-2 flex items-start gap-1.5 text-[10px] text-fg-subtle">
            <Info className="w-3 h-3 shrink-0 mt-0.5 text-accent" />
            <span>{fundamentals.missingNote}</span>
          </div>
        )}
      </div>
    );
  }

  // Equity view
  const periods = periodType === 'annual' ? statements.annual : statements.quarterly;
  const compactTtm =
    periodType === 'quarterly' && (statementTab === 'income' || statementTab === 'cashflow')
      ? computeQuarterlyTtmPeriod(periods)
      : null;
  const visiblePeriods = compactTtm ? [...periods.slice(-2), compactTtm] : periods.slice(-3); // compact 3-col view inside drawer
  const latestInflection = computeLatestQuarterInflections(statements.quarterly);
  const missingQuarters = periodType === 'quarterly' ? detectMissingQuarters(periods) : [];
  const activeRows = STATEMENT_ROWS[statementTab].filter((row) =>
    visiblePeriods.some((p) => {
      const v = p[row.key];
      return typeof v === 'number' && Number.isFinite(v);
    }),
  );

  const location = [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
  const rec = formatRecommendationLabel(analyst?.recommendationKey ?? null);
  const totalRatings = analyst
    ? analyst.strongBuy + analyst.buy + analyst.hold + analyst.sell + analyst.strongSell
    : 0;

  const targetLow = analyst?.targetLow ?? null;
  const targetHigh = analyst?.targetHigh ?? null;
  const targetMean = analyst?.targetMean ?? null;
  const targetCurr = analyst?.targetCurrent ?? quote?.price ?? null;
  const targetMinBound =
    targetLow != null && targetCurr != null ? Math.min(targetLow, targetCurr) : targetLow;
  const targetMaxBound =
    targetHigh != null && targetCurr != null ? Math.max(targetHigh, targetCurr) : targetHigh;
  const targetSpan =
    targetMinBound != null && targetMaxBound != null && targetMaxBound > targetMinBound
      ? targetMaxBound - targetMinBound
      : null;
  const targetPct = (val: number | null) =>
    val == null || targetMinBound == null || targetSpan == null
      ? null
      : ((val - targetMinBound) / targetSpan) * 100;
  const upsidePct =
    targetMean != null && targetCurr != null && targetCurr > 0
      ? ((targetMean - targetCurr) / targetCurr) * 100
      : null;

  const cashDebtTotal =
    metrics.totalCash != null && metrics.totalDebt != null
      ? Math.max(1, metrics.totalCash + metrics.totalDebt)
      : null;

  return (
    <div className="space-y-3">
      {/* Sub-tab switcher + Expand button */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="inline-flex rounded-lg bg-surface-2/80 border border-border p-0.5 flex-1 min-w-0">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'analysts', label: 'Analysts' },
              { id: 'financials', label: 'Financials' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex-1 px-1.5 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors ${
                subTab === t.id
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {(hasStatements || subTab === 'analysts') && (
          <button
            type="button"
            onClick={() =>
              onOpenModal(
                subTab === 'analysts'
                  ? 'analysts'
                  : subTab === 'financials'
                    ? statementTab
                    : 'income',
                subTab === 'financials' ? { periodType } : undefined,
              )
            }
            className="h-7 px-2 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[10px] font-semibold text-fg-muted hover:text-fg inline-flex items-center gap-1 shrink-0 transition-colors"
            title={subTab === 'analysts' ? 'Expand analyst ratings' : 'Expand full financials view'}
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Standalone / partial coverage banner */}
      {fundamentals.coverage === 'partial' && fundamentals.missingNote && (
        <div className="rounded-lg bg-accent-soft/70 border border-accent/25 px-2.5 py-2 flex items-start gap-1.5 text-[10px] text-fg-muted leading-relaxed">
          <Info className="w-3 h-3 shrink-0 mt-0.5 text-accent" />
          <span>{fundamentals.missingNote}</span>
        </div>
      )}

      {subTab === 'overview' && (
        <>
          {/* Company Header */}
          <div className="rounded-xl bg-surface-2/60 border border-border p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-fg leading-snug">{profile.name}</div>
                <div className="flex flex-wrap items-center gap-1 mt-1">
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-accent-soft text-accent">
                    {profile.symbol || symbol}
                  </span>
                  {profile.sector && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-border text-fg-muted">
                      {profile.sector}
                    </span>
                  )}
                  {profile.industry && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-border text-fg-subtle truncate max-w-full">
                      {profile.industry}
                    </span>
                  )}
                </div>
              </div>
              {profile.website && (
                <a
                  href={profile.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border text-fg-subtle hover:text-accent shrink-0 transition-colors"
                  title={`Visit ${profile.website}`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {(location || profile.fullTimeEmployees != null || profile.ceo) && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-fg-subtle pt-1 border-t border-border/70">
                {profile.ceo && <span>CEO: <span className="text-fg-muted">{profile.ceo}</span></span>}
                {profile.fullTimeEmployees != null && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-2.5 h-2.5" />
                    <span className="font-mono text-fg-muted">{profile.fullTimeEmployees.toLocaleString('en-US')}</span>
                  </span>
                )}
                {location && <span>{location}</span>}
              </div>
            )}

            {profile.summary && (
              <div>
                <p className={`text-[11px] text-fg-muted leading-relaxed ${summaryExpanded ? '' : 'line-clamp-3'}`}>
                  {profile.summary}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  {profile.summary.length > 180 ? (
                    <button
                      type="button"
                      onClick={() => setSummaryExpanded((v) => !v)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-accent hover:underline"
                    >
                      {summaryExpanded ? <>Show less <ChevronUp className="w-3 h-3" /></> : <>Read more <ChevronDown className="w-3 h-3" /></>}
                    </button>
                  ) : <span />}
                  {profile.summarySource && profile.summaryUrl && (
                    <a
                      href={profile.summaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[10px] text-fg-subtle hover:text-accent transition-colors"
                    >
                      {profile.summarySource}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Upcoming Events Strip */}
          {(metrics.nextEarningsDate != null || metrics.exDividendDate != null) && (
            <div className="grid grid-cols-2 gap-2">
              {metrics.nextEarningsDate != null && (
                <div className="rounded-xl bg-accent-soft/60 border border-accent/25 px-2.5 py-2 flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-accent shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[9px] uppercase tracking-wider text-fg-subtle font-semibold">Next Earnings</div>
                    <div className="text-[11px] font-mono font-semibold text-fg truncate">
                      {formatEpochDate(metrics.nextEarningsDate)}
                    </div>
                  </div>
                </div>
              )}
              {metrics.exDividendDate != null && (
                <div className="rounded-xl bg-surface-2/60 border border-border px-2.5 py-2 flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[9px] uppercase tracking-wider text-fg-subtle font-semibold">Ex-Dividend</div>
                    <div className="text-[11px] font-mono font-semibold text-fg truncate">
                      {formatEpochDate(metrics.exDividendDate)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Key Valuation & Income Metrics */}
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-1.5">
              Valuation &amp; Key Metrics
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MetricCard
                label="Market Cap"
                value={formatCompactMoney(metrics.marketCap, currency)}
                education={FUNDAMENTALS_EDUCATION.marketCap}
              />
              <MetricCard
                label="Enterprise Val."
                value={formatCompactMoney(metrics.enterpriseValue, currency)}
                education={FUNDAMENTALS_EDUCATION.enterpriseValue}
              />
              <MetricCard
                label="P/E (TTM)"
                value={formatRatio(metrics.trailingPE, 'x', 2)}
                education={FUNDAMENTALS_EDUCATION.trailingPE}
              />
              <MetricCard
                label="Forward P/E"
                value={formatRatio(metrics.forwardPE, 'x', 2)}
                education={FUNDAMENTALS_EDUCATION.forwardPE}
              />
              <MetricCard
                label="EPS (TTM)"
                value={metrics.trailingEps != null ? metrics.trailingEps.toFixed(2) : '—'}
                education={FUNDAMENTALS_EDUCATION.eps}
              />
              <MetricCard
                label="Price / Book"
                value={formatRatio(metrics.priceToBook, 'x', 2)}
                education={FUNDAMENTALS_EDUCATION.priceToBook}
              />
              <MetricCard
                label="Price / Sales"
                value={formatRatio(metrics.priceToSales, 'x', 2)}
                education={FUNDAMENTALS_EDUCATION.priceToSales}
              />
              <MetricCard
                label="EV / EBITDA"
                value={formatRatio(metrics.evToEbitda, 'x', 2)}
                education={FUNDAMENTALS_EDUCATION.evToEbitda}
              />
              <MetricCard
                label="Dividend Yield"
                value={metrics.dividendYield != null ? formatMarginPct(metrics.dividendYield, 2) : '—'}
                education={FUNDAMENTALS_EDUCATION.dividendYield}
              />
              <MetricCard
                label="Beta"
                value={formatRatio(metrics.beta, '', 2)}
                education={FUNDAMENTALS_EDUCATION.beta}
              />
              {metrics.pegRatio != null && (
                <MetricCard
                  label="PEG Ratio"
                  value={formatRatio(metrics.pegRatio, '', 2)}
                  education={FUNDAMENTALS_EDUCATION.pegRatio}
                />
              )}
              {metrics.shortPercentOfFloat != null && (
                <MetricCard
                  label="Short Float"
                  value={formatMarginPct(metrics.shortPercentOfFloat, 2)}
                  education={FUNDAMENTALS_EDUCATION.shortFloat}
                />
              )}
              {metrics.payoutRatio != null && (
                <MetricCard
                  label="Payout Ratio"
                  value={formatMarginPct(metrics.payoutRatio, 1)}
                  education={FUNDAMENTALS_EDUCATION.payoutRatio}
                />
              )}
              <MetricCard
                label="Free Cash Flow (TTM)"
                value={formatCompactMoney(metrics.freeCashflow, currency)}
                tone={metrics.freeCashflow != null ? (metrics.freeCashflow >= 0 ? 'bull' : 'bear') : 'neutral'}
                education={FUNDAMENTALS_EDUCATION.freeCashFlow}
              />
            </div>
          </div>

          {/* Profitability & Growth */}
          <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                Profitability &amp; Growth
              </span>
              <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-surface border border-border text-fg-subtle">
                TTM · YoY
              </span>
            </div>
            <RatioBar
              label="Gross Margin"
              value={metrics.grossMargin}
              display={formatMarginPct(metrics.grossMargin, 1)}
              tone="accent"
              maxAbs={1}
              education={FUNDAMENTALS_EDUCATION.grossMargin}
            />
            <RatioBar
              label="Operating Margin"
              value={metrics.operatingMargin}
              display={formatMarginPct(metrics.operatingMargin, 1)}
              tone="accent"
              maxAbs={1}
              education={FUNDAMENTALS_EDUCATION.operatingMargin}
            />
            <RatioBar
              label="Net Margin"
              value={metrics.profitMargin}
              display={formatMarginPct(metrics.profitMargin, 1)}
              tone="bull"
              maxAbs={1}
              education={FUNDAMENTALS_EDUCATION.profitMargin}
            />
            <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/70 text-[11px]">
              <div className="flex justify-between gap-1">
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.revenueGrowth} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                  Rev. YoY
                </InfoTooltip>
                <span className={`font-mono font-semibold tabular-nums ${metrics.revenueGrowth != null ? (metrics.revenueGrowth >= 0 ? 'text-bull' : 'text-bear') : 'text-fg-subtle'}`}>
                  {formatMarginPct(metrics.revenueGrowth, 1, true)}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.earningsGrowth} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                  EPS YoY
                </InfoTooltip>
                <span className={`font-mono font-semibold tabular-nums ${metrics.earningsGrowth != null ? (metrics.earningsGrowth >= 0 ? 'text-bull' : 'text-bear') : 'text-fg-subtle'}`}>
                  {formatMarginPct(metrics.earningsGrowth, 1, true)}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.roe} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                  ROE
                </InfoTooltip>
                <span className="font-mono font-semibold tabular-nums text-fg">
                  {formatMarginPct(metrics.returnOnEquity, 1)}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <InfoTooltip entry={FUNDAMENTALS_EDUCATION.roa} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                  ROA
                </InfoTooltip>
                <span className="font-mono font-semibold tabular-nums text-fg">
                  {formatMarginPct(metrics.returnOnAssets, 1)}
                </span>
              </div>
            </div>
          </div>

          {/* Balance Sheet Health */}
          {(metrics.totalCash != null || metrics.totalDebt != null || metrics.debtToEquity != null || metrics.currentRatio != null) && (
            <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <span>Financial Health</span>
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.financialHealthMrq} trigger="icon" placement="left" />
                </span>
                <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-surface border border-border text-fg-subtle">
                  MRQ
                </span>
              </div>
              {cashDebtTotal != null && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-bull font-medium">
                      Cash {formatCompactMoney(metrics.totalCash, currency)}
                    </span>
                    <span className="text-bear font-medium">
                      Debt {formatCompactMoney(metrics.totalDebt, currency)}
                    </span>
                  </div>
                  <div className="flex h-2 rounded-full overflow-hidden bg-surface border border-border">
                    <div
                      className="bg-bull h-full"
                      style={{ width: `${((metrics.totalCash ?? 0) / cashDebtTotal) * 100}%` }}
                    />
                    <div
                      className="bg-bear h-full"
                      style={{ width: `${((metrics.totalDebt ?? 0) / cashDebtTotal) * 100}%` }}
                    />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between gap-1">
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.debtToEquity} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                    Debt / Eq.
                  </InfoTooltip>
                  <span className="font-mono font-semibold tabular-nums text-fg">
                    {formatRatio(metrics.debtToEquity, 'x', 2)}
                  </span>
                </div>
                <div className="flex justify-between gap-1">
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.currentRatio} trigger="label" placement="left" className="text-fg-subtle text-[10px]">
                    Current
                  </InfoTooltip>
                  <span className="font-mono font-semibold tabular-nums text-fg">
                    {formatRatio(metrics.currentRatio, 'x', 2)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Latest Quarter Inflection Callout */}
          {latestInflection && latestInflection.items.length > 0 && (
            <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  Latest Quarter Inflection
                </span>
                <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-surface border border-border text-fg-muted">
                  {latestInflection.periodLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {latestInflection.items.map((item) => {
                  const toneCls =
                    item.tone === 'bull'
                      ? 'text-bull'
                      : item.tone === 'bear'
                        ? 'text-bear'
                        : item.tone === 'warn'
                          ? 'text-warn'
                          : 'text-fg-muted';
                  return (
                    <div
                      key={item.label}
                      className="rounded-lg bg-surface/70 border border-border px-2 py-1.5"
                      title={item.note}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9.5px] text-fg-subtle">
                        <span className="truncate">{item.label}</span>
                        <span className="font-mono shrink-0">{item.basis}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-1 mt-0.5 font-mono tabular-nums">
                        <span className="text-[11px] font-semibold text-fg">
                          {formatCompactMoney(item.value, currency, 1)}
                        </span>
                        {item.deltaPct != null && (
                          <span className={`text-[9.5px] font-semibold ${toneCls}`}>
                            {formatPercent(item.deltaPct, 1)}
                          </span>
                        )}
                      </div>
                      {item.note && (
                        <div className={`text-[9px] font-medium mt-0.5 ${toneCls}`}>
                          {item.note}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPeriodType('quarterly');
                  setSubTab('financials');
                }}
                className="w-full py-1 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent transition-colors"
              >
                View Quarterly →
              </button>
            </div>
          )}

          {/* Forward Consensus Estimates (earningsTrend) */}
          {Array.isArray(fundamentals.forwardEstimates) && fundamentals.forwardEstimates.length > 0 && (
            <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <span>Forward Estimates</span>
                  <InfoTooltip entry={FUNDAMENTALS_EDUCATION.forwardEstimates} trigger="icon" placement="left" />
                </span>
                <span className="text-[9px] font-mono text-fg-subtle">Consensus</span>
              </div>
              <div className="overflow-x-auto no-scrollbar">
                <table className="w-full text-[10px] font-mono tabular-nums">
                  <thead>
                    <tr className="text-fg-subtle border-b border-border/70">
                      <th className="text-left font-medium py-1 pr-1.5">Period</th>
                      <th className="text-right font-medium py-1 px-1">EPS</th>
                      <th className="text-right font-medium py-1 px-1">Growth</th>
                      <th className="text-right font-medium py-1 px-1">Rev</th>
                      <th className="text-right font-medium py-1 pl-1">30d Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fundamentals.forwardEstimates.map((fe) => {
                      const rev30Delta =
                        fe.epsTrendCurrent != null && fe.epsTrend30d != null
                          ? fe.epsTrendCurrent - fe.epsTrend30d
                          : null;
                      const gPct = fe.growth != null ? fe.growth * 100 : null;
                      return (
                        <tr key={fe.period} className="border-b border-border/40 last:border-b-0">
                          <td className="py-1.5 pr-1.5 text-fg font-sans font-medium whitespace-nowrap">
                            {fe.periodLabel}
                          </td>
                          <td className="py-1.5 px-1 text-right text-fg whitespace-nowrap">
                            {fe.epsAvg != null ? formatPrice(fe.epsAvg, 2) : '—'}
                          </td>
                          <td
                            className={`py-1.5 px-1 text-right whitespace-nowrap ${
                              gPct == null ? 'text-fg-subtle' : gPct >= 0 ? 'text-bull' : 'text-bear'
                            }`}
                          >
                            {gPct != null ? formatPercent(gPct, 1) : '—'}
                          </td>
                          <td className="py-1.5 px-1 text-right text-fg-muted whitespace-nowrap">
                            {formatCompactMoney(fe.revAvg, currency, 1)}
                          </td>
                          <td
                            className={`py-1.5 pl-1 text-right whitespace-nowrap ${
                              rev30Delta == null || Math.abs(rev30Delta) < 0.005
                                ? 'text-fg-subtle'
                                : rev30Delta > 0
                                  ? 'text-bull'
                                  : 'text-bear'
                            }`}
                          >
                            {rev30Delta != null
                              ? `${rev30Delta >= 0 ? '+' : ''}${rev30Delta.toFixed(2)}`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() => onOpenModal('income', { periodType: 'quarterly' })}
                className="w-full py-1 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent transition-colors"
              >
                Full Estimates &amp; Statements →
              </button>
            </div>
          )}

          {/* Analyst Consensus & Price Target */}
          {analyst && (totalRatings > 0 || targetMean != null) && (
            <div className="rounded-xl bg-surface-2/50 border border-border p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  Analyst Consensus
                </span>
                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${rec.cls}`}>
                  {rec.label}
                </span>
              </div>

              {totalRatings > 0 && (
                <div className="space-y-1">
                  <div className="flex h-2 rounded-full overflow-hidden border border-border">
                    {analyst.strongBuy > 0 && <div className="bg-bull" style={{ width: `${(analyst.strongBuy / totalRatings) * 100}%` }} />}
                    {analyst.buy > 0 && <div className="bg-bull/65" style={{ width: `${(analyst.buy / totalRatings) * 100}%` }} />}
                    {analyst.hold > 0 && <div className="bg-warn" style={{ width: `${(analyst.hold / totalRatings) * 100}%` }} />}
                    {analyst.sell > 0 && <div className="bg-bear/65" style={{ width: `${(analyst.sell / totalRatings) * 100}%` }} />}
                    {analyst.strongSell > 0 && <div className="bg-bear" style={{ width: `${(analyst.strongSell / totalRatings) * 100}%` }} />}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] font-mono text-fg-subtle">
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bull" />SB {analyst.strongBuy}</span>
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bull/65" />B {analyst.buy}</span>
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-warn" />H {analyst.hold}</span>
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bear/65" />S {analyst.sell}</span>
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-bear" />SS {analyst.strongSell}</span>
                  </div>
                </div>
              )}

              {targetMean != null && targetSpan != null && (
                <div className="pt-1.5 border-t border-border/70 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-fg-subtle">
                      Price Target{' '}
                      {analyst.numberOfAnalysts != null
                        ? `(${analyst.numberOfAnalysts} targets${totalRatings > 0 && totalRatings !== analyst.numberOfAnalysts ? ` · ${totalRatings} ratings` : ''})`
                        : ''}
                    </span>
                    {upsidePct != null && (
                      <span className={`font-mono font-semibold ${upsidePct >= 0 ? 'text-bull' : 'text-bear'}`}>
                        {formatPercent(upsidePct)} vs avg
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
                    <span>L {formatPrice(targetLow, 2)}</span>
                    <span className="text-accent font-semibold">Avg {formatPrice(targetMean, 2)}</span>
                    <span>H {formatPrice(targetHigh, 2)}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSubTab('analysts')}
                className="w-full py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border text-[10px] font-semibold text-accent transition-colors"
              >
                {analyst.actions.length > 0
                  ? `View ${analyst.actions.length} Firm Ratings & Analysts →`
                  : 'View Analysts & Research Links →'}
              </button>
            </div>
          )}

          {hasStatements && (
            <button
              type="button"
              onClick={() => setSubTab('financials')}
              className="w-full py-2 rounded-xl bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-semibold text-accent transition-colors"
            >
              View Financial Statements →
            </button>
          )}
        </>
      )}

      {subTab === 'analysts' && (
        <AnalystsView
          mode="drawer"
          symbol={profile.symbol || symbol}
          sector={profile.sector}
          currency={currency}
          currentPrice={quote?.price ?? null}
          analyst={analyst}
          coverage={fundamentals.coverage}
          instrumentType={instType}
          plotTargetsOnChart={plotAnalystTargetsOnChart}
          onTogglePlotTargets={onTogglePlotAnalystTargets}
          onOpenModal={(vm) => onOpenModal('analysts', { analystsViewMode: vm || 'all' })}
        />
      )}

      {subTab === 'financials' && (
        <div className="space-y-3">
          {/* Period toggle + statement pills */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-surface-2 border border-border p-0.5">
              {(['annual', 'quarterly'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPeriodType(pt)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize transition-colors ${
                    periodType === pt ? 'bg-accent text-white' : 'text-fg-subtle hover:text-fg'
                  }`}
                >
                  {pt}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-fg-subtle">{statements.currency}</span>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'income', label: 'Income' },
                { id: 'balance', label: 'Balance' },
                { id: 'cashflow', label: 'Cash Flow' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatementTab(s.id)}
                className={`flex-1 px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                  statementTab === s.id
                    ? 'bg-accent-soft text-accent border-accent/40'
                    : 'bg-surface-2/40 text-fg-muted border-border hover:text-fg'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <GroupedBarChart
            periods={periods.slice(-5)}
            series={CHART_SERIES_BY_STATEMENT[statementTab]}
            currency={statements.currency}
            compact
            height={146}
          />

          {/* Compact Statement Table */}
          {visiblePeriods.length > 0 && activeRows.length > 0 && (
            <div className="rounded-xl border border-border overflow-x-auto bg-surface">
              <table className="w-full text-[10px] border-collapse">
                <thead>
                  <tr className="bg-surface-2/70 border-b border-border">
                    <th className="text-left font-semibold text-fg-subtle px-2 py-1.5 sticky left-0 bg-surface-2/95 z-10">
                      Metric
                    </th>
                    {visiblePeriods.map((p) => (
                      <th
                        key={p.asOfDate}
                        className={`text-right font-mono font-semibold px-2 py-1.5 whitespace-nowrap ${
                          p.asOfDate === 'TTM' ? 'text-accent bg-accent-soft/50 border-l border-accent/25' : 'text-fg-muted'
                        }`}
                      >
                        {p.periodLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeRows.map((row) => (
                    <tr key={String(row.key)} className={row.emphasize ? 'bg-surface-2/25' : ''}>
                      <td className={`px-2 py-1.5 sticky left-0 bg-surface z-10 whitespace-nowrap ${row.emphasize ? 'font-semibold text-fg' : 'text-fg-muted'}`}>
                        {row.shortLabel || row.label}
                      </td>
                      {visiblePeriods.map((p) => {
                        const raw = p[row.key];
                        const val = typeof raw === 'number' ? raw : null;
                        const isTtm = p.asOfDate === 'TTM';
                        return (
                          <td
                            key={p.asOfDate}
                            className={`text-right font-mono tabular-nums px-2 py-1.5 whitespace-nowrap ${
                              isTtm ? 'bg-accent-soft/25 border-l border-accent/20 font-semibold' : ''
                            } ${row.emphasize ? 'font-semibold text-fg' : isTtm ? 'text-fg' : 'text-fg-muted'} ${
                              val != null && val < 0 ? 'text-bear' : ''
                            }`}
                          >
                            {formatStatementCell(val, row.kind, statements.currency)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {missingQuarters.length > 0 && (
            <div className="rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 flex items-start gap-1.5 text-[10px] text-fg-muted">
              <Info className="w-3 h-3 shrink-0 mt-0.5 text-warn" />
              <span>Skipped by provider: {missingQuarters.join(', ')}</span>
            </div>
          )}

          {hasStatements && (
            <button
              type="button"
              onClick={() => onOpenModal(statementTab, { periodType })}
              className="w-full py-2 rounded-xl bg-accent-soft hover:bg-accent/20 border border-accent/30 text-[11px] font-semibold text-accent inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              Open Full Statements &amp; Export CSV
            </button>
          )}
        </div>
      )}
    </div>
  );
}
