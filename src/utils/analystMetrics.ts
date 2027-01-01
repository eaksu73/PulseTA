import type { AnalystFirmAction } from '../types/market';

export interface RecentPtSummary {
  windowDays: number;
  medianTarget: number | null;
  countTargets: number;
  raises: number;
  cuts: number;
  maintains: number;
  upgrades: number;
  downgrades: number;
  totalActions: number;
}

export type RecencyFilter = '6m' | '12m' | 'all';

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarizeWindow(actions: AnalystFirmAction[], windowDays: number, nowSec: number): RecentPtSummary {
  const cutoff = nowSec - windowDays * 86400;
  const inWindow = actions.filter((a) => a.date >= cutoff && a.date <= nowSec + 86400);

  let raises = 0;
  let cuts = 0;
  let maintains = 0;
  let upgrades = 0;
  let downgrades = 0;

  const latestTargetByFirm = new Map<string, { date: number; target: number }>();

  for (const a of inWindow) {
    const act = (a.action || '').toLowerCase();
    if (act === 'up') upgrades++;
    else if (act === 'down') downgrades++;

    const ta = a.targetAction || '';
    if (a.currentTarget != null && a.priorTarget != null && a.priorTarget > 0) {
      if (a.currentTarget > a.priorTarget) raises++;
      else if (a.currentTarget < a.priorTarget) cuts++;
      else maintains++;
    } else if (/raise/i.test(ta)) {
      raises++;
    } else if (/lower|cut/i.test(ta)) {
      cuts++;
    } else if (/maintain|reit/i.test(ta)) {
      maintains++;
    }

    if (a.currentTarget != null && a.currentTarget > 0) {
      const key = a.firm.trim().toLowerCase();
      const prev = latestTargetByFirm.get(key);
      if (!prev || a.date > prev.date) {
        latestTargetByFirm.set(key, { date: a.date, target: a.currentTarget });
      }
    }
  }

  const targets = Array.from(latestTargetByFirm.values()).map((x) => x.target);
  return {
    windowDays,
    medianTarget: median(targets),
    countTargets: targets.length,
    raises,
    cuts,
    maintains,
    upgrades,
    downgrades,
    totalActions: inWindow.length,
  };
}

export function computeRecentPtSummary(
  actions: AnalystFirmAction[],
  nowSec = Math.floor(Date.now() / 1000),
): RecentPtSummary | null {
  if (!actions.length) return null;
  const s30 = summarizeWindow(actions, 30, nowSec);
  if (s30.countTargets >= 2) return s30;
  const s90 = summarizeWindow(actions, 90, nowSec);
  if (s90.totalActions > 0) return s90;
  if (s30.totalActions > 0) return s30;
  return null;
}

export function filterActionsByRecency(
  actions: AnalystFirmAction[],
  recency: RecencyFilter,
  nowSec = Math.floor(Date.now() / 1000),
): AnalystFirmAction[] {
  if (recency === 'all') return actions;
  const days = recency === '6m' ? 183 : 365;
  const cutoff = nowSec - days * 86400;
  return actions.filter((a) => a.date >= cutoff);
}

export function isStaleAction(
  dateSec: number,
  nowSec = Math.floor(Date.now() / 1000),
  staleDays = 365,
): boolean {
  if (!Number.isFinite(dateSec) || dateSec <= 0) return false;
  return nowSec - dateSec > staleDays * 86400;
}
