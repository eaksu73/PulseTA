// Open-source live market data middleware for Vite dev/preview & standalone Node server.
// Primary: Yahoo Finance v8 Chart API (query1 + query2 failover) & v1 Search API.
// Secondary fallback: Stooq daily CSV (if available).
// Zero API keys required. Includes lightweight in-memory TTL caching.

import {
  DEFAULT_INTERVAL_FOR_RANGE,
  FUNDAMENTAL_TS_TYPES,
  INTRADAY_INTERVALS,
  MAX_LOOKBACK_SEC_BY_INTERVAL,
  VALID_INTERVALS,
  VALID_RANGES,
  clampIntervalForRange,
  computeHasMoreLeft,
  normalizeYahooChart,
  normalizeYahooFundamentals,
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
  if (!isPeriodQuery) interval = clampIntervalForRange(range, interval);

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
      error: `Unable to load chart data for ${symbol} (${range}/${interval}). Try a different interval or retry.`,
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

// Cached Yahoo Finance session cookie + crumb for v10/finance/quoteSummary
let yahooSession = { cookie: '', crumb: '', expiresAt: 0 };
let yahooSessionInflight = null;

async function getYahooCrumbSession(force = false) {
  if (!force && yahooSession.crumb && yahooSession.cookie && Date.now() < yahooSession.expiresAt) {
    return yahooSession;
  }
  if (yahooSessionInflight) return yahooSessionInflight;

  yahooSessionInflight = (async () => {
    try {
      const c1 = await fetch('https://fc.yahoo.com/', {
        headers: { 'User-Agent': UA },
        redirect: 'manual',
        signal: AbortSignal.timeout(7000),
      });
      const setCookies =
        typeof c1.headers.getSetCookie === 'function'
          ? c1.headers.getSetCookie()
          : [c1.headers.get('set-cookie')].filter(Boolean);
      const cookie = setCookies.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ');
      if (!cookie) throw new Error('No Yahoo session cookie received');

      let crumb = '';
      for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
        const c2 = await fetch(`https://${host}/v1/test/getcrumb`, {
          headers: { 'User-Agent': UA, Cookie: cookie },
          signal: AbortSignal.timeout(7000),
        });
        if (!c2.ok) continue;
        const text = (await c2.text()).trim();
        if (text && !text.startsWith('{') && !text.startsWith('<')) {
          crumb = text;
          break;
        }
      }
      if (!crumb) throw new Error('Failed to fetch Yahoo crumb');

      yahooSession = { cookie, crumb, expiresAt: Date.now() + 20 * 60_000 };
      return yahooSession;
    } finally {
      yahooSessionInflight = null;
    }
  })();

  return yahooSessionInflight;
}

async function fetchQuoteSummary(symbol) {
  const modules =
    'assetProfile,summaryDetail,financialData,defaultKeyStatistics,price,calendarEvents,recommendationTrend,upgradeDowngradeHistory,earnings,earningsHistory,earningsTrend';
  const enc = encodeURIComponent(symbol);

  for (let attempt = 0; attempt < 2; attempt++) {
    const sess = await getYahooCrumbSession(attempt === 1);
    const crumbEnc = encodeURIComponent(sess.crumb);
    let lastStatus = 0;
    for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
      const url = `https://${host}/v10/finance/quoteSummary/${enc}?modules=${modules}&crumb=${crumbEnc}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const resp = await fetch(url, {
          headers: {
            'User-Agent': UA,
            Accept: 'application/json',
            Cookie: sess.cookie,
          },
          signal: ctrl.signal,
        });
        lastStatus = resp.status;
        if (resp.status === 401 || resp.status === 403) {
          // Force crumb refresh on next attempt
          yahooSession = { cookie: '', crumb: '', expiresAt: 0 };
          break;
        }
        if (!resp.ok) continue;
        return await resp.json();
      } finally {
        clearTimeout(timer);
      }
    }
    if (lastStatus !== 401 && lastStatus !== 403) {
      throw new Error(`quoteSummary failed (HTTP ${lastStatus || 'network'})`);
    }
  }
  throw new Error('quoteSummary unauthorized after crumb refresh');
}

async function handleFundamentals(url, res) {
  const symbol = sanitizeSymbol(url.searchParams.get('symbol'));
  if (!symbol) return sendJson(res, 400, { error: 'Missing or invalid symbol parameter.' });

  const forceRefresh = url.searchParams.get('refresh') === '1';
  const cacheKey = `fundamentals:${symbol}`;
  if (!forceRefresh) {
    const cached = getCache(cacheKey);
    if (cached) return sendJson(res, 200, { ...cached, cached: true });
  }

  const enc = encodeURIComponent(symbol);
  const nowSec = Math.floor(Date.now() / 1000) + 86400 * 30;
  const period1 = Math.floor(Date.now() / 1000) - 5 * 365 * 86400;
  const tsTypes = FUNDAMENTAL_TS_TYPES.join(',');

  const [qsRes, tsRes, insRes] = await Promise.allSettled([
    fetchQuoteSummary(symbol),
    fetchJsonWithFailover([
      `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${enc}?type=${tsTypes}&period1=${period1}&period2=${nowSec}`,
      `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${enc}?type=${tsTypes}&period1=${period1}&period2=${nowSec}`,
    ]),
    fetchJsonWithFailover([
      `https://query1.finance.yahoo.com/ws/insights/v1/finance/insights?symbol=${enc}`,
      `https://query2.finance.yahoo.com/ws/insights/v1/finance/insights?symbol=${enc}`,
    ]),
  ]);

  const quoteSummaryJson = qsRes.status === 'fulfilled' ? qsRes.value : null;
  const timeseriesJson = tsRes.status === 'fulfilled' ? tsRes.value : null;
  const insightsJson = insRes.status === 'fulfilled' ? insRes.value : null;

  if (!quoteSummaryJson && !timeseriesJson) {
    const errMsg =
      qsRes.status === 'rejected'
        ? qsRes.reason?.message
        : tsRes.status === 'rejected'
          ? tsRes.reason?.message
          : `Failed to load fundamentals for ${symbol}`;
    return sendJson(res, 502, { error: errMsg, symbol });
  }

  let searchJson = null;
  if (!quoteSummaryJson) {
    try {
      searchJson = await fetchJsonWithFailover([
        `https://query1.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=5&newsCount=0`,
        `https://query2.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=5&newsCount=0`,
      ]);
    } catch {
      // non-fatal
    }
  }

  const isFull = Boolean(quoteSummaryJson);
  const payload = normalizeYahooFundamentals({
    symbol,
    quoteSummaryJson,
    timeseriesJson,
    searchJson,
    insightsJson,
    coverage: isFull ? 'full' : 'partial',
    source: 'Yahoo Finance',
    missingNote: isFull
      ? null
      : 'Full company profile and analyst targets were temporarily unavailable; showing financial statements.',
  });

  setCache(cacheKey, payload, 1_800_000);
  return sendJson(res, 200, payload);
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
      if (url.pathname === '/api/fundamentals') return await handleFundamentals(url, res);
      if (url.pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, cacheEntries: cache.size, time: Date.now() });
      }
      return sendJson(res, 404, { error: 'Unknown API endpoint' });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Internal proxy error' });
    }
  };
}
