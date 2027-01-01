import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ExternalLink, Info, Users, X } from 'lucide-react';
import type { FundamentalsPayload } from '../types/market';
import {
  exportAnalystActionsToCsv,
  exportStatementToCsv,
  formatCompactMoney,
  formatPercent,
  formatPrice,
} from '../utils/format';
import { AnalystsView } from './AnalystsView';
import {
  computeQuarterlyTtmPeriod,
  findSameQuarterPriorYear,
} from '../utils/financialsMath';
import {
  CHART_SERIES_BY_STATEMENT,
  GroupedBarChart,
  STATEMENT_ROWS,
  computeStatementDelta,
  deltaToneClass,
  detectMissingQuarters,
  formatStatementCell,
  type StatementTabId,
} from './financialsHelpers';

export type FinancialsModalTabId = StatementTabId | 'analysts' | 'profile';

interface FinancialsModalProps {
  open: boolean;
  fundamentals: FundamentalsPayload | null;
  currentPrice?: number | null;
  initialTab?: FinancialsModalTabId;
  initialPeriodType?: 'annual' | 'quarterly';
  initialAnalystsViewMode?: 'latest' | 'all';
  onClose: () => void;
}

export function FinancialsModal({
  open,
  fundamentals,
  currentPrice = null,
  initialTab = 'income',
  initialPeriodType = 'annual',
  initialAnalystsViewMode = 'latest',
  onClose,
}: FinancialsModalProps) {
  const [tab, setTab] = useState<FinancialsModalTabId>(initialTab);
  const [periodType, setPeriodType] = useState<'annual' | 'quarterly'>(initialPeriodType);
  const [deltaBasis, setDeltaBasis] = useState<'qoq' | 'yoy'>('qoq');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setPeriodType(initialPeriodType);
    }
  }, [open, initialTab, initialPeriodType]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !fundamentals) return null;

  const { profile, statements, analyst } = fundamentals;
  const periods = periodType === 'annual' ? statements.annual : statements.quarterly;
  const missingQuarters = periodType === 'quarterly' ? detectMissingQuarters(periods) : [];
  const isStatement = tab !== 'profile' && tab !== 'analysts';
  const showTtm =
    isStatement &&
    periodType === 'quarterly' &&
    (tab === 'income' || tab === 'cashflow');
  const ttmPeriod = showTtm ? computeQuarterlyTtmPeriod(periods) : null;
  const tablePeriods = ttmPeriod ? [...periods, ttmPeriod] : periods;
  const prevCompPeriod =
    periods.length >= 2
      ? periodType === 'quarterly' && deltaBasis === 'yoy'
        ? findSameQuarterPriorYear(periods, periods.length - 1)
        : periods[periods.length - 2]
      : null;
  const canExport =
    (isStatement && periods.length > 0) ||
    (tab === 'analysts' && (analyst?.actions?.length ?? 0) > 0);
  const rows = isStatement
    ? STATEMENT_ROWS[tab].filter((row) =>
        tablePeriods.some((p) => {
          const v = p[row.key];
          return typeof v === 'number' && Number.isFinite(v);
        }),
      )
    : [];

  const handleExport = () => {
    if (tab === 'analysts') {
      if (analyst?.actions?.length) {
        exportAnalystActionsToCsv(profile.symbol, analyst.actions, profile.currency || statements.currency);
      }
      return;
    }
    if (!isStatement || !periods.length) return;
    exportStatementToCsv(
      profile.symbol,
      tab,
      periodType,
      rows.map((r) => ({
        label: r.label,
        values: tablePeriods.map((p) => (typeof p[r.key] === 'number' ? (p[r.key] as number) : null)),
      })),
      tablePeriods.map((p) => (p.asOfDate === 'TTM' ? 'TTM (Trailing 12M)' : `${p.periodLabel} (${p.asOfDate})`)),
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${profile.symbol} Financials`}
        className="w-full md:max-w-4xl h-[92dvh] md:h-auto md:max-h-[88dvh] bg-surface border border-border-strong md:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-accent-soft text-accent">
                {profile.symbol}
              </span>
              <h2 className="text-sm md:text-base font-bold text-fg truncate">{profile.name}</h2>
            </div>
            <div className="text-[11px] text-fg-subtle mt-0.5 flex flex-wrap items-center gap-x-2">
              {profile.sector && <span>{profile.sector}</span>}
              {profile.industry && <span>· {profile.industry}</span>}
              <span>· {statements.currency}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canExport && (
              <button
                type="button"
                onClick={handleExport}
                className="h-8 px-2.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-semibold text-fg-muted hover:text-fg inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-surface-hover text-fg-subtle hover:text-fg transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs + Period toggle */}
        <div className="px-4 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2 shrink-0 bg-surface-2/30">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'income', label: 'Income Statement' },
                { id: 'balance', label: 'Balance Sheet' },
                { id: 'cashflow', label: 'Cash Flow' },
                { id: 'analysts', label: 'Analysts' },
                { id: 'profile', label: 'Profile & Officers' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {isStatement && (
            <div className="flex items-center gap-1.5 shrink-0">
              {periodType === 'quarterly' && (
                <div className="inline-flex rounded-lg bg-surface border border-border p-0.5 shrink-0">
                  {(['qoq', 'yoy'] as const).map((db) => (
                    <button
                      key={db}
                      type="button"
                      onClick={() => setDeltaBasis(db)}
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold uppercase transition-colors ${
                        deltaBasis === db ? 'bg-accent-soft text-accent' : 'text-fg-subtle hover:text-fg'
                      }`}
                    >
                      {db}
                    </button>
                  ))}
                </div>
              )}
              <div className="inline-flex rounded-lg bg-surface border border-border p-0.5 shrink-0">
                {(['annual', 'quarterly'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setPeriodType(pt)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors ${
                      periodType === pt ? 'bg-accent-soft text-accent' : 'text-fg-subtle hover:text-fg'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 pb-safe space-y-4">
          {isStatement ? (
            <>
              <GroupedBarChart
                periods={periods}
                series={CHART_SERIES_BY_STATEMENT[tab]}
                currency={statements.currency}
                height={150}
              />

              {missingQuarters.length > 0 && (
                <div className="rounded-lg bg-warn/10 border border-warn/30 px-3 py-2 flex items-center gap-2 text-[11px] text-fg-muted">
                  <Info className="w-3.5 h-3.5 shrink-0 text-warn" />
                  <span>
                    Quarter(s) skipped by Yahoo Finance:{' '}
                    <span className="font-mono font-semibold text-fg">{missingQuarters.join(', ')}</span>
                  </span>
                </div>
              )}

              {periods.length > 0 && rows.length > 0 ? (
                <div className="rounded-xl border border-border overflow-x-auto bg-surface">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-surface-2/80 border-b border-border">
                        <th className="text-left font-semibold text-fg-subtle px-3 py-2.5 sticky left-0 bg-surface-2 z-10 min-w-[160px]">
                          Line Item ({statements.currency})
                        </th>
                        {tablePeriods.map((p) => (
                          <th
                            key={p.asOfDate}
                            className={`text-right px-3 py-2 whitespace-nowrap ${
                              p.asOfDate === 'TTM' ? 'bg-accent-soft/60 border-l border-accent/25' : ''
                            }`}
                          >
                            <div className={`font-mono font-semibold ${p.asOfDate === 'TTM' ? 'text-accent' : 'text-fg'}`}>
                              {p.periodLabel}
                            </div>
                            <div className="text-[9px] font-normal text-fg-subtle">
                              {p.asOfDate === 'TTM' ? 'Last 4Q' : p.asOfDate}
                            </div>
                          </th>
                        ))}
                        {periods.length >= 2 && (
                          <th className="text-right font-semibold text-fg-subtle px-3 py-2.5 whitespace-nowrap">
                            {periodType === 'annual' ? 'YoY' : deltaBasis === 'yoy' ? 'YoY' : 'QoQ'}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((row) => {
                        const latestRaw = periods[periods.length - 1]?.[row.key];
                        const prevRaw = prevCompPeriod?.[row.key];
                        const delta = computeStatementDelta(
                          typeof latestRaw === 'number' ? latestRaw : null,
                          typeof prevRaw === 'number' ? prevRaw : null,
                          { absDelta: row.absDelta },
                        );
                        const toneCls = deltaToneClass(delta, row.polarity);
                        return (
                          <tr
                            key={String(row.key)}
                            className={`hover:bg-surface-2/40 ${row.emphasize ? 'bg-surface-2/25' : ''}`}
                          >
                            <td
                              className={`px-3 py-2 sticky left-0 bg-surface z-10 whitespace-nowrap ${
                                row.emphasize ? 'font-semibold text-fg' : 'text-fg-muted'
                              }`}
                            >
                              {row.label}
                            </td>
                            {tablePeriods.map((p) => {
                              const raw = p[row.key];
                              const val = typeof raw === 'number' ? raw : null;
                              const isTtm = p.asOfDate === 'TTM';
                              return (
                                <td
                                  key={p.asOfDate}
                                  className={`text-right font-mono tabular-nums px-3 py-2 whitespace-nowrap ${
                                    isTtm ? 'bg-accent-soft/30 border-l border-accent/20 font-semibold' : ''
                                  } ${row.emphasize ? 'font-semibold text-fg' : isTtm ? 'text-fg' : 'text-fg-muted'} ${
                                    val != null && val < 0 ? 'text-bear' : ''
                                  }`}
                                >
                                  {formatStatementCell(val, row.kind, statements.currency)}
                                </td>
                              );
                            })}
                            {periods.length >= 2 && (
                              <td
                                className={`text-right font-mono tabular-nums px-3 py-2 whitespace-nowrap text-[11px] font-semibold ${toneCls}`}
                                title={
                                  row.absDelta
                                    ? 'Outflow magnitude change (positive = higher CapEx spending)'
                                    : row.polarity === 'inverse'
                                      ? 'Decrease shown in green (lower expense/debt/liability)'
                                      : row.polarity === 'neutral'
                                        ? 'Neutral metric (change shown without bullish/bearish coloring)'
                                        : undefined
                                }
                              >
                                {delta != null ? formatPercent(delta, 1) : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-xs text-fg-subtle text-center py-8">
                  No {periodType} data reported for this statement.
                </div>
              )}

              {tab === 'income' && Array.isArray(fundamentals.forwardEstimates) && fundamentals.forwardEstimates.length > 0 && (
                <div className="rounded-xl border border-border overflow-x-auto bg-surface">
                  <div className="px-3 py-2 border-b border-border bg-surface-2/60 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                      Forward Consensus Estimates (EPS &amp; Revenue)
                    </span>
                    <span className="text-[10px] font-mono text-fg-subtle">
                      Yahoo earningsTrend
                    </span>
                  </div>
                  <table className="w-full text-xs border-collapse font-mono tabular-nums">
                    <thead>
                      <tr className="bg-surface-2/40 border-b border-border text-[10px] text-fg-subtle">
                        <th className="text-left font-sans font-semibold px-3 py-2">Period</th>
                        <th className="text-right font-semibold px-3 py-2">EPS Avg (Low–High)</th>
                        <th className="text-right font-semibold px-3 py-2">EPS Growth</th>
                        <th className="text-right font-semibold px-3 py-2">Rev Avg</th>
                        <th className="text-right font-semibold px-3 py-2">Rev Growth</th>
                        <th className="text-right font-semibold px-3 py-2">30d / 90d Δ</th>
                        <th className="text-right font-semibold px-3 py-2">30d Revs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fundamentals.forwardEstimates.map((fe) => {
                        const d30 =
                          fe.epsTrendCurrent != null && fe.epsTrend30d != null
                            ? fe.epsTrendCurrent - fe.epsTrend30d
                            : null;
                        const d90 =
                          fe.epsTrendCurrent != null && fe.epsTrend90d != null
                            ? fe.epsTrendCurrent - fe.epsTrend90d
                            : null;
                        const epsG = fe.growth != null ? fe.growth * 100 : null;
                        const revG = fe.revGrowth != null ? fe.revGrowth * 100 : null;
                        return (
                          <tr key={fe.period} className="border-b border-border/50 last:border-b-0">
                            <td className="font-sans px-3 py-2 whitespace-nowrap">
                              <span className="font-semibold text-fg">{fe.periodLabel}</span>
                              {fe.endDate && (
                                <span className="ml-1.5 text-[10px] font-mono text-fg-subtle">
                                  {fe.endDate}
                                </span>
                              )}
                            </td>
                            <td className="text-right px-3 py-2 whitespace-nowrap text-fg">
                              {fe.epsAvg != null ? formatPrice(fe.epsAvg, 2) : '—'}
                              {fe.epsLow != null && fe.epsHigh != null && (
                                <span className="ml-1 text-[10px] text-fg-subtle">
                                  ({formatPrice(fe.epsLow, 2)}–{formatPrice(fe.epsHigh, 2)})
                                </span>
                              )}
                            </td>
                            <td
                              className={`text-right px-3 py-2 whitespace-nowrap font-semibold ${
                                epsG == null ? 'text-fg-subtle' : epsG >= 0 ? 'text-bull' : 'text-bear'
                              }`}
                            >
                              {epsG != null ? formatPercent(epsG, 1) : '—'}
                            </td>
                            <td className="text-right px-3 py-2 whitespace-nowrap text-fg">
                              {formatCompactMoney(fe.revAvg, statements.currency, 2)}
                            </td>
                            <td
                              className={`text-right px-3 py-2 whitespace-nowrap font-semibold ${
                                revG == null ? 'text-fg-subtle' : revG >= 0 ? 'text-bull' : 'text-bear'
                              }`}
                            >
                              {revG != null ? formatPercent(revG, 1) : '—'}
                            </td>
                            <td className="text-right px-3 py-2 whitespace-nowrap text-[11px]">
                              <span
                                className={
                                  d30 == null || Math.abs(d30) < 0.005
                                    ? 'text-fg-subtle'
                                    : d30 > 0
                                      ? 'text-bull'
                                      : 'text-bear'
                                }
                              >
                                {d30 != null ? `${d30 >= 0 ? '+' : ''}${d30.toFixed(2)}` : '—'}
                              </span>
                              <span className="text-fg-subtle mx-1">/</span>
                              <span
                                className={
                                  d90 == null || Math.abs(d90) < 0.005
                                    ? 'text-fg-subtle'
                                    : d90 > 0
                                      ? 'text-bull'
                                      : 'text-bear'
                                }
                              >
                                {d90 != null ? `${d90 >= 0 ? '+' : ''}${d90.toFixed(2)}` : '—'}
                              </span>
                            </td>
                            <td className="text-right px-3 py-2 whitespace-nowrap text-[11px]">
                              <span className="text-bull">{fe.epsRevisionsUp30d ?? 0}↑</span>
                              <span className="text-fg-subtle mx-1">/</span>
                              <span className="text-bear">{fe.epsRevisionsDown30d ?? 0}↓</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="text-[10px] text-fg-subtle text-right">
                Source: {fundamentals.source} · {fundamentals.coverage === 'full' ? 'Full coverage' : 'Standalone proxy'}
              </div>
            </>
          ) : tab === 'analysts' ? (
            <AnalystsView
              mode="modal"
              symbol={profile.symbol}
              sector={profile.sector}
              currency={profile.currency || statements.currency}
              currentPrice={currentPrice}
              analyst={analyst}
              coverage={fundamentals.coverage}
              instrumentType={profile.instrumentType}
              initialViewMode={initialAnalystsViewMode}
            />
          ) : (
            <div className="space-y-4">
              {profile.summary && (
                <div className="rounded-xl bg-surface-2/50 border border-border p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                      Business Description
                    </div>
                    {profile.summarySource && profile.summaryUrl && (
                      <a
                        href={profile.summaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-fg-subtle hover:text-accent transition-colors"
                      >
                        Source: {profile.summarySource}
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-fg-muted leading-relaxed">{profile.summary}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-2/50 border border-border p-3.5 space-y-1.5 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                    Corporate Details
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-fg-subtle">Exchange</span>
                    <span className="text-fg font-medium">{profile.exchange || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-fg-subtle">Sector</span>
                    <span className="text-fg font-medium">{profile.sector || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-fg-subtle">Industry</span>
                    <span className="text-fg font-medium text-right">{profile.industry || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-fg-subtle">Employees</span>
                    <span className="text-fg font-mono">
                      {profile.fullTimeEmployees != null ? profile.fullTimeEmployees.toLocaleString('en-US') : '—'}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-surface-2/50 border border-border p-3.5 space-y-1.5 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle mb-2">
                    Headquarters &amp; Links
                  </div>
                  <div className="text-fg-muted">
                    {[profile.address, [profile.city, profile.state, profile.country].filter(Boolean).join(', ')]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </div>
                  {profile.phone && <div className="font-mono text-fg-muted">{profile.phone}</div>}
                  {profile.website && (
                    <a
                      href={profile.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-accent hover:underline font-medium pt-1"
                    >
                      {profile.website.replace(/^https?:\/\//, '')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              {profile.officers.length > 0 ? (
                <div className="rounded-xl border border-border overflow-x-auto bg-surface">
                  <div className="px-3 py-2 bg-surface-2/70 border-b border-border flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    <Users className="w-3 h-3" />
                    Key Executives
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-border text-fg-subtle">
                        <th className="text-left px-3 py-2 font-semibold">Name</th>
                        <th className="text-left px-3 py-2 font-semibold">Title</th>
                        <th className="text-right px-3 py-2 font-semibold">Age</th>
                        <th className="text-right px-3 py-2 font-semibold">Total Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {profile.officers.map((o) => (
                        <tr key={`${o.name}-${o.title}`} className="hover:bg-surface-2/40">
                          <td className="px-3 py-2 font-medium text-fg whitespace-nowrap">{o.name}</td>
                          <td className="px-3 py-2 text-fg-muted">{o.title}</td>
                          <td className="px-3 py-2 text-right font-mono text-fg-muted">{o.age ?? '—'}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-fg-muted whitespace-nowrap">
                            {o.totalPay != null ? formatCompactMoney(o.totalPay, profile.currency, 2) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-xs text-fg-subtle text-center py-6 rounded-xl bg-surface-2/40 border border-border">
                  {fundamentals.missingNote || 'Executive details are not available for this ticker.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
