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
