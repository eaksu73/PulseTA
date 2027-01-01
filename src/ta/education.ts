import type {
  IndicatorDef,
  PatternMatch,
  PivotMethod,
  SignalItem,
  SupportResistanceLevel,
} from '../types/market';

export interface EducationEntry {
  title: string;
  badge?: string;
  what: string;
  howToRead: string;
  signalRule?: string;
}

export const INDICATOR_EDUCATION: Record<string, EducationEntry> = {
  // ===================== OVERLAYS (17) =====================
  sma: {
    title: 'Simple Moving Average',
    badge: 'Overlay',
    what: 'Calculates the equal-weighted average closing price over the last N bars to smooth out short-term noise.',
    howToRead:
      'Price above a rising SMA suggests an uptrend; below a falling SMA signals weakness. Shorter periods react faster, while 50- and 200-period SMAs often act as dynamic support or resistance.',
  },
  ema: {
    title: 'Exponential Moving Average',
    badge: 'Overlay',
    what: 'A moving average that applies exponentially higher weight to more recent prices than older ones.',
    howToRead:
      'Reacts faster than an SMA to recent turns, making it useful for spotting early trend shifts and pullbacks. Bullish crossovers happen when a fast EMA crosses above a slower one.',
  },
  wma: {
    title: 'Weighted Moving Average',
    badge: 'Overlay',
    what: 'Assigns linearly increasing weights to recent bars so the newest candle carries the largest influence.',
    howToRead:
      'Hugs price more closely than an SMA with moderate smoothness. Rising slope with price above indicates steady buying pressure; flattening or rolling over hints momentum is fading.',
  },
  vwma: {
    title: 'Volume Weighted Moving Average',
    badge: 'Overlay',
    what: 'Weights each bar’s price by its trading volume, emphasizing levels where the most shares actually changed hands.',
    howToRead:
      'When VWMA climbs above a matching SMA, rallies are backed by stronger volume. Divergence where price rises while VWMA lags can warn of low-conviction moves.',
  },
  hma: {
    title: 'Hull Moving Average',
    badge: 'Overlay',
    what: 'Uses nested weighted moving averages to sharply reduce lag while keeping the line smooth.',
    howToRead:
      'Quickly flips direction near swing highs and lows, making slope changes useful for timing entries. Works best in trending markets; expect more whipsaws in sideways chop.',
  },
  dema: {
    title: 'Double Exponential Moving Average',
    badge: 'Overlay',
    what: 'Reduces standard EMA lag by combining a single EMA with a twice-smoothed EMA component.',
    howToRead:
      'Stays tighter to price than a regular EMA during strong moves. Look for price holding above the DEMA in uptrends and using crossovers to flag earlier momentum shifts.',
  },
  tema: {
    title: 'Triple Exponential Moving Average',
    badge: 'Overlay',
    what: 'Applies triple exponential smoothing to minimize lag even further than DEMA.',
    howToRead:
      'Responds very rapidly to price reversals, helping active traders react early. Because it is sensitive, pair it with a slower trend filter or volume to avoid false flips.',
  },
  vwap: {
    title: 'Volume Weighted Average Price',
    badge: 'Overlay',
    what: 'Running average price weighted by cumulative volume, widely tracked by institutions as a fair-value benchmark.',
    howToRead:
      'Buyers often view price above VWAP as bullish control and below as bearish pressure. Optional σ bands highlight stretched moves likely to mean-revert or confirm breakouts.',
  },
  avwap: {
    title: 'Anchored VWAP',
    badge: 'Overlay',
    what: 'Volume-weighted average price starting from a specific anchor event (YTD start, Swing Low/High, Last Earnings, or N bars ago).',
    howToRead:
      'Reveals the average cost basis of traders who entered since a key catalyst or turning point. Anchored VWAPs often act as magnetic support in uptrends and overhead supply in downtrends.',
  },
  bb: {
    title: 'Bollinger Bands',
    badge: 'Overlay',
    what: 'Plots a moving average midline flanked by upper and lower bands set at ±N standard deviations of price.',
    howToRead:
      'Narrow bands ("squeeze") indicate low volatility that often precedes a sharp breakout. Touches of the outer band alone are not reversal signals—watch whether price rejects or "walks" the band.',
  },
  kc: {
    title: 'Keltner Channels',
    badge: 'Overlay',
    what: 'Volatility envelope centered on an EMA with outer bands spaced by multiples of Average True Range (ATR).',
    howToRead:
      'Smoother than Bollinger Bands because ATR avoids single-bar spike distortion. Closes outside the channel signal strong trend breakouts; pullbacks to the midline often offer trend entries.',
  },
  dc: {
    title: 'Donchian Channels',
    badge: 'Overlay',
    what: 'Plots the highest high and lowest low over the last N bars to frame the active trading range.',
    howToRead:
      'A break above the upper channel marks a fresh N-bar high (bullish breakout); a drop below the lower channel marks a new low. Commonly used for trend-following stops and entries.',
  },
  ichimoku: {
    title: 'Ichimoku Cloud',
    badge: 'Overlay',
    what: 'All-in-one trend system combining Tenkan (fast), Kijun (base), and the shaded Kumo Cloud support/resistance zone.',
    howToRead:
      'Price above a rising cloud signals a bullish trend; inside the cloud indicates consolidation or indecision. A thick cloud tends to act as stronger support or resistance than a thin one.',
  },
  psar: {
    title: 'Parabolic SAR',
    badge: 'Overlay',
    what: 'Plots trailing stop-and-reverse dots below price in uptrends and above price in downtrends.',
    howToRead:
      'When price crosses and flips the dots to the opposite side, it signals a potential trend reversal or stop exit. Most effective during steady trends; whipsaws frequently in flat ranges.',
  },
  supertrend: {
    title: 'Supertrend',
    badge: 'Overlay',
    what: 'An ATR-based trailing band that switches above or below price to define the prevailing trend regime.',
    howToRead:
      'Line below price signals a bullish regime and acts as dynamic trailing support; line above signals bearish control. Flips work well for trend discipline when filtered for choppy ranges.',
  },
  linreg: {
    title: 'Linear Regression Channel',
    badge: 'Overlay',
    what: 'Fits a rolling least-squares best-fit trend line with parallel upper and lower standard-error bands.',
    howToRead:
      'The midline slope reveals the underlying statistical trend direction. Outer bands frame normal price dispersion—mean-reversion traders watch bounces inside the channel, breakout traders watch exits.',
  },
  envelope: {
    title: 'Moving Average Envelope',
    badge: 'Overlay',
    what: 'Draws fixed percentage bands above and below a central moving average.',
    howToRead:
      'Unlike Bollinger Bands, width stays constant in percentage terms. Price pushing far past the upper or lower band may signal an overextended swing or a high-momentum breakout.',
  },
  pivots: {
    title: 'Pivot Points',
    badge: 'Overlay',
    what: 'Horizontal price levels derived from prior period high, low, and close values to estimate intraday or swing barriers.',
    howToRead:
      'Trading above the central Pivot (P) generally favors buyers targeting R1–R3 resistance; below favors sellers eyeing S1–S3 support. Watch for price reactions or volume spikes near these lines.',
  },

  // ===================== OSCILLATORS (16) =====================
  rsi: {
    title: 'Relative Strength Index',
    badge: 'Oscillator',
    what: 'Momentum oscillator (0–100) comparing the magnitude of recent gains to recent losses.',
    howToRead:
      'Above 70 is classically overbought and below 30 is oversold, though strong trends can stay stretched. Bullish or bearish divergence vs. price often warns of fading momentum.',
  },
  macd: {
    title: 'MACD',
    badge: 'Oscillator',
    what: 'Tracks the gap between a fast and slow EMA (MACD line), its smoothed Signal line, and the difference histogram.',
    howToRead:
      'MACD crossing above the Signal line suggests building upward momentum; crossing below warns of selling pressure. Rising above zero confirms bullish trend alignment.',
  },
  stoch: {
    title: 'Stochastic Oscillator',
    badge: 'Oscillator',
    what: 'Measures where the closing price sits within its recent high–low range on a 0–100 scale (%K and smoothed %D).',
    howToRead:
      'Above 80 signals price is closing near range highs (overbought); below 20 signals lows (oversold). %K crossing above %D in oversold territory is a classic reversal trigger.',
  },
  stochrsi: {
    title: 'Stochastic RSI',
    badge: 'Oscillator',
    what: 'Applies the Stochastic formula to RSI values instead of price, creating a faster, more sensitive momentum gauge.',
    howToRead:
      'Moves quickly between 0 and 100 to pinpoint short-term overbought (>80) and oversold (<20) extremes. Best used to time pullbacks within the direction of a larger trend.',
  },
  cci: {
    title: 'Commodity Channel Index',
    badge: 'Oscillator',
    what: 'Measures how far the typical price deviates from its statistical moving average.',
    howToRead:
      'Readings above +100 show unusually strong upward thrust (or stretched conditions); below −100 show strong downside pressure. Crosses back inside ±100 can hint at mean reversion.',
  },
  willr: {
    title: 'Williams %R',
    badge: 'Oscillator',
    what: 'Inverted momentum oscillator (−100 to 0) comparing the close to the highest high over the lookback period.',
    howToRead:
      'Above −20 is overbought (near period highs) and below −80 is oversold (near period lows). Look for exits back out of extreme zones rather than fading strong trends immediately.',
  },
  roc: {
    title: 'Rate of Change',
    badge: 'Oscillator',
    what: 'Shows the percentage price change between the current bar and N bars ago.',
    howToRead:
      'Zero-line crosses reflect shifts between positive and negative net returns. Sharp spikes often mark climax moves; divergences with price can signal slowing trend velocity.',
  },
  mom: {
    title: 'Momentum',
    badge: 'Oscillator',
    what: 'Measures the raw dollar/point difference between the current close and the close N bars earlier.',
    howToRead:
      'Positive and rising values confirm accelerating upward speed; negative and falling values confirm downside acceleration. Turning toward zero warns the current swing is losing steam.',
  },
  adx: {
    title: 'ADX / DMI',
    badge: 'Oscillator',
    what: 'Measures trend strength (ADX) regardless of direction, paired with +DI (bullish) and −DI (bearish) directional lines.',
    howToRead:
      'ADX below 20 suggests a weak or choppy range; above 25 signals a meaningful trend is underway. Compare +DI vs. −DI to see whether buyers or sellers control the move.',
  },
  ao: {
    title: 'Awesome Oscillator',
    badge: 'Oscillator',
    what: 'Histogram plotting the difference between a 5-bar and 34-bar SMA of bar midpoints (HL/2).',
    howToRead:
      'Bars above zero indicate bullish short-term momentum; below zero indicate bearish pressure. Color flips (green rising, red falling) help spot subtle acceleration before zero crosses.',
  },
  trix: {
    title: 'TRIX',
    badge: 'Oscillator',
    what: 'Percentage rate of change of a triple-smoothed EMA, engineered to filter out insignificant short-term noise.',
    howToRead:
      'Stays smooth so zero-line crossovers highlight major cycle shifts rather than minor dips. Works well as a medium-term momentum confirmation tool.',
  },
  uo: {
    title: 'Ultimate Oscillator',
    badge: 'Oscillator',
    what: 'Combines buying pressure across three timeframes (short, medium, long) to reduce single-period whipsaws.',
    howToRead:
      'Readings above 70 suggest overbought conditions and below 30 suggest oversold. Classic signals look for bullish or bearish divergence followed by a break of the divergence swing.',
  },
  aroon: {
    title: 'Aroon',
    badge: 'Oscillator',
    what: 'Measures how recently the highest high (Aroon Up) and lowest low (Aroon Down) occurred on a 0–100 scale.',
    howToRead:
      'Aroon Up above 70 with Down below 30 signals a fresh uptrend; the reverse signals a downtrend. Crossovers between Up and Down help flag emerging regime changes.',
  },
  mfi: {
    title: 'Money Flow Index',
    badge: 'Oscillator',
    what: 'A volume-weighted RSI (0–100) that combines price direction and volume to gauge buying vs. selling pressure.',
    howToRead:
      'Above 80 signals heavy buying inflow (potentially overbought); below 20 signals heavy outflow (potentially oversold). Divergences carry extra weight because volume confirms conviction.',
  },
  elder: {
    title: 'Elder Ray Index',
    badge: 'Oscillator',
    what: 'Separates Bull Power (High − EMA) and Bear Power (Low − EMA) to show how far buyers and sellers push from fair value.',
    howToRead:
      'Positive Bull Power shows buyers pushing above average value; deeply negative Bear Power shows aggressive selling. Rising Bear Power toward zero during an uptrend favors continuation.',
  },
  chaikin_osc: {
    title: 'Chaikin Oscillator',
    badge: 'Oscillator',
    what: 'Tracks the momentum of the Accumulation/Distribution line using the gap between a fast and slow EMA.',
    howToRead:
      'Positive values signal net money flow acceleration (accumulation); negative values indicate distribution. Useful for confirming price breakouts with underlying volume flow.',
  },

  // ===================== VOLUME (6) =====================
  volume: {
    title: 'Volume',
    badge: 'Volume',
    what: 'Displays the number of shares, contracts, or units traded during each bar, optionally with a moving average.',
    howToRead:
      'High volume validates conviction behind breakouts and reversals. Low-volume rallies or drifts often lack institutional participation and can reverse more easily.',
  },
  vp: {
    title: 'Volume Profile (Visible Range)',
    badge: 'Volume',
    what: 'Horizontal histogram showing how much volume traded at each price level within the visible chart window.',
    howToRead:
      'The longest bar (POC — Point of Control) marks the highest-volume fair price. The shaded Value Area (~70% of volume) highlights where price tends to balance; low-volume gaps move quickly.',
  },
  obv: {
    title: 'On-Balance Volume',
    badge: 'Volume',
    what: 'Cumulative running total that adds volume on up closes and subtracts volume on down closes.',
    howToRead:
      'Focus on the trend of OBV rather than its raw number. If OBV makes new highs before price, smart-money accumulation may be leading; falling OBV on rising price warns of weakness.',
  },
  ad: {
    title: 'Accumulation / Distribution',
    badge: 'Volume',
    what: 'Cumulative money-flow line weighted by where the close finishes within each bar’s high–low range.',
    howToRead:
      'Closes near the high on heavy volume lift the line (accumulation); closes near the low drag it down (distribution). Divergences vs. price can signal hidden buying or selling pressure.',
  },
  cmf: {
    title: 'Chaikin Money Flow',
    badge: 'Volume',
    what: 'Measures net buying or selling pressure as a ratio of money-flow volume to total volume over N bars.',
    howToRead:
      'Sustained readings above 0 indicate accumulation (buyers closing bars near highs); below 0 indicate distribution. Values beyond ±0.10 to ±0.20 show stronger institutional conviction.',
  },
  fi: {
    title: 'Force Index',
    badge: 'Volume',
    what: 'Combines price change direction, move size, and trading volume into a smoothed momentum oscillator.',
    howToRead:
      'Above zero means buyers are exerting net force; below zero means sellers dominate. Large spikes confirm high-energy breakouts or capitulation exhaustions.',
  },

  // ===================== VOLATILITY (5) =====================
  atr: {
    title: 'Average True Range',
    badge: 'Volatility',
    what: 'Wilder-smoothed average of each bar’s true range (including overnight gaps), measuring absolute volatility.',
    howToRead:
      'ATR shows how much price moves, not which direction. Rising ATR signals expanding risk and larger swings; falling ATR suggests quiet consolidation. Widely used to size stops.',
  },
  hv: {
    title: 'Historical Volatility',
    badge: 'Volatility',
    what: 'Annualized standard deviation of log returns over N bars, expressed as a yearly percentage.',
    howToRead:
      'Helps compare risk across timeframes or symbols. Unusually low HV can precede sudden volatility expansion; elevated HV signals turbulent conditions requiring wider risk tolerances.',
  },
  bbw: {
    title: 'Bollinger Band Width',
    badge: 'Volatility',
    what: 'Quantifies the normalized percentage gap between the upper and lower Bollinger Bands.',
    howToRead:
      'Troughs highlight tight "volatility squeezes" that often resolve into directional breakouts. Extreme peaks suggest volatility is stretched and may cool into consolidation.',
  },
  bbp: {
    title: 'Bollinger %B',
    badge: 'Volatility',
    what: 'Shows exactly where price sits relative to Bollinger Bands (0 = lower band, 0.5 = midline, 1 = upper band).',
    howToRead:
      'Values above 1 indicate price has broken above the upper band; below 0 means below the lower band. Useful for tracking trend strength or spotting divergence when price retests highs.',
  },
  ui: {
    title: 'Ulcer Index',
    badge: 'Volatility',
    what: 'Measures downside stress by tracking both the depth and duration of drawdowns from recent highs.',
    howToRead:
      'Unlike standard deviation, upside spikes do not penalize the Ulcer Index. Low readings reflect smooth, steady trends; rising readings warn of deepening or prolonged pullbacks.',
  },
};

export function getIndicatorEducation(def: IndicatorDef): EducationEntry {
  return (
    INDICATOR_EDUCATION[def.id] ?? {
      title: def.name,
      badge: def.category,
      what: def.description,
      howToRead: 'Compare its slope, level, and crossovers against recent price action for confirmation.',
    }
  );
}

export const SUMMARY_SECTION_EDUCATION = {
  technicalConsensus: {
    title: 'Technical Consensus',
    badge: 'Consensus',
    what: 'Aggregates Buy, Neutral, and Sell votes from 10 oscillators and 14 moving averages into a single gauge from −1.0 (Strong Sell) to +1.0 (Strong Buy).',
    howToRead:
      'Computed from a stationary 2Y daily dataset so long-term averages like SMA (200) remain converged and the rating never shifts when you zoom or switch chart timeframes.',
    signalRule: 'Score ≤ −0.5 Strong Sell · ≤ −0.1 Sell · −0.1–0.1 Neutral · ≥ 0.1 Buy · ≥ 0.5 Strong Buy',
  } satisfies EducationEntry,
  oscillatorsGroup: {
    title: 'Oscillators Summary',
    badge: 'Group',
    what: 'Combines 10 momentum and mean-reversion oscillators (RSI, Stochastic, MACD, CCI, ADX, and more) on the latest daily bar.',
    howToRead:
      'Useful for timing overextended swings and momentum shifts. Oscillators work best in ranging markets and can stay neutral or early during strong trends.',
  } satisfies EducationEntry,
  movingAveragesGroup: {
    title: 'Moving Averages Summary',
    badge: 'Group',
    what: 'Tallies whether the current daily close sits above (Buy) or below (Sell) 14 moving averages spanning 9 to 200 trading days.',
    howToRead:
      'Reflects overall trend alignment across short-, medium-, and long-term horizons. Unanimous readings indicate a strong, established trend.',
  } satisfies EducationEntry,
};

const OSCILLATOR_SIGNAL_EDUCATION: Record<string, EducationEntry> = {
  'RSI (14)': {
    title: 'RSI (14)',
    badge: 'Oscillator',
    what: 'Relative Strength Index (0–100) gauging whether recent 14-day momentum is tilted toward gains or losses.',
    howToRead:
      'Extremes below 30 indicate oversold conditions and above 70 overbought. Turning back out of those zones can hint at a reversal.',
    signalRule: 'Buy: < 30 & rising · Sell: > 70 & falling · else Neutral',
  },
  'Stoch %K (14,3,3)': {
    title: 'Stochastic %K (14,3,3)',
    badge: 'Oscillator',
    what: 'Compares the latest close to the 14-day high–low range, smoothed with 3-day %K and %D signal lines.',
    howToRead:
      'Extreme readings below 20 or above 80 show stretched closes near range edges; %K crossing %D confirms short-term momentum turns.',
    signalRule: 'Buy: %K & %D < 20 and %K > %D · Sell: %K & %D > 80 and %K < %D',
  },
  'CCI (20)': {
    title: 'CCI (20)',
    badge: 'Oscillator',
    what: 'Commodity Channel Index measuring how far typical price deviates from its 20-day statistical average.',
    howToRead:
      'Values beyond ±100 mark stretched swings away from mean value; turning back inside suggests momentum may be reverting.',
    signalRule: 'Buy: < −100 & rising · Sell: > +100 & falling · else Neutral',
  },
  'ADX (14)': {
    title: 'ADX (14)',
    badge: 'Oscillator',
    what: 'Average Directional Index quantifying trend strength (0–100), paired internally with +DI and −DI direction.',
    howToRead:
      'Below 20 means a weak or sideways market; above 20–25 signals a trending move where directional control matters.',
    signalRule: 'Buy: ADX > 20 & +DI > −DI · Sell: ADX > 20 & −DI > +DI',
  },
  'Awesome Osc': {
    title: 'Awesome Oscillator',
    badge: 'Oscillator',
    what: 'Difference between the 5-day and 34-day simple moving averages of bar midpoints (HL/2).',
    howToRead:
      'Tracks whether short-term price velocity is stronger or weaker than the broader baseline. Rising above zero favors bulls; falling below favors bears.',
    signalRule: 'Buy: > 0 & rising · Sell: < 0 & falling · else Neutral',
  },
  'Momentum (10)': {
    title: 'Momentum (10)',
    badge: 'Oscillator',
    what: 'Raw price difference between today’s close and the close 10 trading days ago.',
    howToRead:
      'Measures directional velocity. An accelerating reading suggests buyers or sellers are gaining conviction compared to the prior bar.',
    signalRule: 'Buy: rising vs. prior bar · Sell: falling vs. prior bar',
  },
  'MACD (12,26)': {
    title: 'MACD (12,26,9)',
    badge: 'Oscillator',
    what: 'Gap between the 12-day EMA and 26-day EMA, compared against its 9-day Signal line.',
    howToRead:
      'MACD above the Signal line shows bullish momentum crossover; below warns of bearish pressure taking over.',
    signalRule: 'Buy: MACD > Signal · Sell: MACD < Signal',
  },
  'Williams %R (14)': {
    title: 'Williams %R (14)',
    badge: 'Oscillator',
    what: 'Inverted range oscillator (−100 to 0) showing where price closed relative to its 14-day high.',
    howToRead:
      'Below −80 indicates oversold pressure near period lows; above −20 signals overbought levels near period highs.',
    signalRule: 'Buy: < −80 & rising · Sell: > −20 & falling · else Neutral',
  },
  'Stoch RSI (14)': {
    title: 'Stochastic RSI (14)',
    badge: 'Oscillator',
    what: 'Applies a Stochastic oscillator to 14-day RSI values for faster detection of momentum turning points.',
    howToRead:
      'Highly responsive to short-term swings; useful for spotting early turns near extreme 20/80 boundaries.',
    signalRule: 'Buy: %K < 20 & %K > %D · Sell: %K > 80 & %K < %D',
  },
  'Bull/Bear Power': {
    title: 'Bull/Bear Power (13)',
    badge: 'Oscillator',
    what: 'Elder Ray sum combining Bull Power (High − EMA 13) and Bear Power (Low − EMA 13).',
    howToRead:
      'Shows whether buyers or sellers pushed the session farther away from the 13-day exponential average.',
    signalRule: 'Buy: Bull + Bear > 0 · Sell: Bull + Bear < 0',
  },
};

function horizonLabel(period: number): string {
  if (period <= 20) return 'short-term';
  if (period <= 50) return 'intermediate swing';
  return 'long-term';
}

export function getSummarySignalEducation(item: SignalItem): EducationEntry {
  const osc = OSCILLATOR_SIGNAL_EDUCATION[item.name];
  if (osc) return osc;

  const maMatch = item.name.match(/^(SMA|EMA|VWMA|HMA)\s*\((\d+)\)$/);
  if (maMatch) {
    const [, kind, periodStr] = maMatch;
    const period = Number(periodStr);
    const horizon = horizonLabel(period);
    const kindDesc =
      kind === 'SMA'
        ? 'equal-weighted average'
        : kind === 'EMA'
          ? 'exponentially weighted average favoring recent closes'
          : kind === 'VWMA'
            ? 'volume-weighted average emphasizing heavy-volume bars'
            : 'low-lag Hull moving average designed to track turns quickly';
    const note =
      period >= 200
        ? ' Widely watched by institutions as a major bull/bear regime line.'
        : period === 50
          ? ' Key benchmark often used to assess trend health and institutional support.'
          : '';
    return {
      title: item.name,
      badge: 'Moving Avg',
      what: `${period}-day ${kindDesc} used to gauge the ${horizon} trend.${note}`,
      howToRead:
        `Price holding above the ${horizon} average reflects bullish trend structure; trading below indicates overhead resistance and weaker momentum.`,
      signalRule: 'Buy: Close > MA · Sell: Close < MA',
    };
  }

  return {
    title: item.name,
    badge: item.category === 'oscillator' ? 'Oscillator' : 'Moving Avg',
    what: 'Technical indicator contributing to the stationary 2Y daily consensus rating.',
    howToRead: 'Evaluate the current reading alongside broader trend structure and volume.',
  };
}

const PIVOT_METHOD_COPY: Record<PivotMethod, { label: string; detail: string }> = {
  standard: {
    label: 'Standard',
    detail: 'Classic floor-trader formula centering on (High + Low + Close) / 3 with symmetric support/resistance bands.',
  },
  fibonacci: {
    label: 'Fibonacci',
    detail: 'Projects R1–R3 and S1–S3 from the central pivot using Fibonacci ratios (38.2%, 61.8%, 100%) of the prior range.',
  },
  camarilla: {
    label: 'Camarilla',
    detail: 'Clusters tighter R1–R4 / S1–S4 levels around the prior close, favored for intraday mean-reversion and breakout triggers.',
  },
  woodie: {
    label: 'Woodie',
    detail: 'Double-weights the closing price in the pivot calculation, giving greater emphasis to recent settlement momentum.',
  },
};

export const SIGNALS_EDUCATION = {
  supportResistance: {
    title: 'Support & Resistance Zones',
    badge: 'Levels',
    what: 'Price areas automatically clustered from repeated swing highs and swing lows within the active chart data.',
    howToRead:
      'Support marks demand zones where declines have paused; resistance marks supply zones where rallies have stalled. More touches (e.g. 3x–5x) indicate stronger historical significance.',
  } satisfies EducationEntry,
  pivotPoints(method: PivotMethod): EducationEntry {
    const info = PIVOT_METHOD_COPY[method];
    return {
      title: `Pivot Points (${info.label})`,
      badge: 'Levels',
      what: info.detail,
      howToRead:
        'Price trading above the central Pivot (P) generally favors buyers targeting R1–R3; below favors sellers eyeing S1–S3. Clean breaks with volume often open the path to the next level.',
    };
  },
  candlestickPatterns: {
    title: 'Candlestick Patterns',
    badge: 'Patterns',
    what: 'Automatically scans the chart for classic 1-, 2-, and 3-bar formations reflecting shifts between buyer and seller control.',
    howToRead:
      'Click any pattern card to focus the chart on that bar. Reliability stars (★1–★3) reflect typical historical weight—always confirm with trend context, S/R levels, or volume.',
  } satisfies EducationEntry,
};

export function getSRLevelEducation(lvl: SupportResistanceLevel): EducationEntry {
  const isRes = lvl.type === 'resistance';
  const strengthText =
    lvl.strength >= 3 ? 'strong (5+ touches)' : lvl.strength === 2 ? 'moderate (3–4 touches)' : 'initial (2 touches)';
  return {
    title: isRes ? 'Resistance Zone' : 'Support Zone',
    badge: `${lvl.touches} touches`,
    what: isRes
      ? 'Clustered swing zone above the current price where selling pressure previously capped rallies.'
      : 'Clustered swing zone below the current price where buying interest previously cushioned pullbacks.',
    howToRead: `Rated ${strengthText}. Decisive breakouts above resistance often flip it into new support, and vice versa.`,
  };
}

export function getPatternEducation(p: PatternMatch): EducationEntry {
  const relText =
    p.reliability === 3
      ? 'Higher reliability (★3) — multi-candle confirmation.'
      : p.reliability === 2
        ? 'Moderate reliability (★2) — stronger near key S/R levels.'
        : 'Lower reliability (★1) — wait for next-bar confirmation.';
  return {
    title: p.name,
    badge: p.direction,
    what: p.description,
    howToRead: `${relText} Click the card to jump directly to this candle on the chart.`,
  };
}

export const STATS_EDUCATION = {
  range52W: {
    title: '52-Week Range',
    badge: 'Benchmark',
    what: 'Shows where the current price sits between the lowest and highest trades of the past 52 weeks.',
    howToRead:
      'Near 100% indicates price is testing annual highs (strong momentum or potential resistance); near 0% indicates price is near annual lows.',
  } satisfies EducationEntry,
  cards: {
    'Period Return': {
      title: 'Period Return',
      badge: 'Return',
      what: 'Total percentage gain or loss from the first bar to the latest bar in the loaded chart dataset.',
      howToRead: 'Measures raw cumulative performance over the selected window before adjusting for time or volatility.',
    },
    'Ann. Return': {
      title: 'Annualized Return',
      badge: 'Return',
      what: 'Extrapolates the period return to an equivalent yearly compounding rate (for spans of 20+ days).',
      howToRead: 'Lets you compare returns across different timeframes, though short windows can produce exaggerated projections.',
    },
    'Ann. Volatility': {
      title: 'Annualized Volatility',
      badge: 'Risk',
      what: 'Standard deviation of bar-to-bar returns scaled to a full trading year.',
      howToRead: 'Higher values mean larger typical swings and higher uncertainty; lower values indicate steadier price behavior.',
    },
    'Max Drawdown': {
      title: 'Max Drawdown',
      badge: 'Risk',
      what: 'Largest peak-to-trough percentage decline experienced during the analyzed window.',
      howToRead: 'Highlights worst-case historical downside pain—crucial for judging risk tolerance and position sizing.',
    },
    'Sharpe (est.)': {
      title: 'Sharpe Ratio (est.)',
      badge: 'Risk-Adj.',
      what: 'Estimated excess return (assuming a 4% annual risk-free rate) per unit of annualized volatility.',
      howToRead: 'Above 1.0 suggests solid reward relative to risk; below 0 means returns lagged the risk-free baseline.',
    },
    'Sharpe (Rf 4%)': {
      title: 'Sharpe Ratio (Rf = 4.0%)',
      badge: 'Risk-Adj.',
      what: 'Annualized excess return above a 4.0% risk-free rate divided by annualized total volatility.',
      howToRead: 'Above 1.0 suggests solid reward relative to total swings; below 0 means returns trailed the 4% risk-free benchmark.',
    },
    'Sortino (Rf 4%)': {
      title: 'Sortino Ratio (Rf = 4.0%)',
      badge: 'Risk-Adj.',
      what: 'Like Sharpe, but penalizes only downside volatility below the 4% risk-free rate instead of upside spikes.',
      howToRead: 'Higher values indicate strong return per unit of downside risk. Preferred for stocks with asymmetric upside surges.',
    },
    'Calmar Ratio': {
      title: 'Calmar Ratio',
      badge: 'Risk-Adj.',
      what: 'Annualized return divided by the absolute maximum peak-to-trough drawdown over the analyzed window.',
      howToRead: 'Above 1.0 means annualized gains outpaced the worst drawdown; negative values reflect net losses.',
    },
    'Beta (vs SPY)': {
      title: 'Beta (vs SPY)',
      badge: 'Benchmark',
      what: 'Slope of bar-to-bar returns regressed against SPY (S&P 500 ETF) over overlapping dates.',
      howToRead: '1.0 moves with the market; >1.3 amplifies swings; <0.7 behaves more defensively.',
    },
    'RS vs SPY': {
      title: 'Relative Strength vs SPY',
      badge: 'Benchmark',
      what: 'Spread between the symbol’s return and SPY’s return over the exact same overlapping timeframe (percentage points).',
      howToRead: 'Positive values indicate outperformance vs the S&P 500; negative values indicate underperformance.',
    },
    'RS vs QQQ': {
      title: 'Relative Strength vs QQQ',
      badge: 'Benchmark',
      what: 'Spread between the symbol’s return and QQQ’s (Nasdaq-100 ETF) return over the exact same overlapping timeframe.',
      howToRead: 'Positive values indicate outperformance vs large-cap tech/growth; negative values indicate lagging leadership.',
    },
    'Green Bars': {
      title: 'Green Bars %',
      badge: 'Consistency',
      what: 'Percentage of bars where the closing price finished at or above the opening price.',
      howToRead: 'Captures session-level consistency. Above 55% reflects steady buying bias, though big red bars can still outweigh many small green ones.',
    },
    'Best Bar': {
      title: 'Best Bar',
      badge: 'Extreme',
      what: 'Largest single-bar close-to-close percentage gain in the analyzed dataset.',
      howToRead: 'Shows upside tail potential—often driven by earnings surprises, macro catalysts, or short squeezes.',
    },
    'Worst Bar': {
      title: 'Worst Bar',
      badge: 'Extreme',
      what: 'Largest single-bar close-to-close percentage drop in the analyzed dataset.',
      howToRead: 'Illustrates acute gap/shock risk to account for when setting stops or sizing positions.',
    },
    'Avg Volume': {
      title: 'Average Volume',
      badge: 'Liquidity',
      what: 'Mean trading volume per bar across the loaded chart window.',
      howToRead: 'Higher average volume typically means tighter bid–ask spreads and cleaner technical signals.',
    },
    'Rel. Volume': {
      title: 'Relative Volume',
      badge: 'Liquidity',
      what: 'Ratio of the latest bar’s volume divided by the average volume for this window.',
      howToRead: 'Above 1.5x signals elevated activity—often validating breakouts, breakdowns, or major news reactions. While the market is open, daily/weekly/monthly bars reflect partial-session volume vs completed-bar averages (marked “live”).',
    },
    'ATR (14) %': {
      title: 'ATR (14) %',
      badge: 'Volatility',
      what: '14-bar Average True Range expressed as a percentage of the current closing price.',
      howToRead: 'Shows the typical bar swing size relative to price, making it easy to compare volatility across stocks of different prices.',
    },
    'Bars Analyzed': {
      title: 'Bars Analyzed',
      badge: 'Sample',
      what: 'Total number of OHLCV bars currently included in these statistics.',
      howToRead: 'Larger sample sizes make ratios like Volatility, Sharpe, and Green Bars more statistically reliable.',
    },
  } as Record<string, EducationEntry>,
};

export const FUNDAMENTALS_EDUCATION: Record<string, EducationEntry> = {
  marketCap: {
    title: 'Market Capitalization',
    badge: 'Valuation',
    what: 'Total market value of all outstanding shares (Share Price × Shares Outstanding).',
    howToRead: 'Roughly categorizes company size: mega-cap (>$200B), large-cap ($10B–$200B), mid-cap ($2B–$10B), and small-cap (<$2B).',
  },
  enterpriseValue: {
    title: 'Enterprise Value (EV)',
    badge: 'Valuation',
    what: 'Market cap plus total debt minus cash and short-term investments.',
    howToRead: 'Approximates the total takeover cost of the business and helps compare companies with very different debt levels.',
  },
  trailingPE: {
    title: 'P/E Ratio (TTM)',
    badge: 'Valuation',
    what: 'Share price divided by trailing 12-month diluted earnings per share (EPS).',
    howToRead: 'Shows how many dollars investors pay per $1 of recent profit. Compare against sector peers and historical averages rather than in isolation.',
  },
  forwardPE: {
    title: 'Forward P/E Ratio',
    badge: 'Valuation',
    what: 'Share price divided by consensus analyst estimates for next-12-month EPS.',
    howToRead: 'A forward P/E lower than trailing P/E implies analysts expect earnings to grow over the coming year.',
  },
  eps: {
    title: 'Earnings Per Share (EPS)',
    badge: 'Profitability',
    what: 'Net income divided by shares outstanding.',
    howToRead: 'Tracks profit attributable to each share. Rising EPS over multiple years generally supports higher long-term valuations.',
  },
  priceToBook: {
    title: 'Price / Book (P/B)',
    badge: 'Valuation',
    what: 'Share price divided by book value of equity per share (Assets − Liabilities).',
    howToRead: 'Especially useful for banks and asset-heavy businesses. Asset-light software and consumer brands often trade at high P/B ratios.',
  },
  priceToSales: {
    title: 'Price / Sales (P/S)',
    badge: 'Valuation',
    what: 'Market cap divided by trailing 12-month revenue.',
    howToRead: 'Useful for valuing high-growth or not-yet-profitable companies where P/E is negative or distorted.',
  },
  evToEbitda: {
    title: 'EV / EBITDA',
    badge: 'Valuation',
    what: 'Enterprise value divided by earnings before interest, taxes, depreciation, and amortization.',
    howToRead: 'Normalizes valuation across different tax regimes and capital structures; lower values relative to peers often signal cheaper cash earnings.',
  },
  pegRatio: {
    title: 'PEG Ratio',
    badge: 'Valuation',
    what: 'P/E ratio divided by expected earnings growth rate.',
    howToRead: 'A rule of thumb treats ~1.0 as fairly valued relative to growth, below 1.0 as potentially undervalued, and well above 2.0 as richly priced.',
  },
  dividendYield: {
    title: 'Dividend Yield',
    badge: 'Income',
    what: 'Annual dividend per share expressed as a percentage of the current share price.',
    howToRead: 'Shows cash income return per year. Unusually high yields can signal market concern that the payout may be cut.',
  },
  payoutRatio: {
    title: 'Payout Ratio',
    badge: 'Income',
    what: 'Share of net income paid out to shareholders as dividends.',
    howToRead: 'Below 60% typically leaves comfortable room to reinvest and sustain dividends; above 90% can be vulnerable during downturns.',
  },
  beta: {
    title: 'Beta',
    badge: 'Risk',
    what: 'Measures how sensitively the stock moves relative to the broader market (market = 1.0).',
    howToRead: 'Above 1.0 means larger swings than the index; below 1.0 means steadier/defensive behavior; near 0 means largely uncorrelated.',
  },
  shortFloat: {
    title: 'Short % of Float',
    badge: 'Sentiment',
    what: 'Percentage of freely tradable shares currently sold short by investors betting on a decline.',
    howToRead: 'Above 10% indicates heavy bearish positioning—and elevates potential for sharp short-squeeze rallies on positive surprises.',
  },
  grossMargin: {
    title: 'Gross Margin',
    badge: 'Margin',
    what: 'Gross profit divided by revenue after subtracting direct cost of goods or services.',
    howToRead: 'Reflects pricing power and core product economics. Consistently high or expanding gross margins signal a strong moat.',
  },
  operatingMargin: {
    title: 'Operating Margin',
    badge: 'Margin',
    what: 'Operating income (EBIT) divided by revenue after R&D, sales, and administrative costs.',
    howToRead: 'Measures how efficiently core operations turn revenue into profit before financing and taxes.',
  },
  profitMargin: {
    title: 'Net Profit Margin',
    badge: 'Margin',
    what: 'Net income divided by total revenue—the bottom line kept per dollar of sales.',
    howToRead: 'Shows overall profitability after all expenses, interest, and taxes.',
  },
  roe: {
    title: 'Return on Equity (ROE)',
    badge: 'Efficiency',
    what: 'Net income divided by stockholders’ equity.',
    howToRead: 'Higher ROE shows strong returns on shareholder capital, though very high leverage can artificially inflate it.',
  },
  roa: {
    title: 'Return on Assets (ROA)',
    badge: 'Efficiency',
    what: 'Net income divided by total assets.',
    howToRead: 'Measures how efficiently management generates profit from the company’s full asset base, independent of debt mix.',
  },
  debtToEquity: {
    title: 'Debt / Equity',
    badge: 'Leverage',
    what: 'Total debt divided by stockholders’ equity.',
    howToRead: 'Lower values imply conservative financing. Compare within industries—utilities and financials naturally carry more debt than software firms.',
  },
  currentRatio: {
    title: 'Current Ratio',
    badge: 'Liquidity',
    what: 'Current assets divided by current liabilities due within 12 months.',
    howToRead: 'Above 1.0 indicates short-term assets cover near-term obligations; between 1.5 and 3.0 is generally comfortable.',
  },
  freeCashFlow: {
    title: 'Free Cash Flow (FCF)',
    badge: 'Cash Flow',
    what: 'Operating cash flow minus capital expenditures (CapEx). Overview shows Yahoo’s trailing 12-month (TTM) Levered FCF snapshot; the Cash Flow statement reports period Operating CF − CapEx.',
    howToRead: 'Real cash left over to fund buybacks, dividends, debt paydown, or acquisitions. Because Yahoo’s TTM Levered FCF adjusts for debt changes, it can differ from the fiscal statement’s standard FCF.',
  },
  financialHealthMrq: {
    title: 'Financial Health (MRQ)',
    badge: 'Balance Sheet',
    what: 'Most Recent Quarter (MRQ) balance sheet snapshot reported by Yahoo Finance.',
    howToRead: 'Includes cash, cash equivalents & short-term investments vs total debt, Debt/Equity, and Current Ratio. May be newer than the latest annual FY statement.',
  },
  revenueGrowth: {
    title: 'Revenue Growth (YoY)',
    badge: 'Growth',
    what: 'Year-over-year percentage change in latest reported quarterly revenue (Yahoo snapshot).',
    howToRead: 'Tracks top-line demand momentum. Sustaining double-digit growth at large scale is typically rewarded with higher multiples.',
  },
  earningsGrowth: {
    title: 'Earnings Growth (YoY)',
    badge: 'Growth',
    what: 'Year-over-year percentage change in latest reported quarterly earnings/EPS (Yahoo snapshot).',
    howToRead: 'Faster earnings growth than revenue growth indicates operating leverage and expanding margins. Unusual prior-year one-offs can temporarily skew YoY%.',
  },
  analystConsensus: {
    title: 'Wall Street Consensus',
    badge: 'Analysts',
    what: 'Aggregated Buy, Hold, and Sell recommendations from covering sell-side equity research firms.',
    howToRead: 'Compare analyst sentiment alongside technicals: strong alignment boosts conviction, while divergence can highlight contrarian setups or lagging upgrades.',
  },
  analystScore: {
    title: 'Consensus Score (1–5)',
    badge: 'Analysts',
    what: 'Weighted mean rating where 1.0 = Strong Buy, 2.0 = Buy, 3.0 = Hold, 4.0 = Sell, and 5.0 = Strong Sell.',
    howToRead: 'Lower scores are more bullish (1.0–1.5 Strong Buy, 1.5–2.5 Buy, 2.5–3.5 Hold, 3.5+ Sell). Derived from rating distribution when Yahoo omits a direct mean.',
  },
  priceTarget: {
    title: '12-Month Price Target',
    badge: 'Analysts',
    what: 'Low, average (mean), and high 12-month share price forecasts issued by covering analysts.',
    howToRead: 'Wide spreads between low and high targets signal uncertainty; compare implied upside vs. your own valuation and risk tolerance.',
  },
  tradingCentralValuation: {
    title: 'Trading Central Valuation',
    badge: 'Independent',
    what: 'Independent quantitative fair-value assessment comparing the current price against historical multiples and fundamentals.',
    howToRead: 'Labels stock as Undervalued, Fair Value, or Overvalued. Works alongside sell-side ratings as a quick sanity check.',
  },
  divergences: {
    title: 'Auto-Detected Divergences',
    badge: 'Momentum',
    what: 'Scans confirmed price swing highs/lows against RSI (14), OBV, and MACD Histogram to spot disagreements between price and momentum/volume.',
    howToRead: 'Regular Bullish (price LL, ind HL) & Bearish (price HH, ind LH) warn of potential reversals. Hidden divergences often support trend continuation.',
  },
  squeezeReadiness: {
    title: 'Breakout / Squeeze Readiness',
    badge: 'Volatility',
    what: 'Detects when Bollinger Bands (20, 2σ) contract inside Keltner Channels (20, 1.5 ATR) alongside BandWidth percentile and ADX regime.',
    howToRead: 'Tight squeezes store energy for sharp moves once volatility expands. Combine firing direction with volume and nearby S/R distance.',
  },
  confluenceZones: {
    title: 'Confluence Zones',
    badge: 'Structure',
    what: 'Price bands where 2 or more independent levels (S/R, Pivot Points, Volume Profile POC/VAH/VAL, EMA 20/SMA 50/200, Street Avg PT) cluster within 1.5%.',
    howToRead: 'Multi-source zones tend to attract heavier institutional reactions than isolated single indicators.',
  },
  forwardEstimates: {
    title: 'Forward Consensus Estimates',
    badge: 'Estimates',
    what: 'Sell-side analyst EPS and Revenue forecasts for the current/next quarter and fiscal year from Yahoo Finance earningsTrend.',
    howToRead: 'Compare 30d/90d EPS trend revisions and Up/Down counts alongside headline valuation multiples to spot accelerating or deteriorating expectations.',
  },
};
