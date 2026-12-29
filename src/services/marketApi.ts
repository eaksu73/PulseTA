import type { Bar, ChartPayload, FundamentalsPayload, MiniQuote, QuoteMeta, SearchResult } from '../types/market';
import {
  fetchChartDataBrowser,
  fetchChartWindowBrowser,
  fetchFundamentalsBrowser,
  fetchMiniQuotesBrowser,
  fetchTrendingSymbolsBrowser,
  searchSymbolsBrowser,
} from './browserMarketApi';

export const IS_SINGLE_FILE = typeof __SINGLE_FILE__ !== 'undefined' && __SINGLE_FILE__;

export async function fetchChartData(
  symbol: string,
  range: string,
  interval: string,
  refresh = false,
): Promise<ChartPayload> {
  if (IS_SINGLE_FILE) {
    return fetchChartDataBrowser(symbol, range, interval, refresh);
  }
  const params = new URLSearchParams({ symbol, range, interval });
  if (refresh) params.set('refresh', '1');
  const res = await fetch(`/api/chart?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load chart data (${res.status})`);
  }
  return data as ChartPayload;
}

export async function fetchChartWindow(
  symbol: string,
  interval: string,
  period1: number,
  period2: number,
  refresh = false,
): Promise<ChartPayload> {
  if (IS_SINGLE_FILE) {
    return fetchChartWindowBrowser(symbol, interval, period1, period2, refresh);
  }
  const params = new URLSearchParams({
    symbol,
    interval,
    period1: String(Math.floor(period1)),
    period2: String(Math.floor(period2)),
  });
  if (refresh) params.set('refresh', '1');
  const res = await fetch(`/api/chart?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load historical window (${res.status})`);
  }
  return data as ChartPayload;
}

export function getBackfillChunkSeconds(interval: string): number {
  switch (interval) {
    case '1m': return 2 * 86400;
    case '2m':
    case '5m':
    case '15m':
    case '30m':
    case '90m': return 14 * 86400;
    case '60m':
    case '1h': return 60 * 86400;
    case '1wk': return 5 * 365 * 86400;
    case '1mo':
    case '3mo': return 10 * 365 * 86400;
    case '1d':
    default: return 365 * 86400;
  }
}

export function mergeBars(
  existing: Bar[],
  incoming: Bar[],
): { bars: Bar[]; prependedCount: number; appendedCount: number } {
  if (!incoming.length) return { bars: existing, prependedCount: 0, appendedCount: 0 };
  if (!existing.length) return { bars: [...incoming].sort((a, b) => a.time - b.time), prependedCount: 0, appendedCount: incoming.length };

  const firstOldTime = existing[0].time;
  const lastOldTime = existing[existing.length - 1].time;
  const byTime = new Map<number, Bar>();
  for (const b of existing) byTime.set(b.time, b);

  let prependedCount = 0;
  let appendedCount = 0;
  for (const b of incoming) {
    if (!byTime.has(b.time)) {
      if (b.time < firstOldTime) prependedCount++;
      else if (b.time > lastOldTime) appendedCount++;
    }
    byTime.set(b.time, b);
  }

  const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  return { bars: merged, prependedCount, appendedCount };
}

export async function searchSymbols(query: string): Promise<SearchResult[]> {
  if (IS_SINGLE_FILE) {
    return searchSymbolsBrowser(query);
  }
  if (!query.trim()) return [];
  const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.quotes || []) as SearchResult[];
}

export async function fetchTrendingSymbols(): Promise<string[]> {
  if (IS_SINGLE_FILE) {
    return fetchTrendingSymbolsBrowser();
  }
  try {
    const res = await fetch('/api/trending');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.symbols) ? (data.symbols as string[]) : [];
  } catch {
    return [];
  }
}

export async function fetchMiniQuotes(symbols: string[]): Promise<MiniQuote[]> {
  if (IS_SINGLE_FILE) {
    return fetchMiniQuotesBrowser(symbols);
  }
  if (!symbols.length) return [];
  const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.quotes || []) as MiniQuote[];
}

export async function fetchFundamentals(
  symbol: string,
  metaFallback?: Partial<QuoteMeta> | null,
  refresh = false,
): Promise<FundamentalsPayload> {
  if (IS_SINGLE_FILE) {
    return fetchFundamentalsBrowser(symbol, metaFallback, refresh);
  }
  const params = new URLSearchParams({ symbol });
  if (refresh) params.set('refresh', '1');
  const res = await fetch(`/api/fundamentals?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load company info (${res.status})`);
  }
  return data as FundamentalsPayload;
}

/**
 * Generates an explicit offline demonstration dataset ONLY when the user opts in
 * after live open-source endpoints are unreachable.
 */
export function generateSampleDataset(symbol = 'DEMO'): ChartPayload {
  const count = 260;
  const now = Math.floor(Date.now() / 86400_000) * 86400;
  const bars: Bar[] = [];
  let price = 182.5;
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = count; i >= 1; i--) {
    const t = now - i * 86400;
    const dow = new Date(t * 1000).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const drift = 0.0007 + Math.sin(i / 24) * 0.0018;
    const shock = (rand() - 0.5) * 0.036;
    const open = price;
    const close = Math.max(10, open * (1 + drift + shock));
    const spread = Math.abs(close - open) + open * (0.004 + rand() * 0.015);
    const high = Math.max(open, close) + spread * (0.3 + rand() * 0.5);
    const low = Math.max(5, Math.min(open, close) - spread * (0.3 + rand() * 0.5));
    const volume = Math.round(28_000_000 + rand() * 48_000_000 + Math.abs(shock) * 600_000_000);
    bars.push({
      time: t,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      adjClose: Number(close.toFixed(2)),
      volume,
    });
    price = close;
  }
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2] || last;
  const high52 = Math.max(...bars.map((b) => b.high));
  const low52 = Math.min(...bars.map((b) => b.low));
  return {
    source: 'Sample (Offline)',
    fetchedAt: Date.now(),
    cached: false,
    range: '1y',
    interval: '1d',
    isIntraday: false,
    quote: {
      symbol,
      name: `${symbol} Sample Dataset`,
      shortName: symbol,
      currency: 'USD',
      exchange: 'DEMO',
      exchangeCode: 'DEMO',
      instrumentType: 'EQUITY',
      timezone: 'UTC',
      price: last.close,
      previousClose: prev.close,
      change: last.close - prev.close,
      changePercent: ((last.close - prev.close) / prev.close) * 100,
      dayHigh: last.high,
      dayLow: last.low,
      volume: last.volume,
      fiftyTwoWeekHigh: high52,
      fiftyTwoWeekLow: low52,
      regularMarketTime: last.time,
      marketState: 'CLOSED',
      validRanges: ['1mo', '3mo', '6mo', '1y'],
      priceHint: 2,
    },
    bars,
    events: [],
  };
}
