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
  futurePoints?: { time: number; value: number }[];
}

export interface ComputedIndicator {
  uid: string;
  def: IndicatorDef;
  label: string;
  plots: SeriesPlot[];
  levels?: { value: number; color?: string; style?: 'dashed' | 'dotted' | 'solid'; label?: string }[];
  /** Optional extra marker labels (e.g., Supertrend flip or Ichimoku cloud) */
  fillPair?: [string, string, string, string]; // [upperKey, lowerKey, bullColor, bearColor]
  /** Optional shaded cloud projection (Ichimoku Kumo) */
  cloud?: { times: number[]; spanA: (number | null)[]; spanB: (number | null)[] };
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
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  label?: string;
}

export interface DivergenceSignal {
  id: string;
  indicator: 'RSI' | 'OBV' | 'MACD';
  kind: 'regular' | 'hidden';
  direction: 'bullish' | 'bearish';
  startTime: number;
  endTime: number;
  startPrice: number;
  endPrice: number;
  startIndVal: number;
  endIndVal: number;
  strength: 'strong' | 'moderate';
  summary: string;
}

export interface SqueezeReadiness {
  status: 'squeeze-firing' | 'squeeze-active' | 'coiling' | 'trending' | 'neutral';
  label: string;
  squeezeActive: boolean;
  squeezeBars: number;
  firedDirection: 'up' | 'down' | null;
  percentB: number | null;
  bandWidthPct: number | null;
  bandWidthPercentile: number | null;
  adx: number | null;
  plusDi: number | null;
  minusDi: number | null;
  distToResPct: number | null;
  distToSupPct: number | null;
  nearestResPrice: number | null;
  nearestSupPrice: number | null;
}

export interface ConfluenceZone {
  id: string;
  priceLow: number;
  priceHigh: number;
  midPrice: number;
  side: 'above' | 'below' | 'at';
  distancePct: number;
  sources: string[];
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
  subText?: string;
  slope?: 'up' | 'down' | 'flat';
  tooltipNote?: string;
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
  supports: { label: string; value: number | null }[];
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
  sharpeRiskFreeRatePct: number;
  sortinoRatio: number;
  calmarRatio: number | null;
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
  interval?: string;
  relVolIsPartial?: boolean;
  betaVsSpy?: number | null;
  rsVsSpyPct?: number | null;
  rsVsQqqPct?: number | null;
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

export interface CompanyOfficer {
  name: string;
  title: string;
  age: number | null;
  totalPay: number | null;
  exercisedValue: number | null;
}

export interface CompanyProfile {
  symbol: string;
  name: string;
  shortName: string;
  instrumentType: string;
  exchange: string;
  currency: string;
  sector: string | null;
  industry: string | null;
  website: string | null;
  summary: string | null;
  summarySource?: string | null;
  summaryUrl?: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  phone: string | null;
  fullTimeEmployees: number | null;
  ceo: string | null;
  officers: CompanyOfficer[];
  category: string | null; // ETF/Mutual fund category
  fundFamily: string | null;
}

export interface KeyMetrics {
  marketCap: number | null;
  enterpriseValue: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  pegRatio: number | null;
  priceToBook: number | null;
  priceToSales: number | null;
  evToRevenue: number | null;
  evToEbitda: number | null;
  trailingEps: number | null;
  forwardEps: number | null;
  bookValue: number | null;
  dividendRate: number | null;
  dividendYield: number | null; // decimal (e.g. 0.0052 = 0.52%)
  payoutRatio: number | null; // decimal
  exDividendDate: number | null; // unix sec
  beta: number | null;
  sharesOutstanding: number | null;
  shortPercentOfFloat: number | null; // decimal
  totalRevenue: number | null;
  revenueGrowth: number | null; // decimal
  earningsGrowth: number | null; // decimal
  grossMargin: number | null; // decimal
  operatingMargin: number | null; // decimal
  profitMargin: number | null; // decimal
  returnOnEquity: number | null; // decimal
  returnOnAssets: number | null; // decimal
  debtToEquity: number | null; // ratio (e.g. 0.71 = 71%)
  currentRatio: number | null;
  quickRatio: number | null;
  totalCash: number | null;
  totalDebt: number | null;
  operatingCashflow: number | null;
  freeCashflow: number | null;
  nextEarningsDate: number | null; // unix sec
  // Fund-specific optional fields
  totalAssets: number | null;
  expenseRatio: number | null; // decimal
  ytdReturn: number | null; // decimal
  threeYearAvgReturn: number | null; // decimal
}

export type AnalystSentiment = 'buy' | 'hold' | 'sell' | 'unknown';

export interface AnalystTrendPoint {
  period: string; // e.g. '-3m', '-2m', '-1m', '0m'
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

export interface AnalystFirmAction {
  firm: string;
  date: number; // Unix seconds
  action: string; // e.g. 'up', 'down', 'main', 'init', 'reit'
  fromGrade: string | null;
  toGrade: string | null;
  sentiment: AnalystSentiment;
  priorTarget: number | null;
  currentTarget: number | null;
  targetAction: string | null; // e.g. 'Raises', 'Lowers', 'Maintains', 'Announces'
}

export interface IndependentResearch {
  valuation: { description: string; provider: string } | null;
  argusReport: { title: string; summary: string; publishedOn: string | null } | null;
}

export interface AnalystConsensus {
  recommendationKey: string | null;
  recommendationMean: number | null; // 1.0 Strong Buy -> 5.0 Strong Sell
  numberOfAnalysts: number | null;
  targetCurrent: number | null;
  targetLow: number | null;
  targetMean: number | null;
  targetMedian: number | null;
  targetHigh: number | null;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  trend: AnalystTrendPoint[];
  actions: AnalystFirmAction[];
  research: IndependentResearch | null;
}

export interface FinancialPeriod {
  asOfDate: string; // YYYY-MM-DD
  periodLabel: string; // e.g. FY26 or Q3 '26
  periodType: 'annual' | 'quarterly';
  currency: string;
  // Income statement
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  ebit: number | null;
  ebitda: number | null;
  netIncome: number | null;
  researchAndDevelopment: number | null;
  interestExpense: number | null;
  taxProvision: number | null;
  shares: number | null;
  eps: number | null; // derived when not reported
  // Balance sheet
  totalAssets: number | null;
  currentAssets: number | null;
  totalLiabilities: number | null;
  currentLiabilities: number | null;
  stockholdersEquity: number | null;
  totalDebt: number | null;
  netDebt: number | null;
  cashAndShortTerm: number | null;
  cash: number | null;
  workingCapital: number | null;
  // Cash flow
  operatingCashFlow: number | null;
  capitalExpenditure: number | null;
  freeCashFlow: number | null;
}

export interface FinancialStatements {
  currency: string;
  annual: FinancialPeriod[];
  quarterly: FinancialPeriod[];
}

export interface EarningsEvent {
  date: number; // Unix seconds
  quarter: string | null;
  epsActual: number | null;
  epsEstimate: number | null;
  surprisePct: number | null;
  isUpcoming?: boolean;
  revenueEstimate?: number | null;
}

export interface ForwardEstimatePeriod {
  period: string; // '0q' | '+1q' | '0y' | '+1y'
  periodLabel: string; // 'Curr Q' | 'Next Q' | 'Curr FY' | 'Next FY'
  endDate: string | null;
  growth: number | null;
  epsAvg: number | null;
  epsLow: number | null;
  epsHigh: number | null;
  epsYearAgo: number | null;
  epsAnalysts: number | null;
  epsTrendCurrent: number | null;
  epsTrend7d: number | null;
  epsTrend30d: number | null;
  epsTrend60d: number | null;
  epsTrend90d: number | null;
  epsRevisionsUp7d: number | null;
  epsRevisionsUp30d: number | null;
  epsRevisionsDown7d: number | null;
  epsRevisionsDown30d: number | null;
  revAvg: number | null;
  revLow: number | null;
  revHigh: number | null;
  revYearAgo: number | null;
  revGrowth: number | null;
  revAnalysts: number | null;
}

export interface FundamentalsPayload {
  symbol: string;
  source: string;
  coverage: 'full' | 'partial';
  missingNote: string | null;
  fetchedAt: number;
  cached: boolean;
  profile: CompanyProfile;
  metrics: KeyMetrics;
  analyst: AnalystConsensus | null;
  earningsEvents: EarningsEvent[];
  forwardEstimates?: ForwardEstimatePeriod[];
  statements: FinancialStatements;
}
