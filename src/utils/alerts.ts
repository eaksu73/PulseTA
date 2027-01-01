import type { PriceAlert } from '../types/workspace';

export function evaluateAlertsForSymbol(
  alerts: PriceAlert[],
  currentPrice: number | null,
  currentRsi14: number | null,
  nowMs = Date.now(),
): { triggered: PriceAlert[]; updated: PriceAlert[] } {
  if (!alerts.length) return { triggered: [], updated: alerts };

  const triggered: PriceAlert[] = [];
  let changed = false;

  const updated = alerts.map((alert) => {
    if (!alert.active || alert.triggeredAt) return alert;

    let hit = false;
    if (alert.kind === 'price-above' && currentPrice != null && Number.isFinite(currentPrice)) {
      hit = currentPrice >= alert.threshold;
    } else if (alert.kind === 'price-below' && currentPrice != null && Number.isFinite(currentPrice)) {
      hit = currentPrice <= alert.threshold;
    } else if (alert.kind === 'rsi-above' && currentRsi14 != null && Number.isFinite(currentRsi14)) {
      hit = currentRsi14 >= alert.threshold;
    } else if (alert.kind === 'rsi-below' && currentRsi14 != null && Number.isFinite(currentRsi14)) {
      hit = currentRsi14 <= alert.threshold;
    }

    if (!hit) return alert;

    changed = true;
    const fired: PriceAlert = {
      ...alert,
      active: false,
      triggeredAt: nowMs,
    };
    triggered.push(fired);
    return fired;
  });

  return { triggered, updated: changed ? updated : alerts };
}

export function formatAlertLabel(alert: PriceAlert, priceHint = 2): string {
  const fmt = (n: number) =>
    n.toLocaleString('en-US', {
      minimumFractionDigits: alert.kind.startsWith('rsi') ? 1 : Math.min(2, priceHint),
      maximumFractionDigits: alert.kind.startsWith('rsi') ? 1 : Math.max(2, priceHint),
    });
  switch (alert.kind) {
    case 'price-above':
      return `Price ≥ ${fmt(alert.threshold)}`;
    case 'price-below':
      return `Price ≤ ${fmt(alert.threshold)}`;
    case 'rsi-above':
      return `RSI(14) ≥ ${fmt(alert.threshold)}`;
    case 'rsi-below':
      return `RSI(14) ≤ ${fmt(alert.threshold)}`;
  }
}
