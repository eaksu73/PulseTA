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

export const ALLOWED_RANGES_BY_INTERVAL = {
  '1m': new Set(['1d', '5d']),
  '2m': new Set(['1d', '5d', '1mo']),
  '5m': new Set(['1d', '5d', '1mo']),
  '15m': new Set(['1d', '5d', '1mo']),
  '30m': new Set(['1d', '5d', '1mo']),
  '90m': new Set(['1d', '5d', '1mo']),
  '60m': new Set(['1d', '5d', '1mo', '3mo', '6mo', 'ytd', '1y', '2y']),
  '1h': new Set(['1d', '5d', '1mo', '3mo', '6mo', 'ytd', '1y', '2y']),
  '1d': new Set(['5d', '1mo', '3mo', '6mo', 'ytd', '1y', '2y', '5y', '10y', 'max']),
  '5d': new Set(['1mo', '3mo', '6mo', 'ytd', '1y', '2y', '5y', '10y', 'max']),
  '1wk': new Set(['1mo', '3mo', '6mo', 'ytd', '1y', '2y', '5y', '10y', 'max']),
  '1mo': new Set(['3mo', '6mo', 'ytd', '1y', '2y', '5y', '10y', 'max']),
  '3mo': new Set(['1y', '2y', '5y', '10y', 'max']),
};

export const INTERVAL_MAX_RANGE_HINT = {
  '1m': '≤5D',
  '2m': '≤1M',
  '5m': '≤1M',
  '15m': '≤1M',
  '30m': '≤1M',
  '90m': '≤1M',
  '60m': '≤2Y',
  '1h': '≤2Y',
  '1d': '≥5D',
  '5d': '≥1M',
  '1wk': '≥1M',
  '1mo': '≥3M',
  '3mo': '≥1Y',
};

export function isIntervalAllowedForRange(range, interval) {
  const r = String(range || '').toLowerCase();
  const iv = String(interval || '').toLowerCase();
  const allowed = ALLOWED_RANGES_BY_INTERVAL[iv];
  return allowed ? allowed.has(r) : false;
}

export function getAllowedIntervalsForRange(range) {
  const r = String(range || '').toLowerCase();
  return Object.keys(ALLOWED_RANGES_BY_INTERVAL).filter((iv) =>
    ALLOWED_RANGES_BY_INTERVAL[iv].has(r),
  );
}

export function clampIntervalForRange(range, interval) {
  const r = String(range || '1y').toLowerCase();
  const iv = String(interval || '').toLowerCase();
  if (VALID_INTERVALS.has(iv) && isIntervalAllowedForRange(r, iv)) return iv;
  return DEFAULT_INTERVAL_FOR_RANGE[r] || '1d';
}

export function getWarmupLookbackSeconds(interval, warmupBars = 220) {
  const iv = String(interval || '1d').toLowerCase();
  const scale = Math.max(0.25, Number(warmupBars) / 220 || 1);
  let baseSec = 330 * 86400;
  switch (iv) {
    case '1d':
      baseSec = 330 * 86400;
      break;
    case '5d':
    case '1wk':
      baseSec = 230 * 7 * 86400;
      break;
    case '1mo':
      baseSec = 220 * 31 * 86400;
      break;
    case '3mo':
      baseSec = 60 * 365 * 86400;
      break;
    case '60m':
    case '1h':
      baseSec = 60 * 86400;
      break;
    case '15m':
    case '30m':
    case '90m':
      baseSec = 25 * 86400;
      break;
    case '5m':
    case '2m':
      baseSec = 10 * 86400;
      break;
    case '1m':
      baseSec = 3 * 86400;
      break;
    default:
      baseSec = 330 * 86400;
      break;
  }
  return Math.round(baseSec * scale);
}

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

  // Merge Yahoo's trailing live-day snapshot into the active weekly/monthly bar
  // so 1W/1M charts don't overwrite full-period OHLC & volume with a single day.
  if (bars.length >= 2) {
    const prev = bars[bars.length - 2];
    const last = bars[bars.length - 1];
    if (interval === '1wk') {
      const weekOf = (t) => Math.floor((t - 345600) / 604800); // Monday-anchored UTC week
      if (weekOf(prev.time) === weekOf(last.time) || last.time - prev.time < 5 * 86400) {
        prev.high = Math.max(prev.high, last.high);
        prev.low = Math.min(prev.low, last.low);
        prev.close = last.close;
        prev.adjClose = last.adjClose;
        prev.volume = Math.max(prev.volume, last.volume);
        bars.pop();
      }
    } else if (interval === '1mo') {
      const dp = new Date(prev.time * 1000);
      const dl = new Date(last.time * 1000);
      if (dp.getUTCFullYear() === dl.getUTCFullYear() && dp.getUTCMonth() === dl.getUTCMonth()) {
        prev.high = Math.max(prev.high, last.high);
        prev.low = Math.min(prev.low, last.low);
        prev.close = last.close;
        prev.adjClose = last.adjClose;
        prev.volume = Math.max(prev.volume, last.volume);
        bars.pop();
      }
    } else if (
      INTRADAY_INTERVALS.has(interval) &&
      last.volume === 0 &&
      last.open === last.high &&
      last.high === last.low &&
      last.low === last.close &&
      last.time - prev.time < 3600
    ) {
      prev.high = Math.max(prev.high, last.close);
      prev.low = Math.min(prev.low, last.close);
      prev.close = last.close;
      prev.adjClose = last.adjClose;
      bars.pop();
    }
  }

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

// Verified crumb-free keys for Yahoo Finance fundamentals-timeseries API.
// Note: TotalRevenue returns empty for equities like AAPL; OperatingRevenue holds revenue.
export const FUNDAMENTAL_TS_ANNUAL_TYPES = [
  'annualOperatingRevenue',
  'annualTotalRevenue',
  'annualGrossProfit',
  'annualOperatingIncome',
  'annualEBIT',
  'annualNormalizedEBITDA',
  'annualNetIncome',
  'annualNetIncomeCommonStockholders',
  'annualResearchAndDevelopment',
  'annualInterestExpense',
  'annualTaxProvision',
  'annualOrdinarySharesNumber',
  'annualTotalAssets',
  'annualCurrentAssets',
  'annualTotalLiabilitiesNetMinorityInterest',
  'annualCurrentLiabilities',
  'annualStockholdersEquity',
  'annualTotalDebt',
  'annualNetDebt',
  'annualCashCashEquivalentsAndShortTermInvestments',
  'annualCashAndCashEquivalents',
  'annualWorkingCapital',
  'annualOperatingCashFlow',
  'annualCapitalExpenditure',
  'annualFreeCashFlow',
];

export const FUNDAMENTAL_TS_QUARTERLY_TYPES = [
  'quarterlyOperatingRevenue',
  'quarterlyTotalRevenue',
  'quarterlyGrossProfit',
  'quarterlyOperatingIncome',
  'quarterlyEBIT',
  'quarterlyNormalizedEBITDA',
  'quarterlyNetIncome',
  'quarterlyResearchAndDevelopment',
  'quarterlyInterestExpense',
  'quarterlyTaxProvision',
  'quarterlyOrdinarySharesNumber',
  'quarterlyTotalAssets',
  'quarterlyCurrentAssets',
  'quarterlyTotalLiabilitiesNetMinorityInterest',
  'quarterlyCurrentLiabilities',
  'quarterlyTotalDebt',
  'quarterlyNetDebt',
  'quarterlyStockholdersEquity',
  'quarterlyCashCashEquivalentsAndShortTermInvestments',
  'quarterlyCashAndCashEquivalents',
  'quarterlyWorkingCapital',
  'quarterlyOperatingCashFlow',
  'quarterlyCapitalExpenditure',
  'quarterlyFreeCashFlow',
];

export const FUNDAMENTAL_TS_TYPES = [
  ...FUNDAMENTAL_TS_ANNUAL_TYPES,
  ...FUNDAMENTAL_TS_QUARTERLY_TYPES,
];

function rawNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object' && 'raw' in v) {
    const n = Number(v.raw);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanStr(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

function formatPeriodLabel(asOfDate, periodType) {
  const m = /^(\d{4})-(\d{2})/.exec(String(asOfDate || ''));
  if (!m) return String(asOfDate || '');
  const yy = m[1].slice(2);
  if (periodType === 'annual') return `FY${yy}`;
  const month = Number(m[2]);
  const q = Math.min(4, Math.max(1, Math.ceil(month / 3)));
  return `Q${q} '${yy}`;
}

function parseTimeseriesPeriods(tsJson, periodType) {
  const prefix = periodType === 'annual' ? 'annual' : 'quarterly';
  const results = tsJson?.timeseries?.result;
  if (!Array.isArray(results)) return { currency: 'USD', periods: [] };

  const fieldMap = {
    OperatingRevenue: 'revenue',
    TotalRevenue: 'revenueAlt',
    GrossProfit: 'grossProfit',
    OperatingIncome: 'operatingIncome',
    EBIT: 'ebit',
    NormalizedEBITDA: 'ebitda',
    NetIncome: 'netIncome',
    NetIncomeCommonStockholders: 'netIncomeCommon',
    ResearchAndDevelopment: 'researchAndDevelopment',
    InterestExpense: 'interestExpense',
    TaxProvision: 'taxProvision',
    OrdinarySharesNumber: 'shares',
    TotalAssets: 'totalAssets',
    CurrentAssets: 'currentAssets',
    TotalLiabilitiesNetMinorityInterest: 'totalLiabilities',
    CurrentLiabilities: 'currentLiabilities',
    StockholdersEquity: 'stockholdersEquity',
    TotalDebt: 'totalDebt',
    NetDebt: 'netDebt',
    CashCashEquivalentsAndShortTermInvestments: 'cashAndShortTerm',
    CashAndCashEquivalents: 'cash',
    WorkingCapital: 'workingCapital',
    OperatingCashFlow: 'operatingCashFlow',
    CapitalExpenditure: 'capitalExpenditure',
    FreeCashFlow: 'freeCashFlow',
  };

  const byDate = new Map();
  let detectedCurrency = null;

  for (const item of results) {
    const typeKey = item?.meta?.type?.[0];
    if (!typeKey || !typeKey.startsWith(prefix)) continue;
    const suffix = typeKey.slice(prefix.length);
    const destField = fieldMap[suffix];
    if (!destField) continue;
    const rows = item[typeKey];
    if (!Array.isArray(rows)) continue;

    for (const row of rows) {
      const asOfDate = cleanStr(row?.asOfDate);
      const val = rawNum(row?.reportedValue);
      if (!asOfDate || val == null) continue;
      if (!detectedCurrency && cleanStr(row?.currencyCode)) {
        detectedCurrency = cleanStr(row.currencyCode);
      }
      let bucket = byDate.get(asOfDate);
      if (!bucket) {
        bucket = { asOfDate, currency: cleanStr(row?.currencyCode) || detectedCurrency || 'USD' };
        byDate.set(asOfDate, bucket);
      }
      bucket[destField] = val;
    }
  }

  const dates = Array.from(byDate.keys()).sort();
  const periods = dates
    .map((asOfDate) => {
      const b = byDate.get(asOfDate);
      const revenue = b.revenue ?? b.revenueAlt ?? null;
      const netIncome = b.netIncome ?? b.netIncomeCommon ?? null;
      const shares = b.shares ?? null;
      const eps =
        netIncome != null && shares != null && shares > 0
          ? Number((netIncome / shares).toFixed(2))
          : null;
      return {
        asOfDate,
        periodLabel: formatPeriodLabel(asOfDate, periodType),
        periodType,
        currency: b.currency || detectedCurrency || 'USD',
        revenue,
        grossProfit: b.grossProfit ?? null,
        operatingIncome: b.operatingIncome ?? null,
        ebit: b.ebit ?? null,
        ebitda: b.ebitda ?? null,
        netIncome,
        researchAndDevelopment: b.researchAndDevelopment ?? null,
        interestExpense: b.interestExpense ?? null,
        taxProvision: b.taxProvision ?? null,
        shares,
        eps,
        totalAssets: b.totalAssets ?? null,
        currentAssets: b.currentAssets ?? null,
        totalLiabilities: b.totalLiabilities ?? null,
        currentLiabilities: b.currentLiabilities ?? null,
        stockholdersEquity: b.stockholdersEquity ?? null,
        totalDebt: b.totalDebt ?? null,
        netDebt:
          b.netDebt != null
            ? b.netDebt
            : b.totalDebt != null && (b.cashAndShortTerm ?? b.cash) != null
              ? b.totalDebt - (b.cashAndShortTerm ?? b.cash)
              : null,
        cashAndShortTerm: b.cashAndShortTerm ?? b.cash ?? null,
        cash: b.cash ?? null,
        workingCapital: b.workingCapital ?? null,
        operatingCashFlow: b.operatingCashFlow ?? null,
        capitalExpenditure: b.capitalExpenditure ?? null,
        freeCashFlow: b.freeCashFlow ?? null,
      };
    })
    .filter((p) => p.revenue != null || p.netIncome != null || p.totalAssets != null || p.freeCashFlow != null);

  return { currency: detectedCurrency || 'USD', periods };
}

function growthRatio(curr, prev) {
  if (curr == null || prev == null || prev === 0) return null;
  return (curr - prev) / Math.abs(prev);
}

export function classifyAnalystGrade(rawGrade) {
  const g = String(rawGrade || '').trim().toLowerCase();
  if (!g) return 'unknown';
  if (
    /\b(strong\s*buy|outperform|overweight|buy|positive|accumulate|market\s*outperform|sector\s*outperform|top\s*pick|long[\s-]*term\s*buy|add)\b/.test(g)
  ) {
    return 'buy';
  }
  if (
    /\b(strong\s*sell|underperform|underweight|sell|negative|reduce|market\s*underperform|sector\s*underperform)\b/.test(g)
  ) {
    return 'sell';
  }
  if (
    /\b(hold|neutral|equal[\s-]*weight|in[\s-]*line|market\s*perform|sector\s*perform|peer\s*perform|perform|mixed)\b/.test(g)
  ) {
    return 'hold';
  }
  return 'unknown';
}

function periodSortKey(period) {
  const p = String(period || '').toLowerCase();
  if (p === '0m') return 0;
  const m = /^(-?\d+)m$/.exec(p);
  return m ? Number(m[1]) : -99;
}

function parseInsightsResearch(insightsJson, symbol, companyName) {
  const raw = insightsJson?.finance?.result;
  const res = Array.isArray(raw) ? raw[0] : raw;
  if (!res || typeof res !== 'object') return null;

  const valObj = res.instrumentInfo?.valuation;
  const valDesc = cleanStr(valObj?.description);
  const valuation = valDesc
    ? {
        description: valDesc,
        provider: cleanStr(valObj?.provider) || 'Trading Central',
      }
    : null;

  const reports = Array.isArray(res.reports) ? res.reports : [];
  const symUpper = sanitizeSymbol(symbol);
  const firstWord = String(companyName || '')
    .replace(/\b(inc|corp|corporation|ltd|limited|llc|plc|nv|sa|se|oyj|ag|co|holdings?|group|the)\b\.?/gi, '')
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase();

  let picked = reports.find((r) => {
    const title = String(r?.title || r?.reportTitle || '');
    const summary = cleanStr(r?.summary || r?.reportTitle);
    if (!summary) return false;
    return /analyst report/i.test(title) && (
      title.toUpperCase().includes(symUpper) ||
      (firstWord && firstWord.length >= 3 && title.toLowerCase().includes(firstWord))
    );
  });
  if (!picked) {
    picked = reports.find((r) => {
      const title = String(r?.title || r?.reportTitle || '');
      return cleanStr(r?.summary) && /analyst report/i.test(title);
    });
  }
  if (!picked) {
    picked = reports.find((r) => cleanStr(r?.summary));
  }

  const argusReport = picked
    ? {
        title: cleanStr(picked.title || picked.reportTitle) || 'Research Report',
        summary: cleanStr(picked.summary) || '',
        publishedOn: cleanStr(picked.publishedOn || picked.reportDate),
      }
    : null;

  if (!valuation && !argusReport) return null;
  return { valuation, argusReport };
}

export function normalizeYahooFundamentals({
  symbol,
  quoteSummaryJson = null,
  timeseriesJson = null,
  searchJson = null,
  insightsJson = null,
  metaFallback = null,
  coverage = 'full',
  source = 'Yahoo Finance',
  missingNote = null,
}) {
  const qs = quoteSummaryJson?.quoteSummary?.result?.[0] || null;
  const ap = qs?.assetProfile || null;
  const sd = qs?.summaryDetail || null;
  const fd = qs?.financialData || null;
  const ks = qs?.defaultKeyStatistics || null;
  const pr = qs?.price || null;
  const ce = qs?.calendarEvents || null;
  const rt = qs?.recommendationTrend?.trend?.[0] || null;

  // Match exact symbol from searchJson when available (single-file sector/industry fallback)
  const searchQuotes = Array.isArray(searchJson?.quotes) ? searchJson.quotes : [];
  const exactSearch =
    searchQuotes.find((q) => sanitizeSymbol(q?.symbol) === sanitizeSymbol(symbol)) ||
    searchQuotes[0] ||
    null;

  const annualParsed = parseTimeseriesPeriods(timeseriesJson, 'annual');
  const quarterlyParsed = parseTimeseriesPeriods(timeseriesJson, 'quarterly');
  const annual = annualParsed.periods;
  const quarterly = quarterlyParsed.periods;
  const latestA = annual.length > 0 ? annual[annual.length - 1] : null;
  const prevA = annual.length > 1 ? annual[annual.length - 2] : null;

  const currency =
    cleanStr(pr?.currency) ||
    cleanStr(fd?.financialCurrency) ||
    cleanStr(metaFallback?.currency) ||
    annualParsed.currency ||
    'USD';

  const officersRaw = Array.isArray(ap?.companyOfficers) ? ap.companyOfficers : [];
  const officers = officersRaw.slice(0, 8).map((o) => ({
    name: cleanStr(o?.name) || '—',
    title: cleanStr(o?.title) || '—',
    age: rawNum(o?.age),
    totalPay: rawNum(o?.totalPay),
    exercisedValue: rawNum(o?.exercisedValue),
  }));
  const ceoObj = officers.find((o) => /\bCEO\b|Chief Executive/i.test(o.title)) || officers[0] || null;

  const instrumentType =
    cleanStr(pr?.quoteType) ||
    cleanStr(exactSearch?.quoteType) ||
    cleanStr(metaFallback?.instrumentType) ||
    'EQUITY';

  const profile = {
    symbol: cleanStr(pr?.symbol) || sanitizeSymbol(symbol),
    name:
      cleanStr(pr?.longName) ||
      cleanStr(pr?.shortName) ||
      cleanStr(exactSearch?.longname) ||
      cleanStr(exactSearch?.shortname) ||
      cleanStr(metaFallback?.name) ||
      sanitizeSymbol(symbol),
    shortName:
      cleanStr(pr?.shortName) ||
      cleanStr(exactSearch?.shortname) ||
      cleanStr(metaFallback?.shortName) ||
      sanitizeSymbol(symbol),
    instrumentType,
    exchange:
      cleanStr(pr?.exchangeName) ||
      cleanStr(exactSearch?.exchDisp) ||
      cleanStr(exactSearch?.exchange) ||
      cleanStr(metaFallback?.exchange) ||
      '',
    currency,
    sector: cleanStr(ap?.sector) || cleanStr(exactSearch?.sectorDisp) || cleanStr(exactSearch?.sector),
    industry: cleanStr(ap?.industry) || cleanStr(exactSearch?.industryDisp) || cleanStr(exactSearch?.industry),
    website: cleanStr(ap?.website),
    summary: cleanStr(ap?.longBusinessSummary),
    address: cleanStr(ap?.address1),
    city: cleanStr(ap?.city),
    state: cleanStr(ap?.state),
    country: cleanStr(ap?.country),
    phone: cleanStr(ap?.phone),
    fullTimeEmployees: rawNum(ap?.fullTimeEmployees),
    ceo: ceoObj ? ceoObj.name : null,
    officers,
    category: cleanStr(ks?.category),
    fundFamily: cleanStr(ks?.fundFamily),
  };

  // Price & derived valuation fallbacks (especially useful in partial single-file mode)
  const price = rawNum(pr?.regularMarketPrice) ?? rawNum(fd?.currentPrice) ?? rawNum(metaFallback?.price);
  const shares = rawNum(ks?.sharesOutstanding) ?? latestA?.shares ?? null;
  const derivedMarketCap = price != null && shares != null && shares > 0 ? price * shares : null;
  const marketCap = rawNum(sd?.marketCap) ?? rawNum(pr?.marketCap) ?? derivedMarketCap;

  const derivedEps = latestA?.eps ?? null;
  const trailingEps = rawNum(ks?.trailingEps) ?? derivedEps;
  const derivedPE =
    price != null && trailingEps != null && trailingEps > 0 ? price / trailingEps : null;
  const trailingPE = rawNum(sd?.trailingPE) ?? derivedPE;

  const totalRevenue = rawNum(fd?.totalRevenue) ?? latestA?.revenue ?? null;
  const totalDebt = rawNum(fd?.totalDebt) ?? latestA?.totalDebt ?? null;
  const totalCash = rawNum(fd?.totalCash) ?? latestA?.cashAndShortTerm ?? null;
  const derivedEV =
    marketCap != null && totalDebt != null && totalCash != null
      ? marketCap + totalDebt - totalCash
      : null;
  const enterpriseValue = rawNum(ks?.enterpriseValue) ?? derivedEV;

  const derivedPB =
    marketCap != null && latestA?.stockholdersEquity != null && latestA.stockholdersEquity > 0
      ? marketCap / latestA.stockholdersEquity
      : null;
  const derivedPS =
    marketCap != null && totalRevenue != null && totalRevenue > 0
      ? marketCap / totalRevenue
      : null;
  const derivedEvToEbitda =
    enterpriseValue != null && latestA?.ebitda != null && latestA.ebitda > 0
      ? enterpriseValue / latestA.ebitda
      : null;

  // Yahoo financialData.debtToEquity is expressed as percentage (e.g., 147.25 = 1.47x).
  const qsDte = rawNum(fd?.debtToEquity);
  const derivedDte =
    latestA?.totalDebt != null && latestA?.stockholdersEquity != null && latestA.stockholdersEquity > 0
      ? latestA.totalDebt / latestA.stockholdersEquity
      : null;

  const derivedGrossMargin =
    latestA?.grossProfit != null && latestA?.revenue != null && latestA.revenue > 0
      ? latestA.grossProfit / latestA.revenue
      : null;
  const derivedOpMargin =
    latestA?.operatingIncome != null && latestA?.revenue != null && latestA.revenue > 0
      ? latestA.operatingIncome / latestA.revenue
      : null;
  const derivedNetMargin =
    latestA?.netIncome != null && latestA?.revenue != null && latestA.revenue > 0
      ? latestA.netIncome / latestA.revenue
      : null;
  const derivedRoe =
    latestA?.netIncome != null && latestA?.stockholdersEquity != null && latestA.stockholdersEquity > 0
      ? latestA.netIncome / latestA.stockholdersEquity
      : null;
  const derivedRoa =
    latestA?.netIncome != null && latestA?.totalAssets != null && latestA.totalAssets > 0
      ? latestA.netIncome / latestA.totalAssets
      : null;
  const derivedCurrentRatio =
    latestA?.currentAssets != null && latestA?.currentLiabilities != null && latestA.currentLiabilities > 0
      ? latestA.currentAssets / latestA.currentLiabilities
      : null;

  const earningsDates = Array.isArray(ce?.earnings?.earningsDate) ? ce.earnings.earningsDate : [];
  const nextEarningsDate = rawNum(earningsDates[0]);
  const exDividendDate = rawNum(sd?.exDividendDate) ?? rawNum(ce?.exDividendDate);

  const metrics = {
    marketCap,
    enterpriseValue,
    trailingPE,
    forwardPE: rawNum(sd?.forwardPE) ?? rawNum(ks?.forwardPE),
    pegRatio: rawNum(ks?.pegRatio),
    priceToBook: rawNum(ks?.priceToBook) ?? derivedPB,
    priceToSales: rawNum(sd?.priceToSalesTrailing12Months) ?? derivedPS,
    evToRevenue: rawNum(ks?.enterpriseToRevenue) ?? (enterpriseValue != null && totalRevenue ? enterpriseValue / totalRevenue : null),
    evToEbitda: rawNum(ks?.enterpriseToEbitda) ?? derivedEvToEbitda,
    trailingEps,
    forwardEps: rawNum(ks?.forwardEps),
    bookValue: rawNum(ks?.bookValue) ?? (latestA?.stockholdersEquity != null && shares ? latestA.stockholdersEquity / shares : null),
    dividendRate: rawNum(sd?.dividendRate),
    dividendYield: rawNum(sd?.dividendYield) ?? rawNum(sd?.yield),
    payoutRatio: rawNum(sd?.payoutRatio),
    exDividendDate,
    beta: rawNum(sd?.beta) ?? rawNum(ks?.beta) ?? rawNum(ks?.beta3Year),
    sharesOutstanding: shares,
    shortPercentOfFloat: rawNum(ks?.shortPercentOfFloat),
    totalRevenue,
    revenueGrowth: rawNum(fd?.revenueGrowth) ?? growthRatio(latestA?.revenue, prevA?.revenue),
    earningsGrowth: rawNum(fd?.earningsGrowth) ?? growthRatio(latestA?.netIncome, prevA?.netIncome),
    grossMargin: rawNum(fd?.grossMargins) ?? derivedGrossMargin,
    operatingMargin: rawNum(fd?.operatingMargins) ?? derivedOpMargin,
    profitMargin: rawNum(fd?.profitMargins) ?? derivedNetMargin,
    returnOnEquity: rawNum(fd?.returnOnEquity) ?? derivedRoe,
    returnOnAssets: rawNum(fd?.returnOnAssets) ?? derivedRoa,
    debtToEquity: qsDte != null ? qsDte / 100 : derivedDte,
    currentRatio: rawNum(fd?.currentRatio) ?? derivedCurrentRatio,
    quickRatio: rawNum(fd?.quickRatio),
    totalCash,
    totalDebt,
    operatingCashflow: rawNum(fd?.operatingCashflow) ?? latestA?.operatingCashFlow ?? null,
    freeCashflow: rawNum(fd?.freeCashflow) ?? latestA?.freeCashFlow ?? null,
    nextEarningsDate,
    totalAssets: rawNum(sd?.totalAssets),
    expenseRatio: rawNum(sd?.annualReportExpenseRatio) ?? rawNum(ks?.annualReportExpenseRatio),
    ytdReturn: rawNum(ks?.ytdReturn),
    threeYearAvgReturn: rawNum(ks?.threeYearAverageReturn),
  };

  const trendList = Array.isArray(qs?.recommendationTrend?.trend)
    ? qs.recommendationTrend.trend
    : [];
  const trend = trendList
    .filter((t) => t && typeof t === 'object')
    .map((t) => ({
      period: cleanStr(t.period) || '0m',
      strongBuy: Math.round(rawNum(t.strongBuy) ?? 0),
      buy: Math.round(rawNum(t.buy) ?? 0),
      hold: Math.round(rawNum(t.hold) ?? 0),
      sell: Math.round(rawNum(t.sell) ?? 0),
      strongSell: Math.round(rawNum(t.strongSell) ?? 0),
    }))
    .sort((a, b) => periodSortKey(a.period) - periodSortKey(b.period));

  const latestTrend = trend.find((t) => t.period === '0m') || trend[trend.length - 1] || null;
  const strongBuy = latestTrend?.strongBuy ?? Math.round(rawNum(rt?.strongBuy) ?? 0);
  const buy = latestTrend?.buy ?? Math.round(rawNum(rt?.buy) ?? 0);
  const hold = latestTrend?.hold ?? Math.round(rawNum(rt?.hold) ?? 0);
  const sell = latestTrend?.sell ?? Math.round(rawNum(rt?.sell) ?? 0);
  const strongSell = latestTrend?.strongSell ?? Math.round(rawNum(rt?.strongSell) ?? 0);
  const totalRatings = strongBuy + buy + hold + sell + strongSell;

  const rawRecKey = cleanStr(fd?.recommendationKey);
  let recommendationKey = rawRecKey && rawRecKey.toLowerCase() !== 'none' ? rawRecKey.toLowerCase() : null;
  let recommendationMean = rawNum(fd?.recommendationMean);
  if (recommendationMean == null && totalRatings > 0) {
    recommendationMean = Number(
      ((1 * strongBuy + 2 * buy + 3 * hold + 4 * sell + 5 * strongSell) / totalRatings).toFixed(2),
    );
  }
  if (!recommendationKey && recommendationMean != null) {
    if (recommendationMean <= 1.5) recommendationKey = 'strong_buy';
    else if (recommendationMean <= 2.5) recommendationKey = 'buy';
    else if (recommendationMean <= 3.5) recommendationKey = 'hold';
    else if (recommendationMean <= 4.5) recommendationKey = 'sell';
    else recommendationKey = 'strong_sell';
  }

  const numberOfAnalysts = rawNum(fd?.numberOfAnalystOpinions) ?? (totalRatings > 0 ? totalRatings : null);

  const histList = Array.isArray(qs?.upgradeDowngradeHistory?.history)
    ? qs.upgradeDowngradeHistory.history
    : [];
  const actions = histList
    .filter((h) => h && cleanStr(h.firm) && rawNum(h.epochGradeDate) != null)
    .map((h) => {
      const toGrade = cleanStr(h.toGrade);
      const fromGrade = cleanStr(h.fromGrade);
      const priorPt = rawNum(h.priorPriceTarget);
      const currPt = rawNum(h.currentPriceTarget);
      return {
        firm: cleanStr(h.firm) || '',
        date: Math.floor(rawNum(h.epochGradeDate) ?? 0),
        action: cleanStr(h.action) || 'main',
        fromGrade,
        toGrade,
        sentiment: classifyAnalystGrade(toGrade || fromGrade),
        priorTarget: priorPt != null && priorPt > 0 ? priorPt : null,
        currentTarget: currPt != null && currPt > 0 ? currPt : null,
        targetAction: cleanStr(h.priceTargetAction),
      };
    })
    .sort((a, b) => b.date - a.date)
    .slice(0, 40);

  const research = parseInsightsResearch(insightsJson, profile.symbol, profile.name);

  // Extract historical & upcoming earnings events from quoteSummary
  const earningsEventsMap = new Map();
  const addEarningsEvent = (ev) => {
    if (!ev || !Number.isFinite(ev.date) || ev.date <= 0) return;
    const dayKey = new Date(ev.date * 1000).toISOString().slice(0, 10);
    const existing = earningsEventsMap.get(dayKey);
    if (!existing) {
      earningsEventsMap.set(dayKey, ev);
      return;
    }
    // Prefer entry with actual EPS or richer surprise info
    if (existing.epsActual == null && ev.epsActual != null) {
      earningsEventsMap.set(dayKey, ev);
    }
  };

  const chartQuarterly = Array.isArray(qs?.earnings?.earningsChart?.quarterly)
    ? qs.earnings.earningsChart.quarterly
    : [];
  for (const row of chartQuarterly) {
    const dt = rawNum(row?.reportedDate) ?? rawNum(row?.periodEndDate);
    if (dt == null) continue;
    const epsActual = rawNum(row?.actual);
    const epsEstimate = rawNum(row?.estimate);
    const rawSurprise = rawNum(row?.surprisePct);
    const surprisePct =
      rawSurprise != null
        ? rawSurprise
        : epsActual != null && epsEstimate != null && epsEstimate !== 0
          ? Number((((epsActual - epsEstimate) / Math.abs(epsEstimate)) * 100).toFixed(2))
          : null;
    addEarningsEvent({
      date: Math.floor(dt),
      quarter: cleanStr(row?.fiscalQuarter) || cleanStr(row?.date),
      epsActual,
      epsEstimate,
      surprisePct,
      isUpcoming: false,
    });
  }

  if (chartQuarterly.length === 0) {
    const histEarnings = Array.isArray(qs?.earningsHistory?.history)
      ? qs.earningsHistory.history
      : [];
    for (const row of histEarnings) {
      const dt = rawNum(row?.quarter);
      if (dt == null) continue;
      const epsActual = rawNum(row?.epsActual);
      const epsEstimate = rawNum(row?.epsEstimate);
      const rawSurprise = rawNum(row?.surprisePercent);
      const surprisePct =
        rawSurprise != null
          ? Number((rawSurprise * 100).toFixed(2))
          : epsActual != null && epsEstimate != null && epsEstimate !== 0
            ? Number((((epsActual - epsEstimate) / Math.abs(epsEstimate)) * 100).toFixed(2))
            : null;
      addEarningsEvent({
        date: Math.floor(dt),
        quarter: cleanStr(row?.period),
        epsActual,
        epsEstimate,
        surprisePct,
        isUpcoming: false,
      });
    }
  }

  if (nextEarningsDate != null && Number.isFinite(nextEarningsDate) && nextEarningsDate > 0) {
    addEarningsEvent({
      date: Math.floor(nextEarningsDate),
      quarter: null,
      epsActual: null,
      epsEstimate: rawNum(ce?.earnings?.earningsAverage),
      surprisePct: null,
      isUpcoming: true,
      revenueEstimate: rawNum(ce?.earnings?.revenueAverage),
    });
  }

  const earningsEvents = Array.from(earningsEventsMap.values()).sort((a, b) => a.date - b.date);

  const FORWARD_PERIOD_LABELS = {
    '0q': 'Curr Q',
    '+1q': 'Next Q',
    '0y': 'Curr FY',
    '+1y': 'Next FY',
  };
  const forwardTrendRows = Array.isArray(qs?.earningsTrend?.trend) ? qs.earningsTrend.trend : [];
  const forwardEstimates = forwardTrendRows
    .filter((row) => row && typeof row.period === 'string' && FORWARD_PERIOD_LABELS[row.period])
    .map((row) => ({
      period: row.period,
      periodLabel: FORWARD_PERIOD_LABELS[row.period],
      endDate: cleanStr(row.endDate),
      growth: rawNum(row.growth),
      epsAvg: rawNum(row.earningsEstimate?.avg),
      epsLow: rawNum(row.earningsEstimate?.low),
      epsHigh: rawNum(row.earningsEstimate?.high),
      epsYearAgo: rawNum(row.earningsEstimate?.yearAgoEps),
      epsAnalysts: rawNum(row.earningsEstimate?.numberOfAnalysts),
      epsTrendCurrent: rawNum(row.epsTrend?.current),
      epsTrend7d: rawNum(row.epsTrend?.['7daysAgo']),
      epsTrend30d: rawNum(row.epsTrend?.['30daysAgo']),
      epsTrend60d: rawNum(row.epsTrend?.['60daysAgo']),
      epsTrend90d: rawNum(row.epsTrend?.['90daysAgo']),
      epsRevisionsUp7d: rawNum(row.epsRevisions?.upLast7days),
      epsRevisionsUp30d: rawNum(row.epsRevisions?.upLast30days),
      epsRevisionsDown7d: rawNum(row.epsRevisions?.downLast7Days ?? row.epsRevisions?.downLast7days),
      epsRevisionsDown30d: rawNum(row.epsRevisions?.downLast30days),
      revAvg: rawNum(row.revenueEstimate?.avg),
      revLow: rawNum(row.revenueEstimate?.low),
      revHigh: rawNum(row.revenueEstimate?.high),
      revYearAgo: rawNum(row.revenueEstimate?.yearAgoRevenue),
      revGrowth: rawNum(row.revenueEstimate?.growth),
      revAnalysts: rawNum(row.revenueEstimate?.numberOfAnalysts),
    }));

  const hasConsensusOrTargets =
    Boolean(fd) &&
    (rawNum(fd.targetMeanPrice) != null || recommendationKey != null || totalRatings > 0);

  const analyst =
    hasConsensusOrTargets || trend.length > 0 || actions.length > 0 || research != null
      ? {
          recommendationKey,
          recommendationMean,
          numberOfAnalysts,
          targetCurrent: price,
          targetLow: rawNum(fd?.targetLowPrice),
          targetMean: rawNum(fd?.targetMeanPrice),
          targetMedian: rawNum(fd?.targetMedianPrice),
          targetHigh: rawNum(fd?.targetHighPrice),
          strongBuy,
          buy,
          hold,
          sell,
          strongSell,
          trend,
          actions,
          research,
        }
      : null;

  return {
    symbol: profile.symbol,
    source,
    coverage,
    missingNote,
    fetchedAt: Date.now(),
    cached: false,
    profile,
    metrics,
    analyst,
    earningsEvents,
    forwardEstimates,
    statements: {
      currency,
      annual,
      quarterly,
    },
  };
}
