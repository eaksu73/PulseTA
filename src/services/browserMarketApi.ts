// Browser-side Yahoo Finance client for the single-file standalone build.
// Uses an ordered public CORS proxy failover chain with sticky routing,
// cooldowns, JSON shape validation, and memory + sessionStorage TTL caching.

import type { ChartPayload, FundamentalsPayload, MiniQuote, QuoteMeta, SearchResult } from '../types/market';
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
} from './yahooCore.mjs';

interface ProxyEntry {
  name: string;
  wrap: (targetUrl: string) => string;
  timeoutMs?: number;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const SESSION_PREFIX = 'pulseta:cache:';
const MAX_MEM_ENTRIES = 400;
const MAX_SESSION_ENTRIES = 60;
const FETCH_TIMEOUT_MS = 9000;
const PROXY_COOLDOWN_MS = 60_000;

const DEFAULT_PROXIES: ProxyEntry[] = [
  { name: 'proxy.cors.dev', wrap: (u) => `https://proxy.cors.dev/${u}`, timeoutMs: 9000 },
  { name: 'allorigins', wrap: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`, timeoutMs: 15000 },
  { name: 'codetabs', wrap: (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`, timeoutMs: 9000 },
];

function buildProxyList(): ProxyEntry[] {
  const list = [...DEFAULT_PROXIES];
  try {
    const param = new URLSearchParams(window.location.search).get('proxy')?.trim();
    if (param) {
      list.unshift({
        name: 'custom',
        wrap: (u) => `${param}${encodeURIComponent(u)}`,
      });
    }
  } catch {
    // ignore in non-browser or restricted URL contexts
  }
  return list;
}

const proxies: ProxyEntry[] = buildProxyList();
const proxyCooldownUntil: number[] = proxies.map(() => 0);
let preferredProxyIdx = 0;

const memCache = new Map<string, CacheEntry<unknown>>();

function getSessionCache<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry || Date.now() > entry.expiresAt) {
      sessionStorage.removeItem(SESSION_PREFIX + key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function setSessionCache<T>(key: string, entry: CacheEntry<T>): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SESSION_PREFIX)) keys.push(k);
    }
    if (keys.length >= MAX_SESSION_ENTRIES) {
      const toRemove = Math.max(1, keys.length - MAX_SESSION_ENTRIES + 1);
      for (let i = 0; i < toRemove; i++) {
        sessionStorage.removeItem(keys[i]);
      }
    }
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify(entry));
  } catch {
    // ignore quota / file:// restriction errors
  }
}

function getCache<T>(key: string): T | null {
  const entry = memCache.get(key) as CacheEntry<T> | undefined;
  if (entry) {
    if (Date.now() <= entry.expiresAt) return entry.data;
    memCache.delete(key);
  }
  const fromSession = getSessionCache<T>(key);
  if (fromSession != null) {
    memCache.set(key, { data: fromSession, expiresAt: Date.now() + 30_000 });
    return fromSession;
  }
  return null;
}

function setCache<T>(key: string, data: T, ttlMs: number): void {
  if (memCache.size >= MAX_MEM_ENTRIES) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey) memCache.delete(oldestKey);
  }
  const entry: CacheEntry<T> = { data, expiresAt: Date.now() + ttlMs };
  memCache.set(key, entry);
  setSessionCache(key, entry);
}

async function fetchJsonViaProxies(
  targetUrls: string[],
  validator: (json: unknown) => boolean,
): Promise<unknown> {
  const now = Date.now();
  const orderedIndices: number[] = [];
  for (let offset = 0; offset < proxies.length; offset++) {
    orderedIndices.push((preferredProxyIdx + offset) % proxies.length);
  }

  const readyIndices = orderedIndices.filter((i) => proxyCooldownUntil[i] <= now);
  const candidateIndices = readyIndices.length > 0 ? readyIndices : orderedIndices;

  let lastErr: unknown = null;

  for (const proxyIdx of candidateIndices) {
    const proxy = proxies[proxyIdx];
    let proxyFailedHard = false;

    for (const targetUrl of targetUrls) {
      const proxiedUrl = proxy.wrap(targetUrl);
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), proxy.timeoutMs ?? FETCH_TIMEOUT_MS);
      try {
        const resp = await fetch(proxiedUrl, {
          headers: { Accept: 'application/json' },
          signal: ctrl.signal,
        });
        if (!resp.ok) {
          lastErr = new Error(`Proxy ${proxy.name} returned HTTP ${resp.status}`);
          if (resp.status === 401 || resp.status === 403 || resp.status === 429 || resp.status >= 500) {
            proxyFailedHard = true;
          }
          continue;
        }
        const json: unknown = await resp.json();
        if (!validator(json)) {
          lastErr = new Error(`Proxy ${proxy.name} returned unexpected payload`);
          proxyFailedHard = true;
          continue;
        }
        preferredProxyIdx = proxyIdx;
        proxyCooldownUntil[proxyIdx] = 0;
        return json;
      } catch (err) {
        lastErr = err;
        proxyFailedHard = true;
      } finally {
        window.clearTimeout(timer);
      }
    }

    if (proxyFailedHard) {
      proxyCooldownUntil[proxyIdx] = Date.now() + PROXY_COOLDOWN_MS;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('All public CORS proxies failed');
}

const isChartPayload = (json: unknown): boolean =>
  typeof json === 'object' && json !== null && 'chart' in json;

const isSearchPayload = (json: unknown): boolean =>
  typeof json === 'object' &&
  json !== null &&
  Array.isArray((json as { quotes?: unknown }).quotes);

const isTrendingPayload = (json: unknown): boolean =>
  typeof json === 'object' &&
  json !== null &&
  Array.isArray(
    (json as { finance?: { result?: Array<{ quotes?: unknown }> } }).finance?.result?.[0]?.quotes,
  );

const isTimeseriesPayload = (json: unknown): boolean =>
  typeof json === 'object' &&
  json !== null &&
  Array.isArray((json as { timeseries?: { result?: unknown } }).timeseries?.result);

const isInsightsPayload = (json: unknown): boolean =>
  typeof json === 'object' && json !== null && 'finance' in json;

export async function fetchChartDataBrowser(
  rawSymbol: string,
  rawRange: string,
  rawInterval: string,
  refresh = false,
): Promise<ChartPayload> {
  const symbol = sanitizeSymbol(rawSymbol);
  if (!symbol) throw new Error('Missing or invalid symbol parameter.');

  const r = (rawRange || '1y').toLowerCase();
  const range = VALID_RANGES.has(r) ? r : '1y';

  const iv = (rawInterval || DEFAULT_INTERVAL_FOR_RANGE[range] || '1d').toLowerCase();
  const interval = clampIntervalForRange(range, VALID_INTERVALS.has(iv) ? iv : DEFAULT_INTERVAL_FOR_RANGE[range] || '1d');

  const cacheKey = `chart:${symbol}:${range}:${interval}`;
  if (!refresh) {
    const cached = getCache<ChartPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  const encoded = encodeURIComponent(symbol);
  const qs = `range=${range}&interval=${interval}&events=div%2Csplit&includePrePost=false`;
  const json = await fetchJsonViaProxies(
    [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
    ],
    isChartPayload,
  );
  const data = normalizeYahooChart(json, symbol, range, interval);
  const payload: ChartPayload = {
    ...data,
    hasMoreLeft: computeHasMoreLeft(data, interval, null),
  };
  const ttl = INTRADAY_INTERVALS.has(interval) ? 30_000 : 300_000;
  setCache(cacheKey, payload, ttl);
  return payload;
}

export async function fetchChartWindowBrowser(
  rawSymbol: string,
  rawInterval: string,
  period1: number,
  period2: number,
  refresh = false,
): Promise<ChartPayload> {
  const symbol = sanitizeSymbol(rawSymbol);
  if (!symbol) throw new Error('Missing or invalid symbol parameter.');

  const iv = (rawInterval || '1d').toLowerCase();
  const interval = VALID_INTERVALS.has(iv) ? iv : '1d';

  const p1 = Math.floor(Number(period1));
  const p2 = Math.floor(Number(period2));
  if (!Number.isFinite(p1) || !Number.isFinite(p2) || p1 <= 0 || p2 <= p1) {
    throw new Error('Invalid period1/period2 parameters.');
  }

  const maxLookback = MAX_LOOKBACK_SEC_BY_INTERVAL[interval];
  const nowSec = Math.floor(Date.now() / 1000);
  const clampedP1 = maxLookback ? Math.max(p1, nowSec - maxLookback) : p1;
  if (clampedP1 >= p2) {
    return {
      source: 'Yahoo Finance',
      fetchedAt: Date.now(),
      cached: false,
      range: 'custom',
      interval,
      isIntraday: INTRADAY_INTERVALS.has(interval),
      hasMoreLeft: false,
      quote: null as unknown as ChartPayload['quote'],
      bars: [],
      events: [],
    };
  }

  const cacheKey = `window:${symbol}:${interval}:${clampedP1}:${p2}`;
  if (!refresh) {
    const cached = getCache<ChartPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  const encoded = encodeURIComponent(symbol);
  const qs = `period1=${clampedP1}&period2=${p2}&interval=${interval}&events=div%2Csplit&includePrePost=false`;
  const json = await fetchJsonViaProxies(
    [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?${qs}`,
    ],
    isChartPayload,
  );
  const data = normalizeYahooChart(json, symbol, 'custom', interval);
  const payload: ChartPayload = {
    ...data,
    hasMoreLeft: data.bars.length > 0 && computeHasMoreLeft(data, interval, clampedP1),
  };
  const isHistorical = p2 < nowSec - 86400;
  setCache(cacheKey, payload, isHistorical ? 3_600_000 : 30_000);
  return payload;
}

export async function searchSymbolsBrowser(query: string): Promise<SearchResult[]> {
  const q = query.trim().slice(0, 60);
  if (!q) return [];

  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = getCache<SearchResult[]>(cacheKey);
  if (cached) return cached;

  try {
    const enc = encodeURIComponent(q);
    const json = await fetchJsonViaProxies(
      [
        `https://query1.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`,
        `https://query2.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`,
      ],
      isSearchPayload,
    );
    const quotes = normalizeYahooSearch(json);
    setCache(cacheKey, quotes, 600_000);
    return quotes;
  } catch {
    return [];
  }
}

export async function fetchTrendingSymbolsBrowser(): Promise<string[]> {
  const cacheKey = 'trending:US';
  const cached = getCache<string[]>(cacheKey);
  if (cached) return cached;

  try {
    const json = await fetchJsonViaProxies(
      [
        'https://query1.finance.yahoo.com/v1/finance/trending/US?count=10',
        'https://query2.finance.yahoo.com/v1/finance/trending/US?count=10',
      ],
      isTrendingPayload,
    );
    const symbols = normalizeYahooTrending(json, 10);
    if (symbols.length > 0) setCache(cacheKey, symbols, 600_000);
    return symbols;
  } catch {
    return [];
  }
}

export async function fetchMiniQuotesBrowser(rawSymbols: string[]): Promise<MiniQuote[]> {
  const symbols = [...new Set(rawSymbols.map(sanitizeSymbol).filter(Boolean))].slice(0, 20);
  if (!symbols.length) return [];

  const results: MiniQuote[] = new Array(symbols.length);
  const concurrency = 2;
  let nextIdx = 0;

  const worker = async () => {
    while (nextIdx < symbols.length) {
      const idx = nextIdx++;
      const symbol = symbols[idx];
      const cacheKey = `mini:${symbol}`;
      const cached = getCache<MiniQuote>(cacheKey);
      if (cached) {
        results[idx] = cached;
        continue;
      }
      try {
        const enc = encodeURIComponent(symbol);
        const json = await fetchJsonViaProxies(
          [
            `https://query1.finance.yahoo.com/v8/finance/chart/${enc}?range=5d&interval=1d`,
            `https://query2.finance.yahoo.com/v8/finance/chart/${enc}?range=5d&interval=1d`,
          ],
          isChartPayload,
        );
        const mini = normalizeYahooMiniQuote(json, symbol);
        setCache(cacheKey, mini, 60_000);
        results[idx] = mini;
      } catch {
        results[idx] = {
          symbol,
          name: symbol,
          price: null,
          change: 0,
          changePercent: 0,
          currency: 'USD',
          sparkline: [],
          priceHint: 2,
        };
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, symbols.length) }, () => worker()),
  );
  return results;
}

const COMPANY_DESC_RE =
  /\b(company|corporation|corp\.?|inc\.?|conglomerate|bank|financial|fund|etf|trust|airline|manufacturer|retailer|software|semiconductor|pharmaceutical|biotech|energy|telecom|insurer|holding|group|network|platform|automaker|automotive|aerospace|miner|mining|utility|utilities|provider|firm|enterprise)\b/i;

function cleanWikiExtract(raw: string): string {
  return raw
    .replace(/\(\s*[,;]?\s*\)/g, '')
    .replace(/\(\s*[,;]\s*/g, '(')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function fetchWikipediaSummary(
  companyName: string,
  symbol: string,
  instrumentType: string,
): Promise<{ summary: string; url: string | null } | null> {
  const inst = (instrumentType || '').toUpperCase();
  if (inst && inst !== 'EQUITY' && inst !== 'ETF' && inst !== 'MUTUALFUND') return null;
  const query = companyName.trim();
  if (!query || query.toUpperCase() === symbol.toUpperCase()) return null;

  const cacheKey = `wiki:${query.toLowerCase()}`;
  const cached = getCache<{ summary: string; url: string | null }>(cacheKey);
  if (cached) return cached;

  try {
    const searchTerm = inst === 'ETF' ? `${query}` : query;
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(searchTerm)}&gsrlimit=3` +
      `&prop=extracts|info|description&exintro=1&explaintext=1&exsentences=4` +
      `&inprop=url&format=json&origin=*`;

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 6000);
    let json: unknown;
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: ctrl.signal,
      });
      if (!resp.ok) return null;
      json = await resp.json();
    } finally {
      window.clearTimeout(timer);
    }

    const pagesObj = (json as { query?: { pages?: Record<string, {
      index?: number;
      title?: string;
      description?: string;
      extract?: string;
      fullurl?: string;
    }> } })?.query?.pages;
    if (!pagesObj) return null;

    const pages = Object.values(pagesObj).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    const coreToken = query
      .replace(/\b(inc|corp|corporation|ltd|limited|llc|plc|nv|sa|se|ag|co|holdings?|group|the)\b\.?/gi, '')
      .trim()
      .split(/\s+/)[0]
      ?.toLowerCase();

    const best = pages.find((p) => {
      const extract = (p.extract || '').trim();
      if (extract.length < 40 || /\bmay refer to:/i.test(extract)) return false;
      const title = (p.title || '').toLowerCase();
      const desc = p.description || '';
      const matchesName = coreToken && coreToken.length >= 2 && title.includes(coreToken);
      const looksLikeCompany = COMPANY_DESC_RE.test(desc) || COMPANY_DESC_RE.test(extract.slice(0, 220));
      return matchesName && looksLikeCompany;
    });

    if (!best?.extract) return null;
    const result = {
      summary: cleanWikiExtract(best.extract),
      url: best.fullurl || null,
    };
    setCache(cacheKey, result, 24 * 60 * 60_000);
    return result;
  } catch {
    return null;
  }
}

export async function fetchFundamentalsBrowser(
  rawSymbol: string,
  metaFallback?: Partial<QuoteMeta> | null,
  refresh = false,
): Promise<FundamentalsPayload> {
  const symbol = sanitizeSymbol(rawSymbol);
  if (!symbol) throw new Error('Missing or invalid symbol parameter.');

  const cacheKey = `fundamentals:${symbol}`;
  if (!refresh) {
    const cached = getCache<FundamentalsPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  const enc = encodeURIComponent(symbol);
  const nowSec = Math.floor(Date.now() / 1000) + 86400 * 30;
  const period1 = Math.floor(Date.now() / 1000) - 5 * 365 * 86400;
  const tsTypes = FUNDAMENTAL_TS_TYPES.join(',');

  const [tsRes, searchRes, insRes] = await Promise.allSettled([
    fetchJsonViaProxies(
      [
        `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${enc}?type=${tsTypes}&period1=${period1}&period2=${nowSec}`,
        `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${enc}?type=${tsTypes}&period1=${period1}&period2=${nowSec}`,
      ],
      isTimeseriesPayload,
    ),
    fetchJsonViaProxies(
      [
        `https://query1.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=5&newsCount=0`,
        `https://query2.finance.yahoo.com/v1/finance/search?q=${enc}&quotesCount=5&newsCount=0`,
      ],
      isSearchPayload,
    ),
    fetchJsonViaProxies(
      [
        `https://query1.finance.yahoo.com/ws/insights/v1/finance/insights?symbol=${enc}`,
        `https://query2.finance.yahoo.com/ws/insights/v1/finance/insights?symbol=${enc}`,
      ],
      isInsightsPayload,
    ),
  ]);

  const timeseriesJson = tsRes.status === 'fulfilled' ? tsRes.value : null;
  const searchJson = searchRes.status === 'fulfilled' ? searchRes.value : null;
  const insightsJson = insRes.status === 'fulfilled' ? insRes.value : null;

  if (!timeseriesJson && !searchJson && !insightsJson) {
    throw new Error(`Unable to fetch fundamentals for ${symbol} via standalone CORS proxies.`);
  }

  const payload = normalizeYahooFundamentals({
    symbol,
    timeseriesJson,
    searchJson,
    insightsJson,
    metaFallback,
    coverage: 'partial',
    source: 'Yahoo Finance (Standalone)',
    missingNote:
      'Executives, next earnings date, and analyst targets require server mode.',
  });

  // Enrich company/fund bio directly from Wikipedia's CORS-enabled API (zero proxy, zero key)
  if (!payload.profile.summary) {
    const wiki = await fetchWikipediaSummary(
      payload.profile.name,
      payload.profile.symbol,
      payload.profile.instrumentType,
    );
    if (wiki) {
      payload.profile.summary = wiki.summary;
      payload.profile.summarySource = 'Wikipedia';
      payload.profile.summaryUrl = wiki.url;
    }
  }

  if (payload.profile.summary && insightsJson) {
    payload.missingNote =
      'Bio via Wikipedia · Statements & valuation via standalone proxy. Individual Wall Street firm ratings, executives, and earnings dates require server mode.';
  } else if (payload.profile.summary) {
    payload.missingNote =
      'Bio via Wikipedia · Statements via standalone proxy. Executives, earnings date, and analyst targets require server mode.';
  } else {
    payload.missingNote =
      'Financial statements & derived ratios via standalone proxy. Full company bio, executives, earnings date, and analyst targets require server mode.';
  }

  setCache(cacheKey, payload, 1_800_000);
  return payload;
}
