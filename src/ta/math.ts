import type { Bar, PriceSource } from '../types/market';

export type NumSeries = (number | null)[];

export function getSource(bars: Bar[], source: PriceSource = 'close'): number[] {
  return bars.map((b) => {
    switch (source) {
      case 'open': return b.open;
      case 'high': return b.high;
      case 'low': return b.low;
      case 'hl2': return (b.high + b.low) / 2;
      case 'hlc3': return (b.high + b.low + b.close) / 3;
      case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4;
      case 'close':
      default: return b.close;
    }
  });
}

export function toHeikinAshi(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    out.push({ ...b, open: haOpen, high: haHigh, low: haLow, close: haClose });
  }
  return out;
}

export function sma(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const out: NumSeries = new Array(values.length).fill(null);
  let sum = 0;
  let valid = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) {
      sum += v;
      valid++;
    }
    if (i >= p) {
      const old = values[i - p];
      if (old != null && Number.isFinite(old)) {
        sum -= old;
        valid--;
      }
    }
    if (i >= p - 1 && valid === p) {
      out[i] = sum / p;
    }
  }
  return out;
}

export function ema(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const k = 2 / (p + 1);
  const out: NumSeries = new Array(values.length).fill(null);
  let seedSum = 0;
  let seedCount = 0;
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (prev == null) {
      seedSum += v;
      seedCount++;
      if (seedCount === p) {
        prev = seedSum / p;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

/** Wilder's smoothed moving average (RMA) used by RSI, ATR, ADX */
export function rma(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const out: NumSeries = new Array(values.length).fill(null);
  let seedSum = 0;
  let seedCount = 0;
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (prev == null) {
      seedSum += v;
      seedCount++;
      if (seedCount === p) {
        prev = seedSum / p;
        out[i] = prev;
      }
    } else {
      prev = (prev * (p - 1) + v) / p;
      out[i] = prev;
    }
  }
  return out;
}

export function wma(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const denom = (p * (p + 1)) / 2;
  const out: NumSeries = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = values[i - j];
      if (v == null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v * (p - j);
    }
    if (ok) out[i] = sum / denom;
  }
  return out;
}

export function hma(values: NumSeries, period: number): NumSeries {
  const p = Math.max(2, Math.round(period));
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(p)));
  const wmaHalf = wma(values, half);
  const wmaFull = wma(values, p);
  const diff: NumSeries = values.map((_, i) =>
    wmaHalf[i] != null && wmaFull[i] != null ? 2 * wmaHalf[i]! - wmaFull[i]! : null,
  );
  return wma(diff, sqrtP);
}

export function dema(values: NumSeries, period: number): NumSeries {
  const e1 = ema(values, period);
  const e2 = ema(e1, period);
  return values.map((_, i) => (e1[i] != null && e2[i] != null ? 2 * e1[i]! - e2[i]! : null));
}

export function tema(values: NumSeries, period: number): NumSeries {
  const e1 = ema(values, period);
  const e2 = ema(e1, period);
  const e3 = ema(e2, period);
  return values.map((_, i) =>
    e1[i] != null && e2[i] != null && e3[i] != null
      ? 3 * e1[i]! - 3 * e2[i]! + e3[i]!
      : null,
  );
}

export function vwma(values: NumSeries, volumes: number[], period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const out: NumSeries = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i++) {
    let pv = 0;
    let vv = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const val = values[j];
      if (val == null || !Number.isFinite(val)) {
        ok = false;
        break;
      }
      pv += val * volumes[j];
      vv += volumes[j];
    }
    if (ok && vv > 0) out[i] = pv / vv;
  }
  return out;
}

export function stdev(values: NumSeries, period: number, sample = false): NumSeries {
  const p = Math.max(1, Math.round(period));
  const mean = sma(values, p);
  const out: NumSeries = new Array(values.length).fill(null);
  const div = sample ? Math.max(1, p - 1) : p;
  for (let i = p - 1; i < values.length; i++) {
    const m = mean[i];
    if (m == null) continue;
    let acc = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = values[j];
      if (v == null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      const d = v - m;
      acc += d * d;
    }
    if (ok) out[i] = Math.sqrt(acc / div);
  }
  return out;
}

export function highest(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const out: NumSeries = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i++) {
    let max = -Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = values[j];
      if (v == null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      if (v > max) max = v;
    }
    if (ok && Number.isFinite(max)) out[i] = max;
  }
  return out;
}

export function lowest(values: NumSeries, period: number): NumSeries {
  const p = Math.max(1, Math.round(period));
  const out: NumSeries = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i++) {
    let min = Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = values[j];
      if (v == null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      if (v < min) min = v;
    }
    if (ok && Number.isFinite(min)) out[i] = min;
  }
  return out;
}

export function trueRange(bars: Bar[]): NumSeries {
  return bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const prevClose = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));
  });
}

export function atr(bars: Bar[], period: number): NumSeries {
  return rma(trueRange(bars), period);
}

export function linearRegression(values: NumSeries, period: number): {
  middle: NumSeries;
  stdErr: NumSeries;
} {
  const p = Math.max(2, Math.round(period));
  const middle: NumSeries = new Array(values.length).fill(null);
  const stdErr: NumSeries = new Array(values.length).fill(null);

  let sumX = 0;
  let sumX2 = 0;
  for (let x = 0; x < p; x++) {
    sumX += x;
    sumX2 += x * x;
  }
  const denom = p * sumX2 - sumX * sumX;

  for (let i = p - 1; i < values.length; i++) {
    let sumY = 0;
    let sumXY = 0;
    let ok = true;
    for (let x = 0; x < p; x++) {
      const y = values[i - p + 1 + x];
      if (y == null || !Number.isFinite(y)) {
        ok = false;
        break;
      }
      sumY += y;
      sumXY += x * y;
    }
    if (!ok || denom === 0) continue;
    const slope = (p * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / p;
    middle[i] = intercept + slope * (p - 1);

    let errSq = 0;
    for (let x = 0; x < p; x++) {
      const y = values[i - p + 1 + x]!;
      const fitted = intercept + slope * x;
      const d = y - fitted;
      errSq += d * d;
    }
    stdErr[i] = Math.sqrt(errSq / p);
  }
  return { middle, stdErr };
}

export function computeRsi(closes: number[], period: number): NumSeries {
  const p = Math.max(2, Math.round(period));
  const gains: NumSeries = new Array(closes.length).fill(null);
  const losses: NumSeries = new Array(closes.length).fill(null);
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains[i] = diff > 0 ? diff : 0;
    losses[i] = diff < 0 ? -diff : 0;
  }
  const avgGain = rma(gains, p);
  const avgLoss = rma(losses, p);
  return closes.map((_, i) => {
    const g = avgGain[i];
    const l = avgLoss[i];
    if (g == null || l == null) return null;
    if (l === 0) return g === 0 ? 50 : 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  });
}

export function computeMacd(
  values: NumSeries,
  fast = 12,
  slow = 26,
  signal = 9,
): { macd: NumSeries; signal: NumSeries; histogram: NumSeries } {
  const eFast = ema(values, fast);
  const eSlow = ema(values, slow);
  const macdLine: NumSeries = values.map((_, i) =>
    eFast[i] != null && eSlow[i] != null ? eFast[i]! - eSlow[i]! : null,
  );
  const signalLine = ema(macdLine, signal);
  const histogram: NumSeries = macdLine.map((m, i) =>
    m != null && signalLine[i] != null ? m - signalLine[i]! : null,
  );
  return { macd: macdLine, signal: signalLine, histogram };
}
