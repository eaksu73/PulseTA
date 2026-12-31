import { useState } from 'react';
import type { FinancialPeriod } from '../types/market';
import { formatCompactMoney, formatRatio } from '../utils/format';
import {
  computeStatementDelta,
  deltaToneClass,
  detectMissingQuarters,
  type DeltaPolarity,
} from '../utils/financialsMath';

export { computeStatementDelta, deltaToneClass, detectMissingQuarters };
export type { DeltaPolarity };

export type StatementTabId = 'income' | 'balance' | 'cashflow';

export interface StatementRowDef {
  key: keyof FinancialPeriod;
  label: string;
  shortLabel?: string;
  kind?: 'money' | 'eps' | 'shares';
  emphasize?: boolean;
  polarity?: DeltaPolarity;
  absDelta?: boolean;
}

export const STATEMENT_ROWS: Record<StatementTabId, StatementRowDef[]> = {
  income: [
    { key: 'revenue', label: 'Revenue', shortLabel: 'Revenue', kind: 'money', emphasize: true },
    { key: 'grossProfit', label: 'Gross Profit', shortLabel: 'Gross Profit', kind: 'money' },
    { key: 'researchAndDevelopment', label: 'R&D Expense', shortLabel: 'R&D', kind: 'money', polarity: 'neutral' },
    { key: 'operatingIncome', label: 'Operating Income', shortLabel: 'Op. Income', kind: 'money' },
    { key: 'ebit', label: 'EBIT', shortLabel: 'EBIT', kind: 'money' },
    { key: 'ebitda', label: 'EBITDA (Norm.)', shortLabel: 'EBITDA', kind: 'money' },
    { key: 'interestExpense', label: 'Interest Expense', shortLabel: 'Interest', kind: 'money', polarity: 'inverse' },
    { key: 'taxProvision', label: 'Tax Provision', shortLabel: 'Taxes', kind: 'money', polarity: 'inverse' },
    { key: 'netIncome', label: 'Net Income', shortLabel: 'Net Income', kind: 'money', emphasize: true },
    { key: 'eps', label: 'Implied EPS', shortLabel: 'EPS', kind: 'eps' },
    { key: 'shares', label: 'Shares Outstanding', shortLabel: 'Shares', kind: 'shares', polarity: 'neutral' },
  ],
  balance: [
    { key: 'totalAssets', label: 'Total Assets', shortLabel: 'Assets', kind: 'money', emphasize: true },
    { key: 'currentAssets', label: 'Current Assets', shortLabel: 'Curr. Assets', kind: 'money' },
    { key: 'cashAndShortTerm', label: 'Cash & Short-Term Inv.', shortLabel: 'Cash & STI', kind: 'money' },
    { key: 'totalLiabilities', label: 'Total Liabilities', shortLabel: 'Liabilities', kind: 'money', polarity: 'inverse' },
    { key: 'currentLiabilities', label: 'Current Liabilities', shortLabel: 'Curr. Liab.', kind: 'money', polarity: 'inverse' },
    { key: 'totalDebt', label: 'Total Debt', shortLabel: 'Total Debt', kind: 'money', polarity: 'inverse' },
    { key: 'netDebt', label: 'Net Debt', shortLabel: 'Net Debt', kind: 'money', polarity: 'inverse' },
    { key: 'workingCapital', label: 'Working Capital', shortLabel: 'Work. Cap.', kind: 'money' },
    { key: 'stockholdersEquity', label: 'Stockholders’ Equity', shortLabel: 'Equity', kind: 'money', emphasize: true },
  ],
  cashflow: [
    { key: 'operatingCashFlow', label: 'Operating Cash Flow', shortLabel: 'Operating CF', kind: 'money', emphasize: true },
    { key: 'capitalExpenditure', label: 'Capital Expenditure', shortLabel: 'CapEx', kind: 'money', polarity: 'neutral', absDelta: true },
    { key: 'freeCashFlow', label: 'Free Cash Flow', shortLabel: 'Free CF', kind: 'money', emphasize: true },
    { key: 'netIncome', label: 'Net Income', shortLabel: 'Net Income', kind: 'money' },
  ],
};

export const CHART_SERIES_BY_STATEMENT: Record<
  StatementTabId,
  { key: keyof FinancialPeriod; label: string; color: string; abs?: boolean }[]
> = {
  income: [
    { key: 'revenue', label: 'Revenue', color: '#3b82f6' },
    { key: 'grossProfit', label: 'Gross Profit', color: '#06b6d4' },
    { key: 'netIncome', label: 'Net Income', color: '#22c55e' },
  ],
  balance: [
    { key: 'totalAssets', label: 'Assets', color: '#3b82f6' },
    { key: 'totalDebt', label: 'Debt', color: '#ef4444' },
    { key: 'stockholdersEquity', label: 'Equity', color: '#22c55e' },
  ],
  cashflow: [
    { key: 'operatingCashFlow', label: 'Op. CF', color: '#3b82f6' },
    { key: 'capitalExpenditure', label: 'CapEx (outflow)', color: '#f59e0b', abs: true },
    { key: 'freeCashFlow', label: 'Free CF', color: '#22c55e' },
  ],
};

export function formatStatementCell(
  val: number | null | undefined,
  kind: StatementRowDef['kind'] = 'money',
  currency = 'USD',
): string {
  if (val == null || !Number.isFinite(val)) return '—';
  if (kind === 'eps') {
    const sign = val < 0 ? '−' : '';
    return `${sign}${currency === 'USD' ? '$' : ''}${Math.abs(val).toFixed(2)}`;
  }
  if (kind === 'shares') {
    const abs = Math.abs(val);
    if (abs >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    return formatRatio(val, '', 0);
  }
  return formatCompactMoney(val, currency);
}

export function computeChangePct(curr: number | null, prev: number | null): number | null {
  if (curr == null || prev == null || prev === 0 || !Number.isFinite(curr) || !Number.isFinite(prev)) {
    return null;
  }
  return ((curr - prev) / Math.abs(prev)) * 100;
}

export function formatEpochDate(unixSec: number | null | undefined): string {
  if (unixSec == null || !Number.isFinite(unixSec) || unixSec <= 0) return '—';
  return new Date(unixSec * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRecommendationLabel(key: string | null): { label: string; cls: string } {
  switch ((key || '').toLowerCase()) {
    case 'strong_buy':
    case 'strongbuy':
      return { label: 'Strong Buy', cls: 'bg-bull/15 text-bull' };
    case 'buy':
    case 'outperform':
      return { label: 'Buy', cls: 'bg-bull/15 text-bull' };
    case 'hold':
    case 'neutral':
      return { label: 'Hold', cls: 'bg-warn/15 text-warn' };
    case 'sell':
    case 'underperform':
      return { label: 'Sell', cls: 'bg-bear/15 text-bear' };
    case 'strong_sell':
    case 'strongsell':
      return { label: 'Strong Sell', cls: 'bg-bear/15 text-bear' };
    default:
      return { label: key ? key.replace(/_/g, ' ') : '—', cls: 'bg-surface-2 text-fg-muted' };
  }
}

interface GroupedBarChartProps {
  periods: FinancialPeriod[];
  series: { key: keyof FinancialPeriod; label: string; color: string; abs?: boolean }[];
  currency: string;
  height?: number;
  compact?: boolean;
}

export function GroupedBarChart({
  periods,
  series,
  currency,
  height = 148,
  compact = false,
}: GroupedBarChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!periods.length) {
    return (
      <div className="text-[11px] text-fg-subtle text-center py-6 rounded-xl bg-surface-2/40 border border-border">
        No statement series available for this period.
      </div>
    );
  }

  // Filter out series that have zero reported values across all periods
  const activeSeries = series.filter((s) =>
    periods.some((p) => {
      const v = p[s.key];
      return typeof v === 'number' && Number.isFinite(v);
    }),
  );

  if (!activeSeries.length) {
    return (
      <div className="text-[11px] text-fg-subtle text-center py-6 rounded-xl bg-surface-2/40 border border-border">
        No reported values for this chart.
      </div>
    );
  }

  const vals: number[] = [0];
  for (const p of periods) {
    for (const s of activeSeries) {
      const raw = p[s.key];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        vals.push(s.abs ? Math.abs(raw) : raw);
      }
    }
  }
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(1e-6, maxVal - minVal);

  const vw = compact ? 280 : 560;
  const vh = height;
  const padL = compact ? 42 : 58;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const plotW = vw - padL - padR;
  const plotH = vh - padT - padB;
  const yOf = (v: number) => padT + ((maxVal - v) / span) * plotH;
  const zeroY = yOf(0);

  const groupW = plotW / periods.length;
  const innerPad = Math.min(compact ? 6 : 16, groupW * 0.16);
  const barGap = compact ? 2 : 4;
  const barW = Math.max(
    4,
    (groupW - innerPad * 2 - barGap * (activeSeries.length - 1)) / activeSeries.length,
  );

  const activePeriod = hoverIdx != null ? periods[hoverIdx] : periods[periods.length - 1];
  const gridTicks = minVal < 0 ? [maxVal, 0, minVal] : [maxVal, maxVal / 2, 0];

  return (
    <div className="rounded-xl bg-surface-2/50 border border-border p-2.5">
      {/* Legend + pinned active period badge (prevents wrapping jump when value width changes) */}
      <div className={`flex items-start justify-between gap-2 mb-1.5 ${compact ? 'min-h-[32px]' : ''}`}>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {activeSeries.map((s) => {
            const raw = activePeriod?.[s.key];
            const num = typeof raw === 'number' && Number.isFinite(raw) ? (s.abs ? Math.abs(raw) : raw) : null;
            return (
              <div key={s.label} className="inline-flex items-center gap-1 text-[10px]">
                <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: s.color }} />
                <span className="text-fg-subtle">{s.label}</span>
                <span className="font-mono font-semibold text-fg tabular-nums">
                  {num != null ? formatCompactMoney(num, currency, compact ? 1 : 2) : '—'}
                </span>
              </div>
            );
          })}
        </div>
        <span className="shrink-0 px-1.5 py-0.5 rounded bg-surface border border-border leading-none text-[10px] font-mono font-semibold text-fg-muted">
          {activePeriod?.periodLabel}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${vw} ${vh}`}
        className={`w-full h-auto block select-none overflow-visible ${compact ? '' : 'max-h-[168px]'}`}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal gridlines + Y labels */}
        {gridTicks.map((tv, i) => {
          const y = yOf(tv);
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={vw - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className={tv === 0 ? 'text-border-strong' : 'text-border'}
                strokeDasharray={tv === 0 ? undefined : '2 3'}
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                className="fill-fg-subtle font-mono"
                fontSize={compact ? 8.5 : 10}
              >
                {tv === 0 ? '0' : formatCompactMoney(tv, currency, 0)}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {periods.map((p, gi) => {
          const gx = padL + gi * groupW;
          const isHovered = hoverIdx === gi;
          return (
            <g
              key={p.asOfDate}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(gi)}
              onClick={() => setHoverIdx((cur) => (cur === gi ? null : gi))}
            >
              {/* Hit area */}
              <rect
                x={gx}
                y={padT}
                width={groupW}
                height={plotH + padB}
                fill={isHovered ? 'currentColor' : 'transparent'}
                className={isHovered ? 'text-fg/5' : ''}
                rx={4}
              />
              {activeSeries.map((s, si) => {
                const raw = p[s.key];
                if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
                const val = s.abs ? Math.abs(raw) : raw;
                const yVal = yOf(val);
                const top = Math.min(zeroY, yVal);
                const h = Math.max(1.5, Math.abs(yVal - zeroY));
                const x = gx + innerPad + si * (barW + barGap);
                return (
                  <rect
                    key={s.label}
                    x={x}
                    y={top}
                    width={barW}
                    height={h}
                    rx={Math.min(2.5, barW / 3)}
                    fill={s.color}
                    fillOpacity={hoverIdx == null || isHovered ? 0.92 : 0.45}
                  />
                );
              })}
              <text
                x={gx + groupW / 2}
                y={vh - 6}
                textAnchor="middle"
                className={`font-mono ${isHovered ? 'fill-fg font-semibold' : 'fill-fg-subtle'}`}
                fontSize={compact ? 9 : 10.5}
              >
                {p.periodLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
