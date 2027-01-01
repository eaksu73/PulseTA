import type { FinancialPeriod } from '../types/market';

export type DeltaPolarity = 'positive' | 'inverse' | 'neutral';

export function computeStatementDelta(
  curr: number | null | undefined,
  prev: number | null | undefined,
  options?: { absDelta?: boolean },
): number | null {
  if (
    curr == null ||
    prev == null ||
    prev === 0 ||
    !Number.isFinite(curr) ||
    !Number.isFinite(prev)
  ) {
    return null;
  }
  const c = options?.absDelta ? Math.abs(curr) : curr;
  const p = options?.absDelta ? Math.abs(prev) : prev;
  if (p === 0) return null;
  return ((c - p) / Math.abs(p)) * 100;
}

export function deltaToneClass(
  delta: number | null,
  polarity: DeltaPolarity = 'positive',
): string {
  if (delta == null || !Number.isFinite(delta)) return 'text-fg-subtle';
  if (polarity === 'neutral' || Math.abs(delta) < 0.05) return 'text-fg-muted';
  if (polarity === 'inverse') return delta < 0 ? 'text-bull' : 'text-bear';
  return delta >= 0 ? 'text-bull' : 'text-bear';
}

export function detectMissingQuarters(periods: FinancialPeriod[]): string[] {
  if (periods.length < 2) return [];
  const missing: string[] = [];
  for (let i = 1; i < periods.length; i++) {
    const prevMs = Date.parse(`${periods[i - 1].asOfDate}T00:00:00Z`);
    const currMs = Date.parse(`${periods[i].asOfDate}T00:00:00Z`);
    if (!Number.isFinite(prevMs) || !Number.isFinite(currMs)) continue;
    const gapDays = (currMs - prevMs) / 86_400_000;
    if (gapDays > 125) {
      const steps = Math.max(1, Math.round(gapDays / 91.25) - 1);
      for (let s = 1; s <= steps; s++) {
        const d = new Date(prevMs + s * 91.25 * 86_400_000);
        const yy = String(d.getUTCFullYear()).slice(2);
        const q = Math.min(4, Math.max(1, Math.ceil((d.getUTCMonth() + 1) / 3)));
        missing.push(`Q${q} '${yy}`);
      }
    }
  }
  return missing;
}

const FLOW_KEYS: (keyof FinancialPeriod)[] = [
  'revenue',
  'grossProfit',
  'operatingIncome',
  'ebit',
  'ebitda',
  'netIncome',
  'researchAndDevelopment',
  'interestExpense',
  'taxProvision',
  'operatingCashFlow',
  'capitalExpenditure',
  'freeCashFlow',
];

export function computeQuarterlyTtmPeriod(quarterly: FinancialPeriod[]): FinancialPeriod | null {
  if (quarterly.length < 4) return null;
  const last4 = quarterly.slice(-4);
  for (let i = 1; i < last4.length; i++) {
    const prevMs = Date.parse(`${last4[i - 1].asOfDate}T00:00:00Z`);
    const currMs = Date.parse(`${last4[i].asOfDate}T00:00:00Z`);
    if (!Number.isFinite(prevMs) || !Number.isFinite(currMs)) return null;
    if ((currMs - prevMs) / 86_400_000 > 125) return null;
  }
  const firstMs = Date.parse(`${last4[0].asOfDate}T00:00:00Z`);
  const lastMs = Date.parse(`${last4[3].asOfDate}T00:00:00Z`);
  if ((lastMs - firstMs) / 86_400_000 > 420) return null;

  const latest = last4[3];
  const ttm: FinancialPeriod = {
    ...latest,
    asOfDate: 'TTM',
    periodLabel: 'TTM',
    periodType: 'quarterly',
  };

  for (const key of FLOW_KEYS) {
    let sum = 0;
    let count = 0;
    for (const q of last4) {
      const v = q[key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        count++;
      }
    }
    (ttm as unknown as Record<string, unknown>)[key] = count === 4 ? sum : null;
  }

  ttm.eps =
    ttm.netIncome != null && ttm.shares != null && ttm.shares > 0
      ? Number((ttm.netIncome / ttm.shares).toFixed(2))
      : null;

  return ttm;
}

export function findSameQuarterPriorYear(
  periods: FinancialPeriod[],
  targetIdx: number,
): FinancialPeriod | null {
  const target = periods[targetIdx];
  if (!target) return null;
  const targetMs = Date.parse(`${target.asOfDate}T00:00:00Z`);
  if (!Number.isFinite(targetMs)) return null;
  for (let i = targetIdx - 1; i >= 0; i--) {
    const ms = Date.parse(`${periods[i].asOfDate}T00:00:00Z`);
    if (!Number.isFinite(ms)) continue;
    const diffDays = (targetMs - ms) / 86_400_000;
    if (diffDays >= 320 && diffDays <= 410) return periods[i];
  }
  return null;
}

export interface QuarterInflection {
  label: string;
  value: number;
  deltaPct: number | null;
  basis: 'QoQ' | 'YoY';
  tone: 'bull' | 'bear' | 'warn' | 'neutral';
  note?: string;
}

export function computeLatestQuarterInflections(
  quarterly: FinancialPeriod[],
): { periodLabel: string; asOfDate: string; items: QuarterInflection[] } | null {
  if (quarterly.length < 2) return null;
  const latestIdx = quarterly.length - 1;
  const latest = quarterly[latestIdx];
  const prev = quarterly[latestIdx - 1];
  const yoy = findSameQuarterPriorYear(quarterly, latestIdx);

  const candidates: (QuarterInflection & { score: number })[] = [];

  const pushMetric = (opts: {
    key: keyof FinancialPeriod;
    label: string;
    preferYoy?: boolean;
    polarity?: DeltaPolarity;
    absDelta?: boolean;
  }) => {
    const currRaw = latest[opts.key];
    if (typeof currRaw !== 'number' || !Number.isFinite(currRaw)) return;
    const useYoy = Boolean(opts.preferYoy && yoy && typeof yoy[opts.key] === 'number');
    const comp = useYoy ? yoy! : prev;
    const basis: 'QoQ' | 'YoY' = useYoy ? 'YoY' : 'QoQ';
    const prevRaw = comp[opts.key];
    if (typeof prevRaw !== 'number' || !Number.isFinite(prevRaw)) return;

    const deltaPct = computeStatementDelta(currRaw, prevRaw, { absDelta: opts.absDelta });
    const flippedNeg = prevRaw >= 0 && currRaw < 0;
    const flippedPos = prevRaw < 0 && currRaw >= 0;

    let tone: QuarterInflection['tone'] = 'neutral';
    if (opts.polarity === 'inverse') {
      tone = deltaPct == null || Math.abs(deltaPct) < 1 ? 'neutral' : deltaPct < 0 ? 'bull' : 'bear';
    } else if (opts.polarity === 'neutral') {
      tone = deltaPct != null && Math.abs(deltaPct) >= 25 ? 'warn' : 'neutral';
    } else if (flippedNeg) {
      tone = 'bear';
    } else if (flippedPos) {
      tone = 'bull';
    } else if (deltaPct != null && Math.abs(deltaPct) >= 0.5) {
      tone = deltaPct >= 0 ? 'bull' : 'bear';
    }

    const note = flippedNeg ? 'Turned negative' : flippedPos ? 'Turned positive' : undefined;
    const score = (flippedNeg || flippedPos ? 1000 : 0) + Math.min(500, Math.abs(deltaPct ?? 0));
    candidates.push({
      label: opts.label,
      value: opts.absDelta ? Math.abs(currRaw) : currRaw,
      deltaPct,
      basis,
      tone,
      note,
      score,
    });
  };

  pushMetric({ key: 'revenue', label: 'Revenue', preferYoy: true, polarity: 'positive' });
  pushMetric({ key: 'operatingIncome', label: 'Op. Income', polarity: 'positive' });
  pushMetric({ key: 'freeCashFlow', label: 'Free CF', polarity: 'positive' });
  pushMetric({ key: 'capitalExpenditure', label: 'CapEx', polarity: 'neutral', absDelta: true });
  pushMetric({ key: 'totalDebt', label: 'Total Debt', polarity: 'inverse' });

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  return {
    periodLabel: latest.periodLabel,
    asOfDate: latest.asOfDate,
    items: candidates.slice(0, 4).map(({ score: _s, ...rest }) => rest),
  };
}
