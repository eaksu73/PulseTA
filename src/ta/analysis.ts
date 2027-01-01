import type {
  Bar,
  ConfluenceZone,
  DivergenceSignal,
  PeriodPerformance,
  PivotLevels,
  PivotMethod,
  QuoteMeta,
  RiskStats,
  SignalAction,
  SignalItem,
  SqueezeReadiness,
  SupportResistanceLevel,
  TechnicalSummary,
  VolumeProfileBucket,
} from '../types/market';
import {
  atr,
  computeMacd,
  computeRsi,
  ema,
  highest,
  hma,
  lowest,
  rma,
  sma,
  stdev,
  vwma,
} from './math';

function ratingFromScore(score: number): TechnicalSummary['rating'] {
  if (score <= -0.5) return 'Strong Sell';
  if (score <= -0.1) return 'Sell';
  if (score < 0.1) return 'Neutral';
  if (score < 0.5) return 'Buy';
  return 'Strong Buy';
}

function lastVal<T>(arr: (T | null)[]): T | null {
  return arr.length ? arr[arr.length - 1] : null;
}

function prevVal<T>(arr: (T | null)[]): T | null {
  return arr.length > 1 ? arr[arr.length - 2] : null;
}

function computeMaSlope(arr: (number | null)[]): 'up' | 'down' | 'flat' {
  const len = arr.length;
  if (len < 4) return 'flat';
  const curr = arr[len - 1];
  const prev = arr[len - 4];
  if (curr == null || prev == null || prev === 0 || !Number.isFinite(curr) || !Number.isFinite(prev)) {
    return 'flat';
  }
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  if (pct > 0.05) return 'up';
  if (pct < -0.05) return 'down';
  return 'flat';
}

export function resampleBarsToWeekly(dailyBars: Bar[]): Bar[] {
  if (!dailyBars.length) return [];
  const buckets = new Map<number, Bar>();
  const keys: number[] = [];
  for (const b of dailyBars) {
    // Monday-anchored UTC week index
    const wk = Math.floor((b.time - 345600) / 604800);
    const existing = buckets.get(wk);
    if (!existing) {
      buckets.set(wk, {
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        adjClose: b.adjClose,
        volume: b.volume,
      });
      keys.push(wk);
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.adjClose = b.adjClose;
      existing.volume += b.volume;
    }
  }
  keys.sort((a, b) => a - b);
  return keys.map((k) => buckets.get(k)!);
}

export function resampleBarsToMonthly(dailyBars: Bar[]): Bar[] {
  if (!dailyBars.length) return [];
  const buckets = new Map<string, Bar>();
  const keys: string[] = [];
  for (const b of dailyBars) {
    const d = new Date(b.time * 1000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        adjClose: b.adjClose,
        volume: b.volume,
      });
      keys.push(key);
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.adjClose = b.adjClose;
      existing.volume += b.volume;
    }
  }
  keys.sort();
  return keys.map((k) => buckets.get(k)!);
}

export function computeTechnicalSummary(bars: Bar[]): TechnicalSummary | null {
  if (bars.length < 20) return null;
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const volumes = bars.map((b) => b.volume);
  const lastPrice = closes[closes.length - 1];

  const oscItems: SignalItem[] = [];
  const maItems: SignalItem[] = [];

  // 1. RSI (14)
  const rsiArr = computeRsi(closes, 14);
  const rsi = lastVal(rsiArr);
  const rsiPrev = prevVal(rsiArr);
  if (rsi != null) {
    let action: SignalAction = 'Neutral';
    if (rsi < 30 && (rsiPrev == null || rsi > rsiPrev)) action = 'Buy';
    else if (rsi > 70 && (rsiPrev == null || rsi < rsiPrev)) action = 'Sell';
    oscItems.push({ name: 'RSI (14)', value: rsi, displayValue: rsi.toFixed(2), action, category: 'oscillator' });
  }

  // 2. Stochastic %K (14,3,3)
  const hh14 = highest(highs, 14);
  const ll14 = lowest(lows, 14);
  const rawK = closes.map((c, i) =>
    hh14[i] != null && ll14[i] != null && hh14[i]! !== ll14[i]!
      ? ((c - ll14[i]!) / (hh14[i]! - ll14[i]!)) * 100
      : null,
  );
  const kArr = sma(rawK, 3);
  const dArr = sma(kArr, 3);
  const k = lastVal(kArr), d = lastVal(dArr);
  if (k != null && d != null) {
    let action: SignalAction = 'Neutral';
    if (k < 20 && d < 20 && k > d) action = 'Buy';
    else if (k > 80 && d > 80 && k < d) action = 'Sell';
    oscItems.push({
      name: 'Stoch %K (14,3,3)',
      value: k,
      displayValue: `${k.toFixed(1)} / ${d.toFixed(1)}`,
      action,
      category: 'oscillator',
    });
  }

  // 3. CCI (20)
  const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
  const tpMa = sma(tp, 20);
  const cciVals: (number | null)[] = new Array(bars.length).fill(null);
  for (let i = 19; i < bars.length; i++) {
    let mad = 0;
    for (let j = i - 19; j <= i; j++) mad += Math.abs(tp[j] - tpMa[i]!);
    mad /= 20;
    cciVals[i] = mad === 0 ? 0 : (tp[i] - tpMa[i]!) / (0.015 * mad);
  }
  const cci = lastVal(cciVals), cciPrev = prevVal(cciVals);
  if (cci != null) {
    let action: SignalAction = 'Neutral';
    if (cci < -100 && (cciPrev == null || cci > cciPrev)) action = 'Buy';
    else if (cci > 100 && (cciPrev == null || cci < cciPrev)) action = 'Sell';
    oscItems.push({ name: 'CCI (20)', value: cci, displayValue: cci.toFixed(1), action, category: 'oscillator' });
  }

  // 4. ADX (14)
  const trArr: (number | null)[] = new Array(bars.length).fill(null);
  const pdm: (number | null)[] = new Array(bars.length).fill(null);
  const mdm: (number | null)[] = new Array(bars.length).fill(null);
  for (let i = 1; i < bars.length; i++) {
    const up = bars[i].high - bars[i - 1].high;
    const dn = bars[i - 1].low - bars[i].low;
    pdm[i] = up > dn && up > 0 ? up : 0;
    mdm[i] = dn > up && dn > 0 ? dn : 0;
    trArr[i] = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close));
  }
  const sTr = rma(trArr, 14);
  const sP = rma(pdm, 14);
  const sM = rma(mdm, 14);
  const pdi = sTr.map((t, i) => (t && sP[i] != null ? (sP[i]! / t) * 100 : null));
  const mdi = sTr.map((t, i) => (t && sM[i] != null ? (sM[i]! / t) * 100 : null));
  const dx = pdi.map((p, i) => (p != null && mdi[i] != null && p + mdi[i]! !== 0 ? (Math.abs(p - mdi[i]!) / (p + mdi[i]!)) * 100 : null));
  const adxArr = rma(dx, 14);
  const adx = lastVal(adxArr), lp = lastVal(pdi), lm = lastVal(mdi);
  if (adx != null && lp != null && lm != null) {
    let action: SignalAction = 'Neutral';
    if (adx > 20 && lp > lm) action = 'Buy';
    else if (adx > 20 && lm > lp) action = 'Sell';
    oscItems.push({
      name: 'ADX (14)',
      value: adx,
      displayValue: adx.toFixed(1),
      subText: `+${lp.toFixed(0)}/−${lm.toFixed(0)}`,
      action,
      category: 'oscillator',
    });
  }

  // 5. Awesome Oscillator
  const hl2 = bars.map((b) => (b.high + b.low) / 2);
  const aoFast = sma(hl2, 5);
  const aoSlow = sma(hl2, 34);
  const aoArr = hl2.map((_, i) => (aoFast[i] != null && aoSlow[i] != null ? aoFast[i]! - aoSlow[i]! : null));
  const ao = lastVal(aoArr), aoPrev = prevVal(aoArr);
  if (ao != null && aoPrev != null) {
    let action: SignalAction = 'Neutral';
    if (ao > 0 && ao > aoPrev) action = 'Buy';
    else if (ao < 0 && ao < aoPrev) action = 'Sell';
    oscItems.push({ name: 'Awesome Osc', value: ao, displayValue: ao.toFixed(2), action, category: 'oscillator' });
  }

  // 6. Momentum (10)
  if (closes.length > 12) {
    const mom = closes[closes.length - 1] - closes[closes.length - 11];
    const momPrev = closes[closes.length - 2] - closes[closes.length - 12];
    let action: SignalAction = 'Neutral';
    if (mom > momPrev) action = 'Buy';
    else if (mom < momPrev) action = 'Sell';
    oscItems.push({
      name: 'Momentum (10)',
      value: mom,
      displayValue: mom.toFixed(2),
      action,
      category: 'oscillator',
      tooltipNote:
        'Signal compares current 10-bar momentum against the prior bar (rising = Buy, falling = Sell), even when momentum is above zero.',
    });
  }

  // 7. MACD (12,26,9)
  const macdObj = computeMacd(closes, 12, 26, 9);
  const macdV = lastVal(macdObj.macd), sigV = lastVal(macdObj.signal);
  if (macdV != null && sigV != null) {
    const action: SignalAction = macdV > sigV ? 'Buy' : macdV < sigV ? 'Sell' : 'Neutral';
    const histV = macdV - sigV;
    oscItems.push({
      name: 'MACD (12,26)',
      value: macdV,
      displayValue: `${macdV.toFixed(2)} / ${sigV.toFixed(2)}`,
      subText: `H ${histV >= 0 ? '+' : ''}${histV.toFixed(2)}`,
      action,
      category: 'oscillator',
    });
  }

  // 8. Williams %R (14)
  const wrArr = closes.map((c, i) =>
    hh14[i] != null && ll14[i] != null && hh14[i]! !== ll14[i]!
      ? ((hh14[i]! - c) / (hh14[i]! - ll14[i]!)) * -100
      : null,
  );
  const wr = lastVal(wrArr), wrPrev = prevVal(wrArr);
  if (wr != null) {
    let action: SignalAction = 'Neutral';
    if (wr < -80 && (wrPrev == null || wr > wrPrev)) action = 'Buy';
    else if (wr > -20 && (wrPrev == null || wr < wrPrev)) action = 'Sell';
    oscItems.push({ name: 'Williams %R (14)', value: wr, displayValue: wr.toFixed(1), action, category: 'oscillator' });
  }

  // 9. Stoch RSI
  const rHH = highest(rsiArr, 14);
  const rLL = lowest(rsiArr, 14);
  const sRsiRaw = rsiArr.map((r, i) =>
    r != null && rHH[i] != null && rLL[i] != null && rHH[i]! !== rLL[i]!
      ? ((r - rLL[i]!) / (rHH[i]! - rLL[i]!)) * 100
      : null,
  );
  const srK = sma(sRsiRaw, 3);
  const srD = sma(srK, 3);
  const srKv = lastVal(srK), srDv = lastVal(srD);
  if (srKv != null && srDv != null) {
    let action: SignalAction = 'Neutral';
    if (srKv < 20 && srKv > srDv) action = 'Buy';
    else if (srKv > 80 && srKv < srDv) action = 'Sell';
    oscItems.push({
      name: 'Stoch RSI (14)',
      value: srKv,
      displayValue: `${srKv.toFixed(1)} / ${srDv.toFixed(1)}`,
      action,
      category: 'oscillator',
    });
  }

  // 10. Bull/Bear Power (Elder Ray 13)
  const e13 = lastVal(ema(closes, 13));
  if (e13 != null) {
    const bp = highs[highs.length - 1] - e13;
    const brp = lows[lows.length - 1] - e13;
    const sumPower = bp + brp;
    const action: SignalAction = sumPower > 0 ? 'Buy' : sumPower < 0 ? 'Sell' : 'Neutral';
    oscItems.push({ name: 'Bull/Bear Power', value: sumPower, displayValue: sumPower.toFixed(2), action, category: 'oscillator' });
  }

  // Moving Averages
  const maPeriods = [10, 20, 30, 50, 100, 200];
  for (const p of maPeriods) {
    const sArr = sma(closes, p);
    const s = lastVal(sArr);
    if (s != null) {
      maItems.push({
        name: `SMA (${p})`,
        value: s,
        displayValue: s.toFixed(2),
        action: lastPrice > s ? 'Buy' : lastPrice < s ? 'Sell' : 'Neutral',
        category: 'moving-average',
        slope: computeMaSlope(sArr),
      });
    }
    const eArr = ema(closes, p);
    const e = lastVal(eArr);
    if (e != null) {
      maItems.push({
        name: `EMA (${p})`,
        value: e,
        displayValue: e.toFixed(2),
        action: lastPrice > e ? 'Buy' : lastPrice < e ? 'Sell' : 'Neutral',
        category: 'moving-average',
        slope: computeMaSlope(eArr),
      });
    }
  }

  const vwma20Arr = vwma(closes, volumes, 20);
  const vwma20 = lastVal(vwma20Arr);
  if (vwma20 != null) {
    maItems.push({
      name: 'VWMA (20)',
      value: vwma20,
      displayValue: vwma20.toFixed(2),
      action: lastPrice > vwma20 ? 'Buy' : lastPrice < vwma20 ? 'Sell' : 'Neutral',
      category: 'moving-average',
      slope: computeMaSlope(vwma20Arr),
    });
  }

  const hma9Arr = hma(closes, 9);
  const hma9 = lastVal(hma9Arr);
  if (hma9 != null) {
    maItems.push({
      name: 'HMA (9)',
      value: hma9,
      displayValue: hma9.toFixed(2),
      action: lastPrice > hma9 ? 'Buy' : lastPrice < hma9 ? 'Sell' : 'Neutral',
      category: 'moving-average',
      slope: computeMaSlope(hma9Arr),
    });
  }

  const countGroup = (items: SignalItem[]) => {
    let buy = 0, sell = 0, neutral = 0;
    for (const it of items) {
      if (it.action === 'Buy') buy++;
      else if (it.action === 'Sell') sell++;
      else neutral++;
    }
    const total = Math.max(1, items.length);
    const score = (buy - sell) / total;
    return { buy, sell, neutral, score, rating: ratingFromScore(score), items };
  };

  const oscGroup = countGroup(oscItems);
  const maGroup = countGroup(maItems);
  const allBuy = oscGroup.buy + maGroup.buy;
  const allSell = oscGroup.sell + maGroup.sell;
  const allNeutral = oscGroup.neutral + maGroup.neutral;
  const totalScore = (allBuy - allSell) / Math.max(1, allBuy + allSell + allNeutral);

  return {
    rating: ratingFromScore(totalScore),
    score: totalScore,
    buyCount: allBuy,
    sellCount: allSell,
    neutralCount: allNeutral,
    oscillators: oscGroup,
    movingAverages: maGroup,
  };
}

function clampPositive(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function getBarsPerYear(interval?: string, isIntraday?: boolean): number {
  switch (String(interval || '').toLowerCase()) {
    case '1m': return 252 * 390;
    case '2m': return 252 * 195;
    case '5m': return 252 * 78;
    case '15m': return 252 * 26;
    case '30m': return 252 * 13;
    case '60m':
    case '1h': return 252 * 6.5;
    case '90m': return 252 * (6.5 / 1.5);
    case '1d': return 252;
    case '5d':
    case '1wk': return 52;
    case '1mo': return 12;
    case '3mo': return 4;
    default: return isIntraday ? 252 * 6.5 : 252;
  }
}

export function computePivotLevels(bars: Bar[], method: PivotMethod = 'standard'): PivotLevels | null {
  if (bars.length < 2) return null;
  // Use previous completed bar or prior 20-bar range if daily/weekly dataset
  const slice = bars.length > 30 ? bars.slice(-21, -1) : bars.slice(0, -1);
  const h = Math.max(...slice.map((b) => b.high));
  const l = Math.min(...slice.map((b) => b.low));
  const c = slice[slice.length - 1].close;
  const range = h - l;

  switch (method) {
    case 'fibonacci': {
      const p = (h + l + c) / 3;
      return {
        method,
        pivot: p,
        resistances: [
          { label: 'R1', value: p + 0.382 * range },
          { label: 'R2', value: p + 0.618 * range },
          { label: 'R3', value: p + 1.0 * range },
        ],
        supports: [
          { label: 'S1', value: clampPositive(p - 0.382 * range) },
          { label: 'S2', value: clampPositive(p - 0.618 * range) },
          { label: 'S3', value: clampPositive(p - 1.0 * range) },
        ],
      };
    }
    case 'camarilla': {
      const p = (h + l + c) / 3;
      return {
        method,
        pivot: p,
        resistances: [
          { label: 'R1', value: c + (range * 1.1) / 12 },
          { label: 'R2', value: c + (range * 1.1) / 6 },
          { label: 'R3', value: c + (range * 1.1) / 4 },
          { label: 'R4', value: c + (range * 1.1) / 2 },
        ],
        supports: [
          { label: 'S1', value: clampPositive(c - (range * 1.1) / 12) },
          { label: 'S2', value: clampPositive(c - (range * 1.1) / 6) },
          { label: 'S3', value: clampPositive(c - (range * 1.1) / 4) },
          { label: 'S4', value: clampPositive(c - (range * 1.1) / 2) },
        ],
      };
    }
    case 'woodie': {
      const p = (h + l + 2 * c) / 4;
      return {
        method,
        pivot: p,
        resistances: [
          { label: 'R1', value: 2 * p - l },
          { label: 'R2', value: p + range },
          { label: 'R3', value: h + 2 * (p - l) },
        ],
        supports: [
          { label: 'S1', value: clampPositive(2 * p - h) },
          { label: 'S2', value: clampPositive(p - range) },
          { label: 'S3', value: clampPositive(l - 2 * (h - p)) },
        ],
      };
    }
    case 'standard':
    default: {
      const p = (h + l + c) / 3;
      return {
        method: 'standard',
        pivot: p,
        resistances: [
          { label: 'R1', value: 2 * p - l },
          { label: 'R2', value: p + range },
          { label: 'R3', value: h + 2 * (p - l) },
        ],
        supports: [
          { label: 'S1', value: clampPositive(2 * p - h) },
          { label: 'S2', value: clampPositive(p - range) },
          { label: 'S3', value: clampPositive(l - 2 * (h - p)) },
        ],
      };
    }
  }
}

export function detectSupportResistance(
  bars: Bar[],
  maxLevels = 6,
  options?: { balanced?: boolean },
): SupportResistanceLevel[] {
  if (bars.length < 15) return [];
  const balanced = options?.balanced ?? true;
  const lastClose = bars[bars.length - 1].close;
  const look = 4;
  const candidates: number[] = [];
  const lowCandidates: number[] = [];

  for (let i = look; i < bars.length - look; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - look; j <= i + look; j++) {
      if (j === i) continue;
      if (bars[j].high > bars[i].high) isHigh = false;
      if (bars[j].low < bars[i].low) isLow = false;
    }
    if (isHigh) candidates.push(bars[i].high);
    if (isLow) {
      candidates.push(bars[i].low);
      lowCandidates.push(bars[i].low);
    }
  }

  if (!candidates.length) return [];
  candidates.sort((a, b) => a - b);

  const tol = lastClose * 0.015;
  const clusters: { sum: number; count: number }[] = [];
  for (const val of candidates) {
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(val - last.sum / last.count) <= tol) {
      last.sum += val;
      last.count++;
    } else {
      clusters.push({ sum: val, count: 1 });
    }
  }

  const clusteredLevels: SupportResistanceLevel[] = clusters
    .filter((c) => c.count >= 2)
    .map((c) => {
      const price = c.sum / c.count;
      return {
        price,
        type: (price >= lastClose ? 'resistance' : 'support') as 'support' | 'resistance',
        touches: c.count,
        strength: Math.min(3, c.count >= 5 ? 3 : c.count >= 3 ? 2 : 1),
      };
    });

  if (!balanced) {
    return clusteredLevels
      .sort((a, b) => b.touches - a.touches || Math.abs(a.price - lastClose) - Math.abs(b.price - lastClose))
      .slice(0, maxLevels)
      .sort((a, b) => b.price - a.price);
  }

  const maxRes = Math.ceil(maxLevels / 2);
  const maxSup = Math.floor(maxLevels / 2);

  const resLevels = clusteredLevels
    .filter((l) => l.type === 'resistance')
    .sort((a, b) => b.touches - a.touches || Math.abs(a.price - lastClose) - Math.abs(b.price - lastClose))
    .slice(0, maxRes);

  const supLevels = clusteredLevels
    .filter((l) => l.type === 'support')
    .sort((a, b) => b.touches - a.touches || Math.abs(a.price - lastClose) - Math.abs(b.price - lastClose))
    .slice(0, maxSup);

  // Fill remaining support slots with distinct single-touch swing lows below price
  // so stocks trading near 52W lows still surface structural support floors.
  if (supLevels.length < maxSup) {
    const distinctLows = lowCandidates
      .filter((p) => p < lastClose && p > 0)
      .sort((a, b) => b - a); // nearest below price first
    for (const p of distinctLows) {
      if (supLevels.length >= maxSup) break;
      const tooClose = supLevels.some((s) => Math.abs(s.price - p) <= tol);
      if (!tooClose) {
        supLevels.push({ price: p, type: 'support', touches: 1, strength: 1 });
      }
    }
  }

  return [...resLevels, ...supLevels].sort((a, b) => b.price - a.price);
}

export function computeRiskStats(
  bars: Bar[],
  fiftyTwoLow: number | null,
  fiftyTwoHigh: number | null,
  isIntraday: boolean,
  interval?: string,
  marketState?: QuoteMeta['marketState'],
): RiskStats | null {
  if (bars.length < 2) return null;
  const first = bars[0];
  const last = bars[bars.length - 1];
  const periodReturnPct = first.close > 0 ? ((last.close - first.close) / first.close) * 100 : 0;

  const returns: number[] = [];
  let greenCount = 0;
  let bestBarPct = -Infinity;
  let worstBarPct = Infinity;
  let peak = bars[0].high;
  let maxDd = 0;
  let periodHigh = -Infinity;
  let periodLow = Infinity;
  let sumVol = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.high > periodHigh) periodHigh = b.high;
    if (b.low < periodLow) periodLow = b.low;
    if (b.high > peak) peak = b.high;
    const dd = peak > 0 ? ((b.low - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
    sumVol += b.volume;
    if (b.close >= b.open) greenCount++;
    if (i > 0 && bars[i - 1].close > 0) {
      const r = (b.close - bars[i - 1].close) / bars[i - 1].close;
      returns.push(r);
      const rp = r * 100;
      if (rp > bestBarPct) bestBarPct = rp;
      if (rp < worstBarPct) worstBarPct = rp;
    }
  }

  const effectiveInterval = interval || (isIntraday ? '1h' : '1d');
  const barsPerYear = getBarsPerYear(effectiveInterval, isIntraday);
  const meanR = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const varR =
    returns.length > 1
      ? returns.reduce((a, r) => a + (r - meanR) * (r - meanR), 0) / (returns.length - 1)
      : 0;
  const stdR = Math.sqrt(varR);
  const annualizedVolPct = stdR * Math.sqrt(barsPerYear) * 100;
  const spanDays = Math.max(1, (last.time - first.time) / 86400);
  const annualizedReturnPct =
    spanDays >= 20 && first.close > 0
      ? (Math.pow(last.close / first.close, 365 / spanDays) - 1) * 100
      : periodReturnPct;
  const riskFreeRateAnnual = 0.04;
  const rfPerBar = riskFreeRateAnnual / barsPerYear;
  const sharpeRatio = stdR > 0 ? ((meanR - rfPerBar) / stdR) * Math.sqrt(barsPerYear) : 0;
  const downsideSq = returns.reduce((acc, r) => {
    const diff = Math.min(0, r - rfPerBar);
    return acc + diff * diff;
  }, 0);
  const downsideDev = returns.length > 0 ? Math.sqrt(downsideSq / returns.length) : 0;
  const sortinoRatio =
    downsideDev > 0 ? ((meanR - rfPerBar) / downsideDev) * Math.sqrt(barsPerYear) : 0;
  const calmarRatio = maxDd < 0 ? annualizedReturnPct / Math.abs(maxDd) : null;
  const avgVolume = sumVol / bars.length;
  const relativeVolume = avgVolume > 0 ? last.volume / avgVolume : 1;
  const relVolIsPartial =
    marketState === 'OPEN' && (effectiveInterval === '1d' || effectiveInterval === '1wk' || effectiveInterval === '1mo');

  const atrArr = atr(bars, 14);
  const lastAtr = lastVal(atrArr);
  const atrPct = lastAtr != null && last.close > 0 ? (lastAtr / last.close) * 100 : null;

  const rangePosition52W =
    fiftyTwoLow != null && fiftyTwoHigh != null && fiftyTwoHigh > fiftyTwoLow
      ? Math.max(0, Math.min(100, ((last.close - fiftyTwoLow) / (fiftyTwoHigh - fiftyTwoLow)) * 100))
      : null;

  return {
    periodReturnPct,
    annualizedReturnPct,
    annualizedVolPct,
    sharpeRatio,
    sharpeRiskFreeRatePct: 4.0,
    sortinoRatio,
    calmarRatio,
    maxDrawdownPct: maxDd,
    avgVolume,
    relativeVolume,
    greenDayPct: (greenCount / bars.length) * 100,
    bestBarPct: Number.isFinite(bestBarPct) ? bestBarPct : 0,
    worstBarPct: Number.isFinite(worstBarPct) ? worstBarPct : 0,
    rangePosition52W,
    atrPct,
    periodHigh,
    periodLow,
    barCount: bars.length,
    interval: effectiveInterval,
    relVolIsPartial,
  };
}

export function computeBenchmarkComparison(
  bars: Bar[],
  benchmarkBars: Bar[],
): { beta: number | null; relativeStrengthPct: number | null } {
  if (bars.length < 2 || benchmarkBars.length < 2) {
    return { beta: null, relativeStrengthPct: null };
  }
  const isDailyOrHigher =
    bars[bars.length - 1].time - bars[0].time > 10 * 86400 &&
    (bars[1].time - bars[0].time >= 12 * 3600 || benchmarkBars[1].time - benchmarkBars[0].time >= 12 * 3600);
  const keyOf = (t: number) =>
    isDailyOrHigher ? new Date(t * 1000).toISOString().slice(0, 10) : String(t);

  const benchMap = new Map<string, number>();
  for (const b of benchmarkBars) {
    if (b.close > 0) benchMap.set(keyOf(b.time), b.close);
  }

  const aligned: { symClose: number; benchClose: number }[] = [];
  for (const b of bars) {
    const bc = benchMap.get(keyOf(b.time));
    if (bc != null && b.close > 0 && bc > 0) {
      aligned.push({ symClose: b.close, benchClose: bc });
    }
  }

  if (aligned.length < 2) return { beta: null, relativeStrengthPct: null };

  const first = aligned[0];
  const last = aligned[aligned.length - 1];
  const symRetPct = ((last.symClose - first.symClose) / first.symClose) * 100;
  const benchRetPct = ((last.benchClose - first.benchClose) / first.benchClose) * 100;
  const relativeStrengthPct = symRetPct - benchRetPct;

  if (aligned.length < 11) return { beta: null, relativeStrengthPct };

  const rs: number[] = [];
  const rb: number[] = [];
  for (let i = 1; i < aligned.length; i++) {
    rs.push((aligned[i].symClose - aligned[i - 1].symClose) / aligned[i - 1].symClose);
    rb.push((aligned[i].benchClose - aligned[i - 1].benchClose) / aligned[i - 1].benchClose);
  }
  const meanS = rs.reduce((a, b) => a + b, 0) / rs.length;
  const meanB = rb.reduce((a, b) => a + b, 0) / rb.length;
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < rs.length; i++) {
    const db = rb[i] - meanB;
    cov += (rs[i] - meanS) * db;
    varB += db * db;
  }
  const beta = varB > 0 ? cov / varB : null;
  return { beta, relativeStrengthPct };
}

export function computePeriodPerformance(
  bars: Bar[],
  options: {
    label: string;
    isCustom: boolean;
    isIntraday: boolean;
    interval?: string;
    baselinePrice?: number | null;
  },
): PeriodPerformance | null {
  if (!bars.length) return null;
  const first = bars[0];
  const last = bars[bars.length - 1];
  const startPrice =
    options.baselinePrice != null && Number.isFinite(options.baselinePrice) && options.baselinePrice > 0
      ? options.baselinePrice
      : first.close;
  const endPrice = last.close;
  const change = endPrice - startPrice;
  const changePct = startPrice > 0 ? (change / startPrice) * 100 : 0;

  let high = -Infinity;
  let low = Infinity;
  let peak = startPrice;
  let maxDrawdownPct = 0;
  let sumVol = 0;
  const returns: number[] = [];

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    if (b.high > peak) peak = b.high;
    const dd = peak > 0 ? ((b.low - peak) / peak) * 100 : 0;
    if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    sumVol += b.volume;
    if (i > 0 && bars[i - 1].close > 0) {
      returns.push((b.close - bars[i - 1].close) / bars[i - 1].close);
    }
  }

  let volatilityPct: number | null = null;
  if (returns.length >= 2) {
    const meanR = returns.reduce((a, b) => a + b, 0) / returns.length;
    const varR = returns.reduce((a, r) => a + (r - meanR) * (r - meanR), 0) / (returns.length - 1);
    const barsPerYear = getBarsPerYear(options.interval, options.isIntraday);
    volatilityPct = Math.sqrt(varR) * Math.sqrt(barsPerYear) * 100;
  }

  const rangePositionPct =
    high > low ? Math.max(0, Math.min(100, ((endPrice - low) / (high - low)) * 100)) : 50;

  return {
    label: options.label,
    isCustom: options.isCustom,
    startPrice,
    endPrice,
    change,
    changePct,
    startTime: first.time,
    endTime: last.time,
    barCount: bars.length,
    high,
    low,
    rangePositionPct,
    maxDrawdownPct,
    volatilityPct,
    avgVolume: sumVol / bars.length,
  };
}

export function computeVolumeProfile(bars: Bar[], numBins = 28): VolumeProfileBucket[] {
  if (!bars.length) return [];
  let minP = Infinity;
  let maxP = -Infinity;
  for (const b of bars) {
    if (b.low < minP) minP = b.low;
    if (b.high > maxP) maxP = b.high;
  }
  const span = maxP - minP;
  if (span <= 0) return [];
  const step = span / numBins;
  const buckets: VolumeProfileBucket[] = Array.from({ length: numBins }, (_, i) => ({
    priceLow: minP + i * step,
    priceHigh: minP + (i + 1) * step,
    priceMid: minP + (i + 0.5) * step,
    upVolume: 0,
    downVolume: 0,
    totalVolume: 0,
    isPoc: false,
    inValueArea: false,
  }));

  for (const b of bars) {
    const startIdx = Math.max(0, Math.min(numBins - 1, Math.floor((b.low - minP) / step)));
    const endIdx = Math.max(0, Math.min(numBins - 1, Math.floor((b.high - minP) / step)));
    const count = endIdx - startIdx + 1;
    const sliceVol = b.volume / count;
    const isUp = b.close >= b.open;
    for (let k = startIdx; k <= endIdx; k++) {
      if (isUp) buckets[k].upVolume += sliceVol;
      else buckets[k].downVolume += sliceVol;
      buckets[k].totalVolume += sliceVol;
    }
  }

  let pocIdx = 0;
  let totalVol = 0;
  for (let i = 0; i < numBins; i++) {
    totalVol += buckets[i].totalVolume;
    if (buckets[i].totalVolume > buckets[pocIdx].totalVolume) pocIdx = i;
  }
  buckets[pocIdx].isPoc = true;
  buckets[pocIdx].inValueArea = true;

  // 70% Value Area expansion around POC
  let vaVol = buckets[pocIdx].totalVolume;
  let lo = pocIdx - 1;
  let hi = pocIdx + 1;
  const target = totalVol * 0.7;
  while (vaVol < target && (lo >= 0 || hi < numBins)) {
    const lv = lo >= 0 ? buckets[lo].totalVolume : -1;
    const hv = hi < numBins ? buckets[hi].totalVolume : -1;
    if (hv >= lv) {
      vaVol += hv;
      buckets[hi].inValueArea = true;
      hi++;
    } else {
      vaVol += lv;
      buckets[lo].inValueArea = true;
      lo--;
    }
  }

  return buckets;
}

function findPivotIndices(
  bars: Bar[],
  mode: 'high' | 'low',
  left = 4,
  right = 3,
  minIdx = 0,
): number[] {
  const out: number[] = [];
  const start = Math.max(left, minIdx);
  const end = bars.length - 1 - right;
  for (let i = start; i <= end; i++) {
    const val = mode === 'high' ? bars[i].high : bars[i].low;
    let isPivot = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      const cmp = mode === 'high' ? bars[j].high : bars[j].low;
      if (mode === 'high' ? cmp > val : cmp < val) {
        isPivot = false;
        break;
      }
    }
    if (isPivot) out.push(i);
  }
  return out;
}

function computeObvSeries(bars: Bar[]): number[] {
  const out: number[] = new Array(bars.length).fill(0);
  for (let i = 1; i < bars.length; i++) {
    const v = Number.isFinite(bars[i].volume) ? bars[i].volume : 0;
    if (bars[i].close > bars[i - 1].close) out[i] = out[i - 1] + v;
    else if (bars[i].close < bars[i - 1].close) out[i] = out[i - 1] - v;
    else out[i] = out[i - 1];
  }
  return out;
}

export function detectDivergences(bars: Bar[]): DivergenceSignal[] {
  if (bars.length < 35) return [];
  const closes = bars.map((b) => b.close);
  const rsi = computeRsi(closes, 14);
  const obv = computeObvSeries(bars);
  const macdHist = computeMacd(closes, 12, 26, 9).histogram;

  const lookbackStart = Math.max(0, bars.length - 140);
  const pivotLows = findPivotIndices(bars, 'low', 4, 3, lookbackStart);
  const pivotHighs = findPivotIndices(bars, 'high', 4, 3, lookbackStart);

  const indicators: {
    key: DivergenceSignal['indicator'];
    series: (number | null)[];
    minDelta: (a: number, b: number) => boolean;
    fmt: (v: number) => string;
  }[] = [
    {
      key: 'RSI',
      series: rsi,
      minDelta: (a, b) => Math.abs(b - a) >= 2.0,
      fmt: (v) => v.toFixed(1),
    },
    {
      key: 'OBV',
      series: obv,
      minDelta: (a, b) => {
        const scale = Math.max(1, Math.abs(a), Math.abs(b));
        return Math.abs(b - a) / scale >= 0.02 || Math.abs(b - a) > 0;
      },
      fmt: (v) => {
        const abs = Math.abs(v);
        if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
        if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
        if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
        return v.toFixed(0);
      },
    },
    {
      key: 'MACD',
      series: macdHist,
      minDelta: (a, b) => Math.abs(b - a) > 0,
      fmt: (v) => v.toFixed(3),
    },
  ];

  const found: DivergenceSignal[] = [];

  for (const ind of indicators) {
    // Low pivots -> Regular Bullish (price LL, ind HL) & Hidden Bullish (price HL, ind LL)
    for (let k = pivotLows.length - 1; k >= 1; k--) {
      const i2 = pivotLows[k];
      const v2 = ind.series[i2];
      if (v2 == null || !Number.isFinite(v2)) continue;
      for (let j = k - 1; j >= 0; j--) {
        const i1 = pivotLows[j];
        const span = i2 - i1;
        if (span < 6) continue;
        if (span > 90) break;
        const v1 = ind.series[i1];
        if (v1 == null || !Number.isFinite(v1)) continue;
        const p1 = bars[i1].low;
        const p2 = bars[i2].low;
        if (!ind.minDelta(v1, v2)) continue;

        if (p2 < p1 * 0.997 && v2 > v1) {
          const strong =
            (ind.key === 'RSI' && v2 - v1 >= 5) ||
            (ind.key === 'MACD' && v1 < 0 && v2 > v1 * 0.5) ||
            ind.key === 'OBV';
          found.push({
            id: `div_${ind.key}_reg_bull_${bars[i2].time}`,
            indicator: ind.key,
            kind: 'regular',
            direction: 'bullish',
            startTime: bars[i1].time,
            endTime: bars[i2].time,
            startPrice: p1,
            endPrice: p2,
            startIndVal: v1,
            endIndVal: v2,
            strength: strong ? 'strong' : 'moderate',
            summary: `Lower low in price while ${ind.key} made a higher low (${ind.fmt(v1)} → ${ind.fmt(v2)})`,
          });
          break;
        }
        if (p2 > p1 * 1.003 && v2 < v1) {
          found.push({
            id: `div_${ind.key}_hid_bull_${bars[i2].time}`,
            indicator: ind.key,
            kind: 'hidden',
            direction: 'bullish',
            startTime: bars[i1].time,
            endTime: bars[i2].time,
            startPrice: p1,
            endPrice: p2,
            startIndVal: v1,
            endIndVal: v2,
            strength: 'moderate',
            summary: `Higher low in price with lower ${ind.key} low (${ind.fmt(v1)} → ${ind.fmt(v2)})`,
          });
          break;
        }
      }
    }

    // High pivots -> Regular Bearish (price HH, ind LH) & Hidden Bearish (price LH, ind HH)
    for (let k = pivotHighs.length - 1; k >= 1; k--) {
      const i2 = pivotHighs[k];
      const v2 = ind.series[i2];
      if (v2 == null || !Number.isFinite(v2)) continue;
      for (let j = k - 1; j >= 0; j--) {
        const i1 = pivotHighs[j];
        const span = i2 - i1;
        if (span < 6) continue;
        if (span > 90) break;
        const v1 = ind.series[i1];
        if (v1 == null || !Number.isFinite(v1)) continue;
        const p1 = bars[i1].high;
        const p2 = bars[i2].high;
        if (!ind.minDelta(v1, v2)) continue;

        if (p2 > p1 * 1.003 && v2 < v1) {
          const strong =
            (ind.key === 'RSI' && v1 - v2 >= 5) ||
            (ind.key === 'MACD' && v1 > 0 && v2 < v1 * 0.5) ||
            ind.key === 'OBV';
          found.push({
            id: `div_${ind.key}_reg_bear_${bars[i2].time}`,
            indicator: ind.key,
            kind: 'regular',
            direction: 'bearish',
            startTime: bars[i1].time,
            endTime: bars[i2].time,
            startPrice: p1,
            endPrice: p2,
            startIndVal: v1,
            endIndVal: v2,
            strength: strong ? 'strong' : 'moderate',
            summary: `Higher high in price while ${ind.key} made a lower high (${ind.fmt(v1)} → ${ind.fmt(v2)})`,
          });
          break;
        }
        if (p2 < p1 * 0.997 && v2 > v1) {
          found.push({
            id: `div_${ind.key}_hid_bear_${bars[i2].time}`,
            indicator: ind.key,
            kind: 'hidden',
            direction: 'bearish',
            startTime: bars[i1].time,
            endTime: bars[i2].time,
            startPrice: p1,
            endPrice: p2,
            startIndVal: v1,
            endIndVal: v2,
            strength: 'moderate',
            summary: `Lower high in price with higher ${ind.key} high (${ind.fmt(v1)} → ${ind.fmt(v2)})`,
          });
          break;
        }
      }
    }
  }

  // Deduplicate keeping the most recent per (indicator, direction)
  found.sort((a, b) => {
    if (b.endTime !== a.endTime) return b.endTime - a.endTime;
    if (a.kind !== b.kind) return a.kind === 'regular' ? -1 : 1;
    return 0;
  });

  const bestByKey = new Map<string, DivergenceSignal>();
  for (const sig of found) {
    const key = `${sig.indicator}:${sig.direction}`;
    if (!bestByKey.has(key)) bestByKey.set(key, sig);
  }
  return Array.from(bestByKey.values())
    .sort((a, b) => b.endTime - a.endTime)
    .slice(0, 6);
}

function computeAdx14(bars: Bar[], period = 14): { adx: number | null; plusDi: number | null; minusDi: number | null } {
  if (bars.length < period + 2) return { adx: null, plusDi: null, minusDi: null };
  const plusDm: (number | null)[] = new Array(bars.length).fill(null);
  const minusDm: (number | null)[] = new Array(bars.length).fill(null);
  const trArr: (number | null)[] = new Array(bars.length).fill(null);
  for (let i = 1; i < bars.length; i++) {
    const up = bars[i].high - bars[i - 1].high;
    const down = bars[i - 1].low - bars[i].low;
    plusDm[i] = up > down && up > 0 ? up : 0;
    minusDm[i] = down > up && down > 0 ? down : 0;
    trArr[i] = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close),
    );
  }
  const sPlus = rma(plusDm, period);
  const sMinus = rma(minusDm, period);
  const sTr = rma(trArr, period);
  const dx: (number | null)[] = bars.map((_, i) => {
    const tr = sTr[i];
    if (tr == null || tr <= 0 || sPlus[i] == null || sMinus[i] == null) return null;
    const pDi = (100 * sPlus[i]!) / tr;
    const mDi = (100 * sMinus[i]!) / tr;
    const sum = pDi + mDi;
    return sum > 0 ? (100 * Math.abs(pDi - mDi)) / sum : 0;
  });
  const adxArr = rma(dx, period);
  const last = bars.length - 1;
  const lastTr = sTr[last];
  const plusDi = lastTr && lastTr > 0 && sPlus[last] != null ? (100 * sPlus[last]!) / lastTr : null;
  const minusDi = lastTr && lastTr > 0 && sMinus[last] != null ? (100 * sMinus[last]!) / lastTr : null;
  return { adx: adxArr[last] ?? null, plusDi, minusDi };
}

export function computeSqueezeReadiness(
  bars: Bar[],
  srLevels: SupportResistanceLevel[] = [],
): SqueezeReadiness | null {
  if (bars.length < 25) return null;
  const closes = bars.map((b) => b.close);
  const bbMid = sma(closes, 20);
  const bbSd = stdev(closes, 20);
  const kcMid = ema(closes, 20);
  const kcAtr = atr(bars, 20);

  const sqFlags: (boolean | null)[] = new Array(bars.length).fill(null);
  const bwArr: (number | null)[] = new Array(bars.length).fill(null);

  for (let i = 0; i < bars.length; i++) {
    const bm = bbMid[i];
    const sd = bbSd[i];
    const km = kcMid[i];
    const ka = kcAtr[i];
    if (bm != null && sd != null && bm > 0) {
      const bbU = bm + 2 * sd;
      const bbL = bm - 2 * sd;
      bwArr[i] = ((bbU - bbL) / bm) * 100;
      if (km != null && ka != null) {
        const kcU = km + 1.5 * ka;
        const kcL = km - 1.5 * ka;
        sqFlags[i] = bbU < kcU && bbL > kcL;
      }
    }
  }

  const last = bars.length - 1;
  const lastClose = closes[last];
  const lastBm = bbMid[last];
  const lastSd = bbSd[last];
  const lastBw = bwArr[last];
  const squeezeActive = sqFlags[last] === true;
  const prevSqueeze = last > 0 && sqFlags[last - 1] === true;

  let squeezeBars = 0;
  for (let i = last; i >= 0; i--) {
    if (sqFlags[i] === true) squeezeBars++;
    else break;
  }

  let firedDirection: 'up' | 'down' | null = null;
  if (!squeezeActive && prevSqueeze) {
    firedDirection = lastBm != null && lastClose >= lastBm ? 'up' : 'down';
  }

  const percentB =
    lastBm != null && lastSd != null && lastSd > 0
      ? (lastClose - (lastBm - 2 * lastSd)) / (4 * lastSd)
      : null;

  // Percentile rank of current BandWidth over up to last 120 valid bars
  const validBw = bwArr
    .slice(Math.max(0, bars.length - 120))
    .filter((v): v is number => v != null && Number.isFinite(v));
  let bandWidthPercentile: number | null = null;
  if (lastBw != null && validBw.length >= 10) {
    const belowOrEq = validBw.filter((v) => v <= lastBw).length;
    bandWidthPercentile = Math.round((belowOrEq / validBw.length) * 100);
  }

  const { adx, plusDi, minusDi } = computeAdx14(bars, 14);

  let nearestResPrice: number | null = null;
  let nearestSupPrice: number | null = null;
  for (const lv of srLevels) {
    if (lv.price > lastClose) {
      if (nearestResPrice == null || lv.price < nearestResPrice) nearestResPrice = lv.price;
    } else if (lv.price < lastClose) {
      if (nearestSupPrice == null || lv.price > nearestSupPrice) nearestSupPrice = lv.price;
    }
  }
  const distToResPct =
    nearestResPrice != null && lastClose > 0 ? ((nearestResPrice - lastClose) / lastClose) * 100 : null;
  const distToSupPct =
    nearestSupPrice != null && lastClose > 0 ? ((lastClose - nearestSupPrice) / lastClose) * 100 : null;

  let status: SqueezeReadiness['status'] = 'neutral';
  let label = 'Range-Bound';
  if (firedDirection) {
    status = 'squeeze-firing';
    label = firedDirection === 'up' ? 'Squeeze Firing ↑' : 'Squeeze Firing ↓';
  } else if (squeezeActive) {
    status = 'squeeze-active';
    label = `Squeeze Active (${squeezeBars}b)`;
  } else if (bandWidthPercentile != null && bandWidthPercentile <= 25) {
    status = 'coiling';
    label = `Coiling · Low Vol (${bandWidthPercentile}p)`;
  } else if (adx != null && adx >= 25) {
    status = 'trending';
    label = `Trending (ADX ${adx.toFixed(0)})`;
  }

  return {
    status,
    label,
    squeezeActive,
    squeezeBars,
    firedDirection,
    percentB,
    bandWidthPct: lastBw,
    bandWidthPercentile,
    adx,
    plusDi,
    minusDi,
    distToResPct,
    distToSupPct,
    nearestResPrice,
    nearestSupPrice,
  };
}

export function detectConfluenceZones(params: {
  currentPrice: number;
  srLevels: SupportResistanceLevel[];
  pivots: PivotLevels | null;
  volumeProfile: VolumeProfileBucket[] | null;
  bars: Bar[];
  analystAvgTarget?: number | null;
}): ConfluenceZone[] {
  const { currentPrice, srLevels, pivots, volumeProfile, bars, analystAvgTarget } = params;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return [];

  const points: { price: number; label: string }[] = [];
  for (const lv of srLevels) {
    if (Number.isFinite(lv.price) && lv.price > 0) {
      points.push({
        price: lv.price,
        label: `${lv.type === 'resistance' ? 'RES' : 'SUP'} ${lv.touches}X`,
      });
    }
  }

  if (pivots) {
    points.push({ price: pivots.pivot, label: 'PP' });
    const r1 = pivots.resistances.find((r) => r.label === 'R1');
    const s1 = pivots.supports.find((s) => s.label === 'S1');
    if (r1 && Number.isFinite(r1.value) && r1.value > 0) points.push({ price: r1.value, label: 'R1' });
    if (s1 && s1.value != null && Number.isFinite(s1.value) && s1.value > 0) {
      points.push({ price: s1.value, label: 'S1' });
    }
  }

  if (volumeProfile && volumeProfile.length > 0) {
    const poc = volumeProfile.find((b) => b.isPoc);
    if (poc) points.push({ price: poc.priceMid, label: 'VP POC' });
    const va = volumeProfile.filter((b) => b.inValueArea);
    if (va.length > 0) {
      const val = va[0].priceLow;
      const vah = va[va.length - 1].priceHigh;
      if (val > 0) points.push({ price: val, label: 'VP VAL' });
      if (vah > 0) points.push({ price: vah, label: 'VP VAH' });
    }
  }

  if (bars.length >= 20) {
    const closes = bars.map((b) => b.close);
    const e20 = lastVal(ema(closes, 20));
    if (e20 != null && e20 > 0) points.push({ price: e20, label: 'EMA 20' });
    if (bars.length >= 50) {
      const s50 = lastVal(sma(closes, 50));
      if (s50 != null && s50 > 0) points.push({ price: s50, label: 'SMA 50' });
    }
    if (bars.length >= 200) {
      const s200 = lastVal(sma(closes, 200));
      if (s200 != null && s200 > 0) points.push({ price: s200, label: 'SMA 200' });
    }
  }

  if (analystAvgTarget != null && Number.isFinite(analystAvgTarget) && analystAvgTarget > 0) {
    points.push({ price: analystAvgTarget, label: 'Street PT' });
  }

  if (points.length < 2) return [];
  points.sort((a, b) => a.price - b.price);

  const clusters: { prices: number[]; sources: string[] }[] = [];
  for (const pt of points) {
    const last = clusters[clusters.length - 1];
    const anchor = last ? last.prices[0] : 0;
    if (last && anchor > 0 && (pt.price - anchor) / anchor <= 0.015) {
      last.prices.push(pt.price);
      if (!last.sources.includes(pt.label)) last.sources.push(pt.label);
    } else {
      clusters.push({ prices: [pt.price], sources: [pt.label] });
    }
  }

  return clusters
    .filter((c) => c.sources.length >= 2)
    .map((c, idx) => {
      const priceLow = Math.min(...c.prices);
      const priceHigh = Math.max(...c.prices);
      const midPrice = c.prices.reduce((a, b) => a + b, 0) / c.prices.length;
      const distancePct = ((midPrice - currentPrice) / currentPrice) * 100;
      const side: ConfluenceZone['side'] =
        Math.abs(distancePct) < 0.35 ? 'at' : distancePct > 0 ? 'above' : 'below';
      return {
        id: `conf_${idx}_${midPrice.toFixed(2)}`,
        priceLow,
        priceHigh,
        midPrice,
        side,
        distancePct,
        sources: c.sources,
      };
    })
    .sort((a, b) => {
      if (b.sources.length !== a.sources.length) return b.sources.length - a.sources.length;
      return Math.abs(a.distancePct) - Math.abs(b.distancePct);
    })
    .slice(0, 4);
}
