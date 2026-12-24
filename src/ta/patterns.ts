import type { Bar, PatternMatch } from '../types/market';

function bodySize(b: Bar): number {
  return Math.abs(b.close - b.open);
}

function rangeSize(b: Bar): number {
  return Math.max(0.00001, b.high - b.low);
}

function upperWick(b: Bar): number {
  return b.high - Math.max(b.open, b.close);
}

function lowerWick(b: Bar): number {
  return Math.min(b.open, b.close) - b.low;
}

function isBull(b: Bar): boolean {
  return b.close > b.open;
}

function isBear(b: Bar): boolean {
  return b.close < b.open;
}

export function detectCandlestickPatterns(bars: Bar[]): PatternMatch[] {
  const out: PatternMatch[] = [];
  if (bars.length < 5) return out;

  // Rolling average body size for adaptive thresholds
  const avgBodies: number[] = new Array(bars.length).fill(0);
  let sum = 0;
  const win = 14;
  for (let i = 0; i < bars.length; i++) {
    sum += bodySize(bars[i]);
    if (i >= win) sum -= bodySize(bars[i - win]);
    avgBodies[i] = sum / Math.min(i + 1, win);
  }

  for (let i = 3; i < bars.length; i++) {
    const c = bars[i];
    const p1 = bars[i - 1];
    const p2 = bars[i - 2];
    const avgB = Math.max(avgBodies[i], rangeSize(c) * 0.25);
    const body = bodySize(c);
    const range = rangeSize(c);
    const uw = upperWick(c);
    const lw = lowerWick(c);

    // Recent short-term trend direction (compare 3 bars back)
    const downtrend = p1.close < bars[i - 3].close;
    const uptrend = p1.close > bars[i - 3].close;

    // 3-bar patterns first (higher reliability)
    if (
      isBull(p2) &&
      isBull(p1) &&
      isBull(c) &&
      bodySize(p2) > avgB * 0.7 &&
      bodySize(p1) > avgB * 0.7 &&
      body > avgB * 0.7 &&
      p1.close > p2.close &&
      c.close > p1.close &&
      p1.open > p2.open && p1.open < p2.close &&
      c.open > p1.open && c.open < p1.close
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Three White Soldiers',
        shortName: '3WS',
        direction: 'bullish',
        reliability: 3,
        description: 'Three consecutive strong bullish candles signaling sustained reversal.',
        price: c.low,
      });
      continue;
    }

    if (
      isBear(p2) &&
      isBear(p1) &&
      isBear(c) &&
      bodySize(p2) > avgB * 0.7 &&
      bodySize(p1) > avgB * 0.7 &&
      body > avgB * 0.7 &&
      p1.close < p2.close &&
      c.close < p1.close &&
      p1.open < p2.open && p1.open > p2.close &&
      c.open < p1.open && c.open > p1.close
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Three Black Crows',
        shortName: '3BC',
        direction: 'bearish',
        reliability: 3,
        description: 'Three consecutive strong bearish candles indicating selling momentum.',
        price: c.high,
      });
      continue;
    }

    // Morning Star
    if (
      downtrend &&
      isBear(p2) &&
      bodySize(p2) > avgB * 0.8 &&
      bodySize(p1) < avgB * 0.45 &&
      isBull(c) &&
      body > avgB * 0.7 &&
      c.close > (p2.open + p2.close) / 2
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Morning Star',
        shortName: 'MS',
        direction: 'bullish',
        reliability: 3,
        description: 'Three-candle bullish reversal after a decline.',
        price: c.low,
      });
      continue;
    }

    // Evening Star
    if (
      uptrend &&
      isBull(p2) &&
      bodySize(p2) > avgB * 0.8 &&
      bodySize(p1) < avgB * 0.45 &&
      isBear(c) &&
      body > avgB * 0.7 &&
      c.close < (p2.open + p2.close) / 2
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Evening Star',
        shortName: 'ES',
        direction: 'bearish',
        reliability: 3,
        description: 'Three-candle bearish reversal after an advance.',
        price: c.high,
      });
      continue;
    }

    // Bullish Engulfing
    if (
      downtrend &&
      isBear(p1) &&
      isBull(c) &&
      c.open <= p1.close &&
      c.close >= p1.open &&
      body > bodySize(p1) * 1.05 &&
      body > avgB * 0.65
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Bullish Engulfing',
        shortName: 'BE',
        direction: 'bullish',
        reliability: 2,
        description: 'Bullish body completely engulfs the prior bearish candle.',
        price: c.low,
      });
      continue;
    }

    // Bearish Engulfing
    if (
      uptrend &&
      isBull(p1) &&
      isBear(c) &&
      c.open >= p1.close &&
      c.close <= p1.open &&
      body > bodySize(p1) * 1.05 &&
      body > avgB * 0.65
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Bearish Engulfing',
        shortName: 'BE-',
        direction: 'bearish',
        reliability: 2,
        description: 'Bearish body completely engulfs the prior bullish candle.',
        price: c.high,
      });
      continue;
    }

    // Piercing Line
    if (
      downtrend &&
      isBear(p1) &&
      bodySize(p1) > avgB * 0.8 &&
      isBull(c) &&
      c.open < p1.low &&
      c.close > (p1.open + p1.close) / 2 &&
      c.close < p1.open
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Piercing Line',
        shortName: 'PL',
        direction: 'bullish',
        reliability: 2,
        description: 'Opens below prior low and closes above the midpoint of the prior red body.',
        price: c.low,
      });
      continue;
    }

    // Dark Cloud Cover
    if (
      uptrend &&
      isBull(p1) &&
      bodySize(p1) > avgB * 0.8 &&
      isBear(c) &&
      c.open > p1.high &&
      c.close < (p1.open + p1.close) / 2 &&
      c.close > p1.open
    ) {
      out.push({
        index: i,
        time: c.time,
        name: 'Dark Cloud Cover',
        shortName: 'DCC',
        direction: 'bearish',
        reliability: 2,
        description: 'Opens above prior high and closes below the midpoint of the prior green body.',
        price: c.high,
      });
      continue;
    }

    // Hammer / Hanging Man
    if (body > 0 && lw >= body * 2.1 && uw <= body * 0.5 && range > avgB * 0.8) {
      if (downtrend) {
        out.push({
          index: i,
          time: c.time,
          name: 'Hammer',
          shortName: 'H',
          direction: 'bullish',
          reliability: 2,
          description: 'Long lower shadow after decline showing buyers rejecting lower prices.',
          price: c.low,
        });
        continue;
      } else if (uptrend) {
        out.push({
          index: i,
          time: c.time,
          name: 'Hanging Man',
          shortName: 'HM',
          direction: 'bearish',
          reliability: 1,
          description: 'Long lower shadow after rally warning of potential weakening momentum.',
          price: c.high,
        });
        continue;
      }
    }

    // Shooting Star / Inverted Hammer
    if (body > 0 && uw >= body * 2.1 && lw <= body * 0.5 && range > avgB * 0.8) {
      if (uptrend) {
        out.push({
          index: i,
          time: c.time,
          name: 'Shooting Star',
          shortName: 'SS',
          direction: 'bearish',
          reliability: 2,
          description: 'Long upper shadow after rally signaling seller rejection.',
          price: c.high,
        });
        continue;
      } else if (downtrend) {
        out.push({
          index: i,
          time: c.time,
          name: 'Inverted Hammer',
          shortName: 'IH',
          direction: 'bullish',
          reliability: 1,
          description: 'Long upper shadow in downtrend indicating initial buying test.',
          price: c.low,
        });
        continue;
      }
    }

    // Marubozu
    if (body > avgB * 1.8 && uw <= body * 0.06 && lw <= body * 0.06) {
      out.push({
        index: i,
        time: c.time,
        name: isBull(c) ? 'Bullish Marubozu' : 'Bearish Marubozu',
        shortName: isBull(c) ? 'M+' : 'M-',
        direction: isBull(c) ? 'bullish' : 'bearish',
        reliability: 2,
        description: 'Full-bodied conviction candle with virtually no wicks.',
        price: isBull(c) ? c.low : c.high,
      });
      continue;
    }

    // Doji variants
    if (body <= range * 0.08 && range > avgB * 0.4) {
      if (lw >= range * 0.7 && uw <= range * 0.1) {
        out.push({
          index: i,
          time: c.time,
          name: 'Dragonfly Doji',
          shortName: 'DD',
          direction: 'bullish',
          reliability: 1,
          description: 'Open and close near the high with a long lower wick.',
          price: c.low,
        });
      } else if (uw >= range * 0.7 && lw <= range * 0.1) {
        out.push({
          index: i,
          time: c.time,
          name: 'Gravestone Doji',
          shortName: 'GD',
          direction: 'bearish',
          reliability: 1,
          description: 'Open and close near the low with a long upper wick.',
          price: c.high,
        });
      } else {
        out.push({
          index: i,
          time: c.time,
          name: 'Doji',
          shortName: 'D',
          direction: 'neutral',
          reliability: 1,
          description: 'Indecision candle where open and close are nearly equal.',
          price: c.high,
        });
      }
    }
  }

  return out;
}
