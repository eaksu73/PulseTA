import type { Bar, ChartPayload, MiniQuote, SearchResult } from '../types/market';

export async function fetchChartData(
  symbol: string,
  range: string,
  interval: string,
  refresh = false,
): Promise<ChartPayload> {
  const params = new URLSearchParams({ symbol, range, interval });
  if (refresh) params.set('refresh', '1');
  const res = await fetch(`/api/chart?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load chart data (${res.status})`);
  }
  return data as ChartPayload;
}

export async function searchSymbols(query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.quotes || []) as SearchResult[];
}

export async function fetchMiniQuotes(symbols: string[]): Promise<MiniQuote[]> {
  if (!symbols.length) return [];
  const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.quotes || []) as MiniQuote[];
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
