// Open-source live market data middleware for Vite dev/preview & standalone Node server.
// Primary: Yahoo Finance v8 Chart API (query1 + query2 failover) & v1 Search API.
// Secondary fallback: Stooq daily CSV (if available).
// Zero API keys required. Includes lightweight in-memory TTL caching.

import {
  DEFAULT_INTERVAL_FOR_RANGE,
  INTRADAY_INTERVALS,
  MAX_LOOKBACK_SEC_BY_INTERVAL,
  VALID_INTERVALS,
  VALID_RANGES,
  computeHasMoreLeft,
  normalizeYahooChart,
  normalizeYahooMiniQuote,
  normalizeYahooSearch,
  normalizeYahooTrending,
  sanitizeSymbol,
} from '../src/services/yahooCore.mjs';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const cache = new Map();

function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key, data, ttlMs) {
  if (cache.size > 400) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

async function fetchJsonWithFailover(urls) {
  let lastErr = null;
  for (const url of urls) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const resp = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: ctrl.signal,
      });
      if (!resp.ok) {
        lastErr = new Error(`Upstream HTTP ${resp.status} from ${new URL(url).hostname}`);
        continue;
      }
      return await resp.json();
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('All upstream sources failed');
}

async function fetchStooqFallback(symbol, range, interval) {
  const stooqSym = symbol.includes('.') || symbol.startsWith('^')
    ? symbol.toLowerCase()
    : `${symbol.toLowerCase()}.us`;
  const stooqInt = interval === '1wk' ? 'w' : interval === '1mo' ? 'm' : 'd';
  const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSym)}&i=${stooqInt}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const resp = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!resp.ok) throw new Error(`Stooq HTTP ${resp.status}`);
    const text = await resp.text();
    if (!text.startsWith('Date,')) throw new Error('Stooq returned non-CSV response');
    const lines = text.trim().split('\n').slice(1);
    const bars = [];
    for (const line of lines) {
      const [date, o, h, l, c, v] = line.split(',');
      const t = Math.floor(Date.parse(date + 'T00:00:00Z') / 1000);
      if (!Number.isFinite(t)) continue;
      const open = Number(o), high = Number(h), low = Number(l), close = Number(c), volume = Number(v || 0);
      if ([open, high, low, close].some((x) => !Number.isFinite(x))) continue;
      bars.push({ time: t, open, high, low, close, adjClose: close, volume: Math.round(volume) });
    }
    if (!bars.length) throw new Error('Stooq returned empty history');
    const last = bars[bars.length - 1];
    const prev = bars.length > 1 ? bars[bars.length - 2] : last;
    const change = last.close - prev.close;
    const changePct = prev.close ? (change / prev.close) * 100 : 0;
    return {
      source: 'Stooq',
      fetchedAt: Date.now(),
      cached: false,
      range,
      interval: stooqInt === 'w' ? '1wk' : stooqInt === 'm' ? '1mo' : '1d',
      isIntraday: false,
      quote: {
        symbol,
        name: symbol,
        shortName: symbol,
        currency: 'USD',
        exchange: 'US',
        exchangeCode: 'US',
        instrumentType: 'EQUITY',
        timezone: 'UTC',
        price: last.close,
        previousClose: prev.close,
        change,
        changePercent: changePct,
        dayHigh: last.high,
        dayLow: last.low,
        volume: last.volume,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
        regularMarketTime: last.time,
        marketState: 'CLOSED',
        validRanges: [],
        firstTradeDate: null,
        priceHint: 2,
      },
      bars,
      events: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

async function handleChart(url, res) {
  const symbol = sanitizeSymbol(url.searchParams.get('symbol'));
  if (!symbol) return sendJson(res, 400, { error: 'Missing or invalid symbol parameter.' });

  const rawP1 = url.searchParams.get('period1');
  const rawP2 = url.searchParams.get('period2');
  const isPeriodQuery = rawP1 != null && rawP2 != null;

  let range = (url.searchParams.get('range') || '1y').toLowerCase();
  if (!VALID_RANGES.has(range)) range = '1y';

  let interval = (url.searchParams.get('interval') || DEFAULT_INTERVAL_FOR_RANGE[range] || '1d').toLowerCase();
  if (!VALID_INTERVALS.has(interval)) interval = DEFAULT_INTERVAL_FOR_RANGE[range] || '1d';

  const forceRefresh = url.searchParams.get('refresh') === '1';
  const encoded = encodeURIComponent(symbol);

  if (isPeriodQuery) {
    const p1 = Math.floor(Number(rawP1));
    const p2 = Math.floor(Number(rawP2));
    if (!Number.isFinite(p1) || !Number.isFinite(p2) || p1 <= 0 || p2 <= p1) {
      return sendJson(res, 400, { error: 'Invalid period1/period2 parameters.' });
    }
    const maxLookback = MAX_LOOKBACK_SEC_BY_INTERVAL[interval];
    const nowSec = Math.floor(Date.now() / 1000);
    const clampedP1 = maxLookback ? Math.max(p1, nowSec - maxLookback) : p1;
    if (clampedP1 >= p2) {
      return sendJson(res, 200, {
        source: 'Yahoo Finance',
        fetchedAt: Date.now(),
        cached: false,
        range,
        interval,
        isIntraday: INTRADAY_INTERVALS.has(interval),
        hasMoreLeft: false,
        quote: null,
        bars: [],
        events: [],
      });
    }

    const cacheKey = `window:${symbol}:${interval}:${clampedP1}:${p2}`;
    if (!forceRefresh) {
      const cached = getCache(cacheKey);
      if (cached) return sendJson(res, 200, { ...cached, cached: true });
    }

    const qs = `period1=${clampedP1}&period2=${p2}&interval=${interval}&events=div%2Csplit&includePrePost=false`;
    try {
      const json = await fetchJsonWithFailover([
        `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
        `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
      ]);
      const data = normalizeYahooChart(json, symbol, range, interval);
      const payload = {
        ...data,
        hasMoreLeft: data.bars.length > 0 && computeHasMoreLeft(data, interval, clampedP1),
      };
      // Completed historical chunks rarely change -> cache for 1 hour; near-live windows -> 30s
      const isHistorical = p2 < nowSec - 86400;
      setCache(cacheKey, payload, isHistorical ? 3_600_000 : 30_000);
      return sendJson(res, 200, payload);
    } catch (err) {
      return sendJson(res, 502, {
        error: err?.message || `Failed to load historical window for ${symbol}`,
        symbol,
      });
    }
  }

  const cacheKey = `chart:${symbol}:${range}:${interval}`;
  if (!forceRefresh) {
    const cached = getCache(cacheKey);
    if (cached) {
      return sendJson(res, 200, { ...cached, cached: true });
    }
  }

  const qs = `range=${range}&interval=${interval}&events=div%2Csplit&includePrePost=false`;
  try {
    const json = await fetchJsonWithFailover([
      `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
    ]);
    const data = normalizeYahooChart(json, symbol, range, interval);
    const payload = {
      ...data,
      hasMoreLeft: computeHasMoreLeft(data, interval, null),
    };
    const ttl = INTRADAY_INTERVALS.has(interval) ? 30_000 : 300_000;
    setCache(cacheKey, payload, ttl);
    return sendJson(res, 200, payload);
  } catch (yahooErr) {
    if (!INTRADAY_INTERVALS.has(interval)) {
      try {
        const data = await fetchStooqFallback(symbol, range, interval);
        const payload = { ...data, hasMoreLeft: false };
        setCache(cacheKey, payload, 300_000);
        return sendJson(res, 200, payload);
      } catch {
        // fall through to Yahoo error
      }
    }
    return sendJson(res, 502, {
      error: yahooErr?.message || `Failed to load market data for ${symbol}`,
      symbol,
    });
  }
}

async function handleSearch(url, res) {
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  if (!q) return sendJson(res, 200, { quotes: [] });

  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = getCache(cacheKey);
  if (cached) return sendJson(res, 200, cached);

  try {
    const enc = encodeURIComponent(q);
    const json = await fetchJsonWithFailover([
      `https://query1.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`,
      `https://query2.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`,
    ]);
    const quotes = normalizeYahooSearch(json);
    const payload = { quotes };
    setCache(cacheKey, payload, 600_000);
    return sendJson(res, 200, payload);
  } catch (err) {
    return sendJson(res, 502, { error: err?.message || 'Search failed', quotes: [] });
  }
}

async function handleQuotes(url, res) {
  const raw = String(url.searchParams.get('symbols') || '');
  const symbols = [...new Set(raw.split(',').map(sanitizeSymbol).filter(Boolean))].slice(0, 20);
  if (!symbols.length) return sendJson(res, 200, { quotes: [] });

  const results = await Promise.all(
    symbols.map(async (symbol) => {
      const cacheKey = `mini:${symbol}`;
      const cached = getCache(cacheKey);
      if (cached) return cached;
      try {
        const enc = encodeURIComponent(symbol);
        const json = await fetchJsonWithFailover([
          `https://query1.finance.yahoo.com/v8/finance/chart/${enc}?range=5d&interval=1d`,
          `https://query2.finance.yahoo.com/v8/finance/chart/${enc}?range=5d&interval=1d`,
        ]);
        const mini = normalizeYahooMiniQuote(json, symbol);
        setCache(cacheKey, mini, 60_000);
        return mini;
      } catch {
        return { symbol, name: symbol, price: null, change: 0, changePercent: 0, currency: 'USD', sparkline: [], priceHint: 2 };
      }
    }),
  );

  return sendJson(res, 200, { quotes: results });
}

async function handleTrending(res) {
  const cacheKey = 'trending:US';
  const cached = getCache(cacheKey);
  if (cached) return sendJson(res, 200, cached);

  try {
    const json = await fetchJsonWithFailover([
      'https://query1.finance.yahoo.com/v1/finance/trending/US?count=10',
      'https://query2.finance.yahoo.com/v1/finance/trending/US?count=10',
    ]);
    const symbols = normalizeYahooTrending(json, 10);
    const payload = { symbols, source: 'Yahoo Finance', fetchedAt: Date.now() };
    setCache(cacheKey, payload, 600_000);
    return sendJson(res, 200, payload);
  } catch (err) {
    return sendJson(res, 502, { error: err?.message || 'Trending lookup failed', symbols: [] });
  }
}

export function createMarketDataMiddleware() {
  return async (req, res, next) => {
    try {
      const rawUrl = req.url || '/';
      if (!rawUrl.startsWith('/api/')) return next ? next() : undefined;

      const url = new URL(rawUrl, 'http://localhost');
      if (url.pathname === '/api/chart') return await handleChart(url, res);
      if (url.pathname === '/api/search') return await handleSearch(url, res);
      if (url.pathname === '/api/trending') return await handleTrending(res);
      if (url.pathname === '/api/quotes') return await handleQuotes(url, res);
      if (url.pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, cacheEntries: cache.size, time: Date.now() });
      }
      return sendJson(res, 404, { error: 'Unknown API endpoint' });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Internal proxy error' });
    }
  };
}
