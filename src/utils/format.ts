import type { AnalystFirmAction, Bar } from '../types/market';

export function formatPrice(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const d = value >= 1000 ? 2 : Math.abs(value) < 1 && value !== 0 ? Math.max(decimals, 4) : decimals;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

export function formatSignedPrice(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function readableTextColor(hex: string, theme: 'dark' | 'light'): string {
  if (theme !== 'light') return hex;
  const map: Record<string, string> = {
    '#f59e0b': '#b45309',
    '#eab308': '#a16207',
    '#facc15': '#a16207',
    '#22d3ee': '#0e7490',
    '#38bdf8': '#0369a1',
    '#a3e635': '#4d7c0f',
    '#34d399': '#047857',
    '#22c55e': '#15803d',
  };
  return map[hex.toLowerCase()] || hex;
}

export function formatPercent(value: number | null | undefined, decimals = 2, signed = true): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatVolume(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(0);
}

export function formatTimezoneAbbr(timezone?: string): string {
  if (!timezone) return '';
  const common: Record<string, string> = {
    'America/New_York': 'ET',
    'America/Chicago': 'CT',
    'America/Denver': 'MT',
    'America/Los_Angeles': 'PT',
    'America/Toronto': 'ET',
    'Europe/London': 'UK',
    'Europe/Helsinki': 'EET',
    'Europe/Istanbul': 'TRT',
    'Europe/Paris': 'CET',
    'Europe/Berlin': 'CET',
    'Asia/Tokyo': 'JST',
    'Asia/Hong_Kong': 'HKT',
    UTC: 'UTC',
  };
  if (common[timezone]) return common[timezone];
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'short',
    }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value || timezone;
  } catch {
    return '';
  }
}

export function formatDateTime(unixSec: number, intraday: boolean, timezone?: string): string {
  const d = new Date(unixSec * 1000);
  if (intraday) {
    try {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        ...(timezone ? { timeZone: timezone } : {}),
      });
    } catch {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
  }
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatShortTime(unixSec: number, intraday: boolean, timezone?: string): string {
  const d = new Date(unixSec * 1000);
  if (intraday) {
    try {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        ...(timezone ? { timeZone: timezone } : {}),
      });
    } catch {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

export function formatRelativeTime(ms: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

export function currencySymbol(currency: string): string {
  switch (currency?.toUpperCase()) {
    case 'USD': return '$';
    case 'EUR': return '€';
    case 'GBP': return '£';
    case 'JPY': return '¥';
    case 'CHF': return 'CHF ';
    case 'CAD': return 'C$';
    case 'AUD': return 'A$';
    case 'TRY': return '₺';
    case 'INR': return '₹';
    case 'CNY': return '¥';
    case 'HKD': return 'HK$';
    default: return currency ? `${currency} ` : '';
  }
}

export function formatCompactMoney(
  value: number | null | undefined,
  currency = 'USD',
  decimals = 2,
): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value < 0 ? '−' : '';
  const sym = currencySymbol(currency);
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(decimals)}T`;
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(decimals)}B`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(decimals)}M`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${sym}${abs.toFixed(abs < 10 ? 2 : 0)}`;
}

export function formatRatio(value: number | null | undefined, suffix = '', decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}${suffix}`;
}

export function formatMarginPct(value: number | null | undefined, decimals = 1, signed = false): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const pct = value * 100;
  const sign = signed && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(decimals)}%`;
}

export function exportStatementToCsv(
  symbol: string,
  statement: string,
  periodType: 'annual' | 'quarterly',
  rows: { label: string; values: (number | null)[] }[],
  periodLabels: string[],
): void {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ['Metric', ...periodLabels].map(esc).join(',') + '\n';
  const body = rows
    .map((r) => [esc(r.label), ...r.values.map((v) => (v == null || !Number.isFinite(v) ? '' : String(v)))].join(','))
    .join('\n');
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${symbol.replace(/[^A-Z0-9._-]/gi, '_')}_${statement}_${periodType}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAnalystActionsToCsv(
  symbol: string,
  actions: AnalystFirmAction[],
  currency = 'USD',
): void {
  const esc = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const header = `Date,Firm,Action,FromGrade,ToGrade,Sentiment,PriorTarget(${currency}),CurrentTarget(${currency}),TargetAction\n`;
  const body = actions
    .map((a) => {
      const dateStr = a.date > 0 ? new Date(a.date * 1000).toISOString().slice(0, 10) : '';
      return [
        esc(dateStr),
        esc(a.firm),
        esc(a.action),
        esc(a.fromGrade || ''),
        esc(a.toGrade || ''),
        esc(a.sentiment),
        a.priorTarget != null ? String(a.priorTarget) : '',
        a.currentTarget != null ? String(a.currentTarget) : '',
        esc(a.targetAction || ''),
      ].join(',');
    })
    .join('\n');
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${symbol.replace(/[^A-Z0-9._-]/gi, '_')}_analyst_ratings.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportBarsToCsv(symbol: string, range: string, interval: string, bars: Bar[]): void {
  const header = 'Date,Open,High,Low,Close,AdjClose,Volume\n';
  const rows = bars
    .map((b) => {
      const iso = new Date(b.time * 1000).toISOString();
      return `${iso},${b.open},${b.high},${b.low},${b.close},${b.adjClose ?? b.close},${b.volume}`;
    })
    .join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${symbol.replace(/[^A-Z0-9._-]/gi, '_')}_${range}_${interval}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
