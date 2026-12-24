// Open-source live market data middleware for Vite dev/preview & standalone Node server.
// Primary: Yahoo Finance v8 Chart API (query1 + query2 failover) & v1 Search API.
// Secondary fallback: Stooq daily CSV (if available).
// Zero API keys required. Includes lightweight in-memory TTL caching.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const VALID_RANGES = new Set([
  '1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max',
]);

const VALID_INTERVALS = new Set([
  '1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo', '3mo',
]);

const INTRADAY_INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h']);

const DEFAULT_INTERVAL_FOR_RANGE = {
  '1d': '5m',
  '5d': '15m',
  '1mo': '1d',
  '3mo': '1d',
  '6mo': '1d',
  'ytd': '1d',
  '1y': '1d',
  '2y': '1d',
  '5y': '1wk',
  '10y': '1wk',
  'max': '1mo',
};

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

function sanitizeSymbol(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.\-^=]/g, '')
    .slice(0, 20);
}

function isWithinRegularOrExtended(meta) {
  const nowSec = Math.floor(Date.now() / 1000);
  const tp = meta?.currentTradingPeriod;
  if (!tp) return 'UNKNOWN';
  if (tp.regular && nowSec >= tp.regular.start && nowSec <= tp.regular.end) return 'OPEN';
  if (tp.pre && nowSec >= tp.pre.start && nowSec <= tp.pre.end) return 'PRE';
  if (tp.post && nowSec >= tp.post.start && nowSec <= tp.post.end) return 'POST';
  return 'CLOSED';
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

function normalizeYahooChart(json, symbol, range, interval) {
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

const MAX_LOOKBACK_SEC_BY_INTERVAL = {
  '1m': 7 * 86400,
  '2m': 59 * 86400,
  '5m': 59 * 86400,
  '15m': 59 * 86400,
  '30m': 59 * 86400,
  '90m': 59 * 86400,
  '60m': 729 * 86400,
  '1h': 729 * 86400,
};

function computeHasMoreLeft(data, interval, requestedPeriod1) {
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
    const quotes = (json?.quotes || [])
      .filter((item) => item?.symbol && item?.quoteType !== 'OPTION')
      .slice(0, 10)
      .map((item) => ({
        symbol: item.symbol,
        name: item.longname || item.shortname || item.symbol,
        exchange: item.exchDisp || item.exchange || '',
        type: item.typeDisp || item.quoteType || '',
        sector: item.sector || '',
      }));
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
        const normalized = normalizeYahooChart(json, symbol, '5d', '1d');
        const mini = {
          symbol: normalized.quote.symbol,
          name: normalized.quote.shortName,
          price: normalized.quote.price,
          change: normalized.quote.change,
          changePercent: normalized.quote.changePercent,
          currency: normalized.quote.currency,
          sparkline: normalized.bars.map((b) => b.close),
          priceHint: normalized.quote.priceHint,
        };
        setCache(cacheKey, mini, 60_000);
        return mini;
      } catch {
        return { symbol, name: symbol, price: null, change: 0, changePercent: 0, currency: 'USD', sparkline: [], priceHint: 2 };
      }
    }),
  );

  return sendJson(res, 200, { quotes: results });
}

export function createMarketDataMiddleware() {
  return async (req, res, next) => {
    try {
      const rawUrl = req.url || '/';
      if (!rawUrl.startsWith('/api/')) return next ? next() : undefined;

      const url = new URL(rawUrl, 'http://localhost');
      if (url.pathname === '/api/chart') return await handleChart(url, res);
      if (url.pathname === '/api/search') return await handleSearch(url, res);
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
