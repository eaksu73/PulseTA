import type { ChartPayload, FundamentalsPayload, MiniQuote, QuoteMeta, SearchResult } from '../types/market';

export declare const VALID_RANGES: Set<string>;
export declare const VALID_INTERVALS: Set<string>;
export declare const INTRADAY_INTERVALS: Set<string>;
export declare const DEFAULT_INTERVAL_FOR_RANGE: Record<string, string>;
export declare const MAX_LOOKBACK_SEC_BY_INTERVAL: Record<string, number>;
export declare const ALLOWED_RANGES_BY_INTERVAL: Record<string, Set<string>>;
export declare const INTERVAL_MAX_RANGE_HINT: Record<string, string>;
export declare const FUNDAMENTAL_TS_ANNUAL_TYPES: string[];
export declare const FUNDAMENTAL_TS_QUARTERLY_TYPES: string[];
export declare const FUNDAMENTAL_TS_TYPES: string[];

export declare function isIntervalAllowedForRange(range: string, interval: string): boolean;
export declare function getAllowedIntervalsForRange(range: string): string[];
export declare function clampIntervalForRange(range: string, interval: string): string;
export declare function getWarmupLookbackSeconds(interval: string, warmupBars?: number): number;
export declare function sanitizeSymbol(raw: unknown): string;
export declare function isWithinRegularOrExtended(meta: unknown): QuoteMeta['marketState'];
export declare function normalizeYahooChart(
  json: unknown,
  symbol: string,
  range: string,
  interval: string,
): ChartPayload;
export declare function computeHasMoreLeft(
  data: Partial<ChartPayload> | null | undefined,
  interval: string,
  requestedPeriod1: number | null,
): boolean;
export declare function normalizeYahooSearch(json: unknown): SearchResult[];
export declare function normalizeYahooMiniQuote(json: unknown, symbol: string): MiniQuote;
export declare function normalizeYahooTrending(json: unknown, limit?: number): string[];
export declare function classifyAnalystGrade(
  rawGrade: unknown,
): 'buy' | 'hold' | 'sell' | 'unknown';
export declare function normalizeYahooFundamentals(params: {
  symbol: string;
  quoteSummaryJson?: unknown;
  timeseriesJson?: unknown;
  searchJson?: unknown;
  insightsJson?: unknown;
  metaFallback?: Partial<QuoteMeta> | null;
  coverage?: 'full' | 'partial';
  source?: string;
  missingNote?: string | null;
}): FundamentalsPayload;
