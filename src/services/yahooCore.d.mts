import type { ChartPayload, MiniQuote, QuoteMeta, SearchResult } from '../types/market';

export declare const VALID_RANGES: Set<string>;
export declare const VALID_INTERVALS: Set<string>;
export declare const INTRADAY_INTERVALS: Set<string>;
export declare const DEFAULT_INTERVAL_FOR_RANGE: Record<string, string>;
export declare const MAX_LOOKBACK_SEC_BY_INTERVAL: Record<string, number>;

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
