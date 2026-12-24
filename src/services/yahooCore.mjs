// Shared pure Yahoo Finance parsing & normalization helpers used by both
// the Node server middleware (server/marketApi.mjs) and the single-file
// browser client (src/services/browserMarketApi.ts).

export const VALID_RANGES = new Set([
  '1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max',
]);

export const VALID_INTERVALS = new Set([
  '1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo', '3mo',
]);

export const INTRADAY_INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h']);

export const DEFAULT_INTERVAL_FOR_RANGE = {
  '1d': '5m',
  '5d': '15m',
  '1mo': '1d',
  '3mo': '1d',
  '6mo': '1d',
  ytd: '1d',
  '1y': '1d',
  '2y': '1d',
  '5y': '1wk',
  '10y': '1wk',
  max: '1mo',
};

export const MAX_LOOKBACK_SEC_BY_INTERVAL = {
  '1m': 7 * 86400,
  '2m': 59 * 86400,
  '5m': 59 * 86400,
  '15m': 59 * 86400,
  '30m': 59 * 86400,
  '90m': 59 * 86400,
  '60m': 729 * 86400,
  '1h': 729 * 86400,
};

export function sanitizeSymbol(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.\-^=]/g, '')
    .slice(0, 20);
}

export function isWithinRegularOrExtended(meta) {
  const nowSec = Math.floor(Date.now() / 1000);
  const tp = meta?.currentTradingPeriod;
  if (!tp) return 'UNKNOWN';
  if (tp.regular && nowSec >= tp.regular.start && nowSec <= tp.regular.end) return 'OPEN';
  if (tp.pre && nowSec >= tp.pre.start && nowSec <= tp.pre.end) return 'PRE';
  if (tp.post && nowSec >= tp.post.start && nowSec <= tp.post.end) return 'POST';
  return 'CLOSED';
}

export function normalizeYahooChart(json, symbol, range, interval) {
  const result = json?.chart?.result?.[0];
  if (!result) {
    const apiErr = json?.chart?.error?.description || `No data found for ${symbol}`;
    throw new Error(apiErr);
  }
  const meta = result.meta || {};
  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  const adjclose = result.indicators?.adjclose?.[0]?.adjclose || [];

  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  const seen = new Set();
  const bars = [];
  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      t == null ||
      o == null || !Number.isFinite(o) ||
      h == null || !Number.isFinite(h) ||
      l == null || !Number.isFinite(l) ||
      c == null || !Number.isFinite(c)
    ) {
      continue;
    }
    if (seen.has(t)) continue;
    seen.add(t);
    bars.push({
      time: t,
      open: Number(o.toFixed(6)),
      high: Number(Math.max(h, o, c).toFixed(6)),
      low: Number(Math.min(l, o, c).toFixed(6)),
      close: Number(c.toFixed(6)),
      adjClose: adjclose[i] != null && Number.isFinite(adjclose[i]) ? Number(adjclose[i].toFixed(6)) : Number(c.toFixed(6)),
      volume: volumes[i] != null && Number.isFinite(volumes[i]) ? Math.max(0, Math.round(volumes[i])) : 0,
    });
  }

  bars.sort((a, b) => a.time - b.time);

  // Extract dividends & splits events if present
  const events = [];
  const divMap = result.events?.dividends;
  if (divMap) {
    for (const d of Object.values(divMap)) {
      if (d?.date && d?.amount != null) {
        events.push({ time: d.date, type: 'dividend', value: Number(d.amount) });
      }
    }
  }
  const splitMap = result.events?.splits;
  if (splitMap) {
    for (const s of Object.values(splitMap)) {
      if (s?.date && s?.splitRatio) {
        events.push({ time: s.date, type: 'split', value: String(s.splitRatio) });
      }
    }
  }
  events.sort((a, b) => a.time - b.time);

  const lastBar = bars[bars.length - 1];
  const prevBar = bars.length > 1 ? bars[bars.length - 2] : null;
  const price =
    meta.regularMarketPrice != null && Number.isFinite(meta.regularMarketPrice)
      ? meta.regularMarketPrice
      : lastBar?.close ?? 0;

  // Determine previous close carefully
  const previousClose =
    range === '1d' && meta.chartPreviousClose != null
      ? meta.chartPreviousClose
      : meta.previousClose != null
        ? meta.previousClose
        : prevBar?.close ?? meta.chartPreviousClose ?? price;

  // Always compute day change & % consistently from the same baseline
  // (never mix meta.fulldayChange with meta.regularMarketChangePercent)
  let dayChange = 0;
  let dayChangePct = 0;
  let effectivePrevClose = previousClose;
  if (
    meta.regularMarketChangePercent != null &&
    Number.isFinite(meta.regularMarketChangePercent) &&
    price > 0 &&
    1 + meta.regularMarketChangePercent / 100 > 0
  ) {
    dayChangePct = meta.regularMarketChangePercent;
    effectivePrevClose = price / (1 + dayChangePct / 100);
    dayChange = price - effectivePrevClose;
  } else if (prevBar && prevBar.close > 0 && !INTRADAY_INTERVALS.has(interval)) {
    effectivePrevClose = prevBar.close;
    dayChange = price - effectivePrevClose;
    dayChangePct = (dayChange / effectivePrevClose) * 100;
  } else if (previousClose > 0) {
    effectivePrevClose = previousClose;
    dayChange = price - previousClose;
    dayChangePct = (dayChange / previousClose) * 100;
  }

  return {
    source: 'Yahoo Finance',
    fetchedAt: Date.now(),
    cached: false,
    range,
    interval,
    isIntraday: INTRADAY_INTERVALS.has(interval),
    quote: {
      symbol: meta.symbol || symbol,
      name: meta.longName || meta.shortName || meta.symbol || symbol,
      shortName: meta.shortName || meta.longName || meta.symbol || symbol,
      currency: meta.currency || 'USD',
      exchange: meta.fullExchangeName || meta.exchangeName || '',
      exchangeCode: meta.exchangeName || '',
      instrumentType: meta.instrumentType || 'EQUITY',
      timezone: meta.exchangeTimezoneName || 'UTC',
      price: Number(price),
      previousClose: Number(effectivePrevClose),
      change: Number(dayChange),
      changePercent: Number(dayChangePct),
      dayHigh: meta.regularMarketDayHigh ?? lastBar?.high ?? price,
      dayLow: meta.regularMarketDayLow ?? lastBar?.low ?? price,
      volume: meta.regularMarketVolume ?? lastBar?.volume ?? 0,
      fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? null,
      regularMarketTime: meta.regularMarketTime ?? lastBar?.time ?? null,
      marketState: isWithinRegularOrExtended(meta),
      validRanges: Array.isArray(meta.validRanges) ? meta.validRanges : [],
      firstTradeDate: Number.isFinite(meta.firstTradeDate) ? meta.firstTradeDate : null,
      priceHint: Number.isFinite(meta.priceHint) ? meta.priceHint : 2,
    },
    bars,
    events,
  };
}

export function computeHasMoreLeft(data, interval, requestedPeriod1) {
  const firstTrade = data?.quote?.firstTradeDate;
  const oldestBarTime = data?.bars?.[0]?.time;
  if (!oldestBarTime) return false;
  if (firstTrade && oldestBarTime <= firstTrade + 86400 * 3) return false;
  const maxLookback = MAX_LOOKBACK_SEC_BY_INTERVAL[interval];
  if (maxLookback) {
    const earliestAllowed = Math.floor(Date.now() / 1000) - maxLookback;
    if (oldestBarTime <= earliestAllowed + 86400) return false;
    if (requestedPeriod1 != null && requestedPeriod1 <= earliestAllowed) return false;
  }
  return true;
}

export function normalizeYahooSearch(json) {
  return (json?.quotes || [])
    .filter((item) => item?.symbol && item?.quoteType !== 'OPTION')
    .slice(0, 10)
    .map((item) => ({
      symbol: item.symbol,
      name: item.longname || item.shortname || item.symbol,
      exchange: item.exchDisp || item.exchange || '',
      type: item.typeDisp || item.quoteType || '',
      sector: item.sector || '',
    }));
}

export function normalizeYahooMiniQuote(json, symbol) {
  const normalized = normalizeYahooChart(json, symbol, '5d', '1d');
  return {
    symbol: normalized.quote.symbol,
    name: normalized.quote.shortName,
    price: normalized.quote.price,
    change: normalized.quote.change,
    changePercent: normalized.quote.changePercent,
    currency: normalized.quote.currency,
    sparkline: normalized.bars.map((b) => b.close),
    priceHint: normalized.quote.priceHint,
  };
}

export function normalizeYahooTrending(json, limit = 10) {
  const quotes = json?.finance?.result?.[0]?.quotes;
  if (!Array.isArray(quotes)) return [];
  const seen = new Set();
  const out = [];
  for (const item of quotes) {
    const sym = sanitizeSymbol(item?.symbol);
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    out.push(sym);
    if (out.length >= limit) break;
  }
  return out;
}
