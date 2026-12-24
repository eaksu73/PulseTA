export interface Bar {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose?: number;
  volume: number;
}

export interface MarketEvent {
  time: number;
  type: 'dividend' | 'split';
  value: number | string;
}

export interface QuoteMeta {
  symbol: string;
  name: string;
  shortName: string;
  currency: string;
  exchange: string;
  exchangeCode: string;
  instrumentType: string;
  timezone: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  regularMarketTime: number | null;
  marketState: 'OPEN' | 'PRE' | 'POST' | 'CLOSED' | 'UNKNOWN';
  validRanges: string[];
  firstTradeDate?: number | null;
  priceHint: number;
}

export interface ChartPayload {
  source: string;
  fetchedAt: number;
  cached: boolean;
  range: string;
  interval: string;
  isIntraday: boolean;
  hasMoreLeft?: boolean;
  quote: QuoteMeta;
  bars: Bar[];
  events: MarketEvent[];
}

export interface SearchResult {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
  sector: string;
}

export interface MiniQuote {
  symbol: string;
  name: string;
  price: number | null;
  change: number;
  changePercent: number;
  currency: string;
  sparkline: number[];
  priceHint: number;
}

export type ChartType =
  | 'candlestick'
  | 'hollow'
  | 'heikin-ashi'
  | 'bar'
  | 'line'
  | 'area'
  | 'baseline';

export type PriceSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4';

export type IndicatorCategory = 'overlay' | 'oscillator' | 'volume' | 'volatility';

export interface IndicatorParamDef {
  key: string;
  label: string;
  type: 'number' | 'select';
  defaultValue: number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
}

export interface IndicatorDef {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  placement: 'main' | 'pane' | 'volume-profile';
  description: string;
  defaultColor: string;
  params: IndicatorParamDef[];
  /** Default horizontal reference lines for sub-panes */
  levels?: { value: number; color?: string; style?: 'dashed' | 'dotted' | 'solid'; label?: string }[];
  /** Optional default fixed pane range */
  fixedRange?: [number, number];
}

export interface ActiveIndicator {
  uid: string;
  id: string;
  params: Record<string, number | string>;
  color: string;
  visible: boolean;
  paneHeight?: number;
}

export interface SeriesPlot {
  key: string;
  label: string;
  kind: 'line' | 'histogram' | 'area' | 'markers-only';
  color: string;
  lineWidth?: 1 | 2 | 3 | 4;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  values: (number | null)[];
  colors?: (string | undefined)[]; // per-bar colors for histogram / trend-flip lines
  fillColor?: string;
}

export interface ComputedIndicator {
  uid: string;
  def: IndicatorDef;
  label: string;
  plots: SeriesPlot[];
  levels?: { value: number; color?: string; style?: 'dashed' | 'dotted' | 'solid'; label?: string }[];
  /** Optional extra marker labels (e.g., Supertrend flip or Ichimoku cloud) */
  fillPair?: [string, string, string, string]; // [upperKey, lowerKey, bullColor, bearColor]
  /** Internal reference to bars array used for memoized caching */
  _barsRef?: Bar[];
}

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'horizontal'
  | 'vertical'
  | 'channel'
  | 'rectangle'
  | 'fibonacci'
  | 'measure';

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingObject {
  id: string;
  tool: Exclude<DrawingTool, 'cursor'>;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
}

export interface PatternMatch {
  index: number;
  time: number;
  name: string;
  shortName: string;
  direction: 'bullish' | 'bearish' | 'neutral';
  reliability: 1 | 2 | 3;
  description: string;
  price: number;
}

export type SignalAction = 'Buy' | 'Sell' | 'Neutral';

export interface SignalItem {
  name: string;
  value: number | null;
  displayValue: string;
  action: SignalAction;
  category: 'oscillator' | 'moving-average';
}

export interface TechnicalSummary {
  rating: 'Strong Sell' | 'Sell' | 'Neutral' | 'Buy' | 'Strong Buy';
  score: number; // -1 to +1
  buyCount: number;
  sellCount: number;
  neutralCount: number;
  oscillators: {
    rating: 'Strong Sell' | 'Sell' | 'Neutral' | 'Buy' | 'Strong Buy';
    score: number;
    buy: number;
    sell: number;
    neutral: number;
    items: SignalItem[];
  };
  movingAverages: {
    rating: 'Strong Sell' | 'Sell' | 'Neutral' | 'Buy' | 'Strong Buy';
    score: number;
    buy: number;
    sell: number;
    neutral: number;
    items: SignalItem[];
  };
}

export type PivotMethod = 'standard' | 'fibonacci' | 'camarilla' | 'woodie';

export interface PivotLevels {
  method: PivotMethod;
  pivot: number;
  resistances: { label: string; value: number }[];
  supports: { label: string; value: number }[];
}

export interface SupportResistanceLevel {
  price: number;
  type: 'support' | 'resistance';
  touches: number;
  strength: number;
}

export interface RiskStats {
  periodReturnPct: number;
  annualizedReturnPct: number;
  annualizedVolPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  avgVolume: number;
  relativeVolume: number;
  greenDayPct: number;
  bestBarPct: number;
  worstBarPct: number;
  rangePosition52W: number | null;
  atrPct: number | null;
  periodHigh: number;
  periodLow: number;
  barCount: number;
}

export interface VolumeProfileBucket {
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  upVolume: number;
  downVolume: number;
  totalVolume: number;
  isPoc: boolean;
  inValueArea: boolean;
}

export interface TimeRangeSelection {
  startTime: number;
  endTime: number;
}

export interface PeriodPerformance {
  label: string;
  isCustom: boolean;
  startPrice: number;
  endPrice: number;
  change: number;
  changePct: number;
  startTime: number;
  endTime: number;
  barCount: number;
  high: number;
  low: number;
  rangePositionPct: number;
  maxDrawdownPct: number;
  volatilityPct: number | null;
  avgVolume: number;
}
