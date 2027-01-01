import type { ActiveIndicator, Bar, ComputedIndicator, PivotMethod, PriceSource, SeriesPlot } from '../types/market';
import { INDICATOR_MAP } from './registry';
import {
  atr,
  computeMacd,
  computeRsi,
  dema,
  ema,
  getSource,
  highest,
  hma,
  linearRegression,
  lowest,
  rma,
  sma,
  stdev,
  tema,
  vwma,
  wma,
  type NumSeries,
} from './math';
import { computePivotLevels } from './analysis';

function num(p: Record<string, number | string>, key: string, fallback: number): number {
  const v = Number(p[key]);
  return Number.isFinite(v) ? v : fallback;
}

function src(p: Record<string, number | string>): PriceSource {
  const v = String(p.source || 'close');
  if (['open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'close'].includes(v)) {
    return v as PriceSource;
  }
  return 'close';
}

export interface IndicatorContext {
  rangeStartTime?: number | null;
  lastEarningsTime?: number | null;
}

function projectFutureTimes(bars: Bar[], count: number): number[] {
  if (count <= 0 || bars.length === 0) return [];
  const lastTime = bars[bars.length - 1].time;
  const diffs: number[] = [];
  const start = Math.max(1, bars.length - 10);
  for (let i = start; i < bars.length; i++) {
    const d = bars[i].time - bars[i - 1].time;
    if (d > 0) diffs.push(d);
  }
  diffs.sort((a, b) => a - b);
  const dt = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 86400;

  const out: number[] = [];
  if (dt >= 25 * 86400) {
    const d = new Date(lastTime * 1000);
    for (let k = 1; k <= count; k++) {
      d.setUTCMonth(d.getUTCMonth() + 1);
      out.push(Math.floor(d.getTime() / 1000));
    }
  } else if (dt >= 5 * 86400) {
    for (let k = 1; k <= count; k++) {
      out.push(lastTime + k * 7 * 86400);
    }
  } else if (dt >= 20 * 3600) {
    const d = new Date(lastTime * 1000);
    while (out.length < count) {
      d.setUTCDate(d.getUTCDate() + 1);
      const dow = d.getUTCDay();
      if (dow === 0 || dow === 6) continue;
      out.push(Math.floor(d.getTime() / 1000));
    }
  } else {
    for (let k = 1; k <= count; k++) {
      out.push(lastTime + k * dt);
    }
  }
  return out;
}

export function computeIndicator(
  bars: Bar[],
  cfg: ActiveIndicator,
  context?: IndicatorContext,
): ComputedIndicator | null {
  const def = INDICATOR_MAP.get(cfg.id);
  if (!def || bars.length === 0) return null;

  const p = cfg.params;
  const n = bars.length;
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const volumes = bars.map((b) => b.volume);

  switch (cfg.id) {
    case 'sma': {
      const period = num(p, 'period', 20);
      const values = sma(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `SMA ${period}`,
        plots: [{ key: 'sma', label: `SMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'ema': {
      const period = num(p, 'period', 20);
      const values = ema(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `EMA ${period}`,
        plots: [{ key: 'ema', label: `EMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'wma': {
      const period = num(p, 'period', 20);
      const values = wma(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `WMA ${period}`,
        plots: [{ key: 'wma', label: `WMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'vwma': {
      const period = num(p, 'period', 20);
      const values = vwma(getSource(bars, src(p)), volumes, period);
      return {
        uid: cfg.uid,
        def,
        label: `VWMA ${period}`,
        plots: [{ key: 'vwma', label: `VWMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'hma': {
      const period = num(p, 'period', 21);
      const values = hma(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `HMA ${period}`,
        plots: [{ key: 'hma', label: `HMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'dema': {
      const period = num(p, 'period', 20);
      const values = dema(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `DEMA ${period}`,
        plots: [{ key: 'dema', label: `DEMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'tema': {
      const period = num(p, 'period', 20);
      const values = tema(getSource(bars, src(p)), period);
      return {
        uid: cfg.uid,
        def,
        label: `TEMA ${period}`,
        plots: [{ key: 'tema', label: `TEMA ${period}`, kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'vwap': {
      const bandMult = num(p, 'stdDev', 0);
      const vwapVals: NumSeries = [];
      const upper: NumSeries = [];
      const lower: NumSeries = [];
      let cumPV = 0;
      let cumV = 0;
      let cumPV2 = 0;
      for (let i = 0; i < n; i++) {
        const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
        const v = Math.max(0, bars[i].volume);
        cumPV += tp * v;
        cumV += v;
        cumPV2 += tp * tp * v;
        if (cumV > 0) {
          const val = cumPV / cumV;
          vwapVals.push(val);
          const variance = Math.max(0, cumPV2 / cumV - val * val);
          const sd = Math.sqrt(variance);
          upper.push(val + bandMult * sd);
          lower.push(val - bandMult * sd);
        } else {
          vwapVals.push(null);
          upper.push(null);
          lower.push(null);
        }
      }
      const plots: SeriesPlot[] = [
        { key: 'vwap', label: 'VWAP', kind: 'line', color: cfg.color, lineWidth: 2, values: vwapVals },
      ];
      if (bandMult > 0) {
        plots.push(
          { key: 'upper', label: `+${bandMult}σ`, kind: 'line', color: 'rgba(234,179,8,0.55)', lineWidth: 1, values: upper },
          { key: 'lower', label: `-${bandMult}σ`, kind: 'line', color: 'rgba(234,179,8,0.55)', lineWidth: 1, values: lower },
        );
      }
      return { uid: cfg.uid, def, label: bandMult > 0 ? `VWAP (${bandMult}σ)` : 'VWAP', plots };
    }
    case 'avwap': {
      const anchorMode = String(p.anchor || 'ytd');
      const lookback = Math.max(1, Math.round(num(p, 'lookback', 60)));
      const bandMult = Math.max(0, num(p, 'stdDev', 0));
      const rangeStartTime = context?.rangeStartTime ?? null;
      const rangeStartIdx =
        rangeStartTime != null ? Math.max(0, bars.findIndex((b) => b.time >= rangeStartTime)) : 0;

      let anchorIdx = rangeStartIdx;
      let anchorShort = 'YTD';
      if (anchorMode === 'ytd') {
        const curYear = new Date(bars[n - 1].time * 1000).getUTCFullYear();
        const found = bars.findIndex((b) => new Date(b.time * 1000).getUTCFullYear() === curYear);
        anchorIdx = found >= 0 ? found : rangeStartIdx;
        anchorShort = 'YTD';
      } else if (anchorMode === 'swing_low') {
        let lowIdx = rangeStartIdx;
        for (let i = rangeStartIdx + 1; i < n; i++) {
          if (bars[i].low < bars[lowIdx].low) lowIdx = i;
        }
        anchorIdx = lowIdx;
        anchorShort = 'Low';
      } else if (anchorMode === 'swing_high') {
        let highIdx = rangeStartIdx;
        for (let i = rangeStartIdx + 1; i < n; i++) {
          if (bars[i].high > bars[highIdx].high) highIdx = i;
        }
        anchorIdx = highIdx;
        anchorShort = 'High';
      } else if (anchorMode === 'earnings') {
        const earnT = context?.lastEarningsTime ?? null;
        if (earnT != null && earnT >= bars[0].time && earnT <= bars[n - 1].time) {
          const found = bars.findIndex((b) => b.time >= earnT);
          anchorIdx = found >= 0 ? found : Math.floor((rangeStartIdx + n - 1) / 2);
          anchorShort = 'Earn';
        } else {
          anchorIdx = Math.floor((rangeStartIdx + n - 1) / 2);
          anchorShort = 'Mid';
        }
      } else {
        anchorIdx = Math.max(0, n - lookback);
        anchorShort = `${lookback}B`;
      }

      const vwapVals: NumSeries = new Array(n).fill(null);
      const upper: NumSeries = new Array(n).fill(null);
      const lower: NumSeries = new Array(n).fill(null);
      let cumPV = 0;
      let cumV = 0;
      let cumPV2 = 0;
      for (let i = anchorIdx; i < n; i++) {
        const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
        const v = Math.max(0, bars[i].volume);
        cumPV += tp * v;
        cumV += v;
        cumPV2 += tp * tp * v;
        if (cumV > 0) {
          const val = cumPV / cumV;
          vwapVals[i] = val;
          const variance = Math.max(0, cumPV2 / cumV - val * val);
          const sd = Math.sqrt(variance);
          upper[i] = val + bandMult * sd;
          lower[i] = val - bandMult * sd;
        }
      }
      const plots: SeriesPlot[] = [
        { key: 'avwap', label: anchorShort, kind: 'line', color: cfg.color, lineWidth: 2, values: vwapVals },
      ];
      if (bandMult > 0) {
        plots.push(
          { key: 'upper', label: `+${bandMult}σ`, kind: 'line', color: 'rgba(245,158,11,0.55)', lineWidth: 1, values: upper },
          { key: 'lower', label: `-${bandMult}σ`, kind: 'line', color: 'rgba(245,158,11,0.55)', lineWidth: 1, values: lower },
        );
      }
      return {
        uid: cfg.uid,
        def,
        label: bandMult > 0 ? `AVWAP (${anchorShort}, ${bandMult}σ)` : `AVWAP (${anchorShort})`,
        plots,
      };
    }
    case 'bb': {
      const period = num(p, 'period', 20);
      const mult = num(p, 'mult', 2);
      const source = getSource(bars, src(p));
      const mid = sma(source, period);
      const sd = stdev(source, period);
      const upper = mid.map((m, i) => (m != null && sd[i] != null ? m + mult * sd[i]! : null));
      const lower = mid.map((m, i) => (m != null && sd[i] != null ? m - mult * sd[i]! : null));
      return {
        uid: cfg.uid,
        def,
        label: `BB (${period}, ${mult})`,
        plots: [
          { key: 'upper', label: 'Upper', kind: 'line', color: cfg.color, lineWidth: 1, values: upper },
          { key: 'mid', label: 'Basis', kind: 'line', color: '#f59e0b', lineWidth: 1, lineStyle: 'dashed', values: mid },
          { key: 'lower', label: 'Lower', kind: 'line', color: cfg.color, lineWidth: 1, values: lower },
        ],
      };
    }
    case 'kc': {
      const period = num(p, 'period', 20);
      const atrPeriod = num(p, 'atrPeriod', 10);
      const mult = num(p, 'mult', 2);
      const mid = ema(closes, period);
      const atrVals = atr(bars, atrPeriod);
      const upper = mid.map((m, i) => (m != null && atrVals[i] != null ? m + mult * atrVals[i]! : null));
      const lower = mid.map((m, i) => (m != null && atrVals[i] != null ? m - mult * atrVals[i]! : null));
      return {
        uid: cfg.uid,
        def,
        label: `KC (${period}, ${mult})`,
        plots: [
          { key: 'upper', label: 'Upper', kind: 'line', color: cfg.color, lineWidth: 1, values: upper },
          { key: 'mid', label: 'Mid', kind: 'line', color: cfg.color, lineWidth: 1, lineStyle: 'dashed', values: mid },
          { key: 'lower', label: 'Lower', kind: 'line', color: cfg.color, lineWidth: 1, values: lower },
        ],
      };
    }
    case 'dc': {
      const period = num(p, 'period', 20);
      const upper = highest(highs, period);
      const lower = lowest(lows, period);
      const mid = upper.map((u, i) => (u != null && lower[i] != null ? (u + lower[i]!) / 2 : null));
      return {
        uid: cfg.uid,
        def,
        label: `DC (${period})`,
        plots: [
          { key: 'upper', label: 'Upper', kind: 'line', color: cfg.color, lineWidth: 1, values: upper },
          { key: 'mid', label: 'Mid', kind: 'line', color: cfg.color, lineWidth: 1, lineStyle: 'dotted', values: mid },
          { key: 'lower', label: 'Lower', kind: 'line', color: cfg.color, lineWidth: 1, values: lower },
        ],
      };
    }
    case 'ichimoku': {
      const tenkanP = num(p, 'tenkan', 9);
      const kijunP = num(p, 'kijun', 26);
      const senkouP = num(p, 'senkou', 52);
      const tH = highest(highs, tenkanP);
      const tL = lowest(lows, tenkanP);
      const kH = highest(highs, kijunP);
      const kL = lowest(lows, kijunP);
      const sH = highest(highs, senkouP);
      const sL = lowest(lows, senkouP);
      const tenkan = tH.map((h, i) => (h != null && tL[i] != null ? (h + tL[i]!) / 2 : null));
      const kijun = kH.map((h, i) => (h != null && kL[i] != null ? (h + kL[i]!) / 2 : null));
      const rawSpanA = tenkan.map((t, i) => (t != null && kijun[i] != null ? (t + kijun[i]!) / 2 : null));
      const rawSpanB = sH.map((h, i) => (h != null && sL[i] != null ? (h + sL[i]!) / 2 : null));
      // Shift Senkou spans forward by kijunP (including +kijunP future projection)
      const spanA: NumSeries = new Array(n).fill(null);
      const spanB: NumSeries = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        if (i + kijunP < n) {
          spanA[i + kijunP] = rawSpanA[i];
          spanB[i + kijunP] = rawSpanB[i];
        }
      }
      const futureTimes = projectFutureTimes(bars, kijunP);
      const futureSpanA: NumSeries = [];
      const futureSpanB: NumSeries = [];
      const spanAFuturePts: { time: number; value: number }[] = [];
      const spanBFuturePts: { time: number; value: number }[] = [];
      for (let k = 0; k < futureTimes.length; k++) {
        const srcIdx = n - kijunP + k;
        const va = srcIdx >= 0 && srcIdx < n ? rawSpanA[srcIdx] : null;
        const vb = srcIdx >= 0 && srcIdx < n ? rawSpanB[srcIdx] : null;
        futureSpanA.push(va);
        futureSpanB.push(vb);
        if (va != null && Number.isFinite(va)) spanAFuturePts.push({ time: futureTimes[k], value: va });
        if (vb != null && Number.isFinite(vb)) spanBFuturePts.push({ time: futureTimes[k], value: vb });
      }
      return {
        uid: cfg.uid,
        def,
        label: `Ichimoku (${tenkanP},${kijunP},${senkouP})`,
        plots: [
          { key: 'tenkan', label: 'T', kind: 'line', color: '#3b82f6', lineWidth: 1, values: tenkan },
          { key: 'kijun', label: 'K', kind: 'line', color: '#ef4444', lineWidth: 1, values: kijun },
          { key: 'spanA', label: 'A', kind: 'line', color: 'rgba(34,197,94,0.8)', lineWidth: 1, values: spanA, futurePoints: spanAFuturePts },
          { key: 'spanB', label: 'B', kind: 'line', color: 'rgba(239,68,68,0.8)', lineWidth: 1, values: spanB, futurePoints: spanBFuturePts },
        ],
        cloud: {
          times: [...bars.map((b) => b.time), ...futureTimes],
          spanA: [...spanA, ...futureSpanA],
          spanB: [...spanB, ...futureSpanB],
        },
      };
    }
    case 'psar': {
      const step = num(p, 'step', 0.02);
      const maxAf = num(p, 'max', 0.2);
      const values: NumSeries = new Array(n).fill(null);
      const colors: (string | undefined)[] = new Array(n).fill(undefined);
      if (n >= 2) {
        let bull = closes[1] >= closes[0];
        let af = step;
        let ep = bull ? highs[0] : lows[0];
        let sar = bull ? lows[0] : highs[0];
        values[0] = sar;
        colors[0] = bull ? '#22c55e' : '#ef4444';
        for (let i = 1; i < n; i++) {
          sar = sar + af * (ep - sar);
          if (bull) {
            if (i >= 2) sar = Math.min(sar, lows[i - 1], lows[i - 2]);
            else sar = Math.min(sar, lows[i - 1]);
            if (lows[i] < sar) {
              bull = false;
              sar = ep;
              ep = lows[i];
              af = step;
            } else if (highs[i] > ep) {
              ep = highs[i];
              af = Math.min(maxAf, af + step);
            }
          } else {
            if (i >= 2) sar = Math.max(sar, highs[i - 1], highs[i - 2]);
            else sar = Math.max(sar, highs[i - 1]);
            if (highs[i] > sar) {
              bull = true;
              sar = ep;
              ep = highs[i];
              af = step;
            } else if (lows[i] < ep) {
              ep = lows[i];
              af = Math.min(maxAf, af + step);
            }
          }
          values[i] = sar;
          colors[i] = bull ? '#22c55e' : '#ef4444';
        }
      }
      return {
        uid: cfg.uid,
        def,
        label: `PSAR (${step}, ${maxAf})`,
        plots: [{ key: 'psar', label: 'PSAR', kind: 'line', color: cfg.color, lineWidth: 1, lineStyle: 'dotted', values, colors }],
      };
    }
    case 'supertrend': {
      const period = num(p, 'period', 10);
      const mult = num(p, 'mult', 3);
      const atrVals = atr(bars, period);
      const finalUpper: NumSeries = new Array(n).fill(null);
      const finalLower: NumSeries = new Array(n).fill(null);
      const stLine: NumSeries = new Array(n).fill(null);
      const colors: (string | undefined)[] = new Array(n).fill(undefined);
      let dir = 1;
      for (let i = 0; i < n; i++) {
        const a = atrVals[i];
        if (a == null) continue;
        const hl2 = (bars[i].high + bars[i].low) / 2;
        const bu = hl2 + mult * a;
        const bl = hl2 - mult * a;
        if (i === 0 || finalUpper[i - 1] == null) {
          finalUpper[i] = bu;
          finalLower[i] = bl;
        } else {
          finalUpper[i] = bu < finalUpper[i - 1]! || closes[i - 1] > finalUpper[i - 1]! ? bu : finalUpper[i - 1]!;
          finalLower[i] = bl > finalLower[i - 1]! || closes[i - 1] < finalLower[i - 1]! ? bl : finalLower[i - 1]!;
        }
        if (dir === 1 && closes[i] < finalLower[i]!) dir = -1;
        else if (dir === -1 && closes[i] > finalUpper[i]!) dir = 1;
        stLine[i] = dir === 1 ? finalLower[i] : finalUpper[i];
        colors[i] = dir === 1 ? '#10b981' : '#ef4444';
      }
      return {
        uid: cfg.uid,
        def,
        label: `Supertrend (${period}, ${mult})`,
        plots: [{ key: 'st', label: 'ST', kind: 'line', color: cfg.color, lineWidth: 2, values: stLine, colors }],
      };
    }
    case 'linreg': {
      const period = num(p, 'period', 50);
      const mult = num(p, 'mult', 2);
      const { middle, stdErr } = linearRegression(closes, period);
      const upper = middle.map((m, i) => (m != null && stdErr[i] != null ? m + mult * stdErr[i]! : null));
      const lower = middle.map((m, i) => (m != null && stdErr[i] != null ? m - mult * stdErr[i]! : null));
      return {
        uid: cfg.uid,
        def,
        label: `LinReg (${period})`,
        plots: [
          { key: 'upper', label: 'Upper', kind: 'line', color: cfg.color, lineWidth: 1, values: upper },
          { key: 'mid', label: 'Fit', kind: 'line', color: cfg.color, lineWidth: 2, lineStyle: 'dashed', values: middle },
          { key: 'lower', label: 'Lower', kind: 'line', color: cfg.color, lineWidth: 1, values: lower },
        ],
      };
    }
    case 'envelope': {
      const period = num(p, 'period', 20);
      const pct = num(p, 'pct', 2.5) / 100;
      const mid = sma(closes, period);
      const upper = mid.map((m) => (m != null ? m * (1 + pct) : null));
      const lower = mid.map((m) => (m != null ? m * (1 - pct) : null));
      return {
        uid: cfg.uid,
        def,
        label: `Env (${period}, ${num(p, 'pct', 2.5)}%)`,
        plots: [
          { key: 'upper', label: 'Upper', kind: 'line', color: cfg.color, lineWidth: 1, values: upper },
          { key: 'mid', label: 'Basis', kind: 'line', color: cfg.color, lineWidth: 1, lineStyle: 'dashed', values: mid },
          { key: 'lower', label: 'Lower', kind: 'line', color: cfg.color, lineWidth: 1, values: lower },
        ],
      };
    }
    case 'pivots': {
      const method = String(p.method || 'standard') as PivotMethod;
      const piv = computePivotLevels(bars, method);
      if (!piv) return null;
      const levels = [
        ...piv.resistances.map((r) => ({ value: r.value, color: 'rgba(239,68,68,0.55)', style: 'dashed' as const, label: r.label })),
        { value: piv.pivot, color: 'rgba(245,158,11,0.75)', style: 'solid' as const, label: 'P' },
        ...piv.supports
          .filter((s): s is { label: string; value: number } => s.value != null && s.value > 0)
          .map((s) => ({ value: s.value, color: 'rgba(34,197,94,0.55)', style: 'dashed' as const, label: s.label })),
      ];
      return {
        uid: cfg.uid,
        def,
        label: `Pivots (${method})`,
        plots: [],
        levels,
      };
    }

    // ===================== OSCILLATORS =====================
    case 'rsi': {
      const period = num(p, 'period', 14);
      return {
        uid: cfg.uid,
        def,
        label: `RSI (${period})`,
        plots: [{ key: 'rsi', label: 'RSI', kind: 'line', color: cfg.color, lineWidth: 2, values: computeRsi(closes, period) }],
        levels: def.levels,
      };
    }
    case 'macd': {
      const fast = num(p, 'fast', 12);
      const slow = num(p, 'slow', 26);
      const signal = num(p, 'signal', 9);
      const res = computeMacd(closes, fast, slow, signal);
      const histColors = res.histogram.map((v, i) => {
        if (v == null) return undefined;
        const prev = i > 0 ? res.histogram[i - 1] ?? 0 : 0;
        if (v >= 0) return v >= prev ? 'rgba(34,197,94,0.85)' : 'rgba(34,197,94,0.45)';
        return v <= prev ? 'rgba(239,68,68,0.85)' : 'rgba(239,68,68,0.45)';
      });
      return {
        uid: cfg.uid,
        def,
        label: `MACD (${fast},${slow},${signal})`,
        plots: [
          { key: 'hist', label: 'Hist', kind: 'histogram', color: '#22c55e', values: res.histogram, colors: histColors },
          { key: 'macd', label: 'MACD', kind: 'line', color: cfg.color, lineWidth: 2, values: res.macd },
          { key: 'signal', label: 'Signal', kind: 'line', color: '#f97316', lineWidth: 1, values: res.signal },
        ],
        levels: def.levels,
      };
    }
    case 'stoch': {
      const kP = num(p, 'kPeriod', 14);
      const kSm = num(p, 'kSmooth', 3);
      const dP = num(p, 'dPeriod', 3);
      const hh = highest(highs, kP);
      const ll = lowest(lows, kP);
      const rawK: NumSeries = closes.map((c, i) => {
        if (hh[i] == null || ll[i] == null) return null;
        const span = hh[i]! - ll[i]!;
        return span === 0 ? 50 : ((c - ll[i]!) / span) * 100;
      });
      const k = sma(rawK, kSm);
      const d = sma(k, dP);
      return {
        uid: cfg.uid,
        def,
        label: `Stoch (${kP},${kSm},${dP})`,
        plots: [
          { key: 'k', label: '%K', kind: 'line', color: cfg.color, lineWidth: 2, values: k },
          { key: 'd', label: '%D', kind: 'line', color: '#f97316', lineWidth: 1, values: d },
        ],
        levels: def.levels,
      };
    }
    case 'stochrsi': {
      const rsiP = num(p, 'rsiPeriod', 14);
      const stochP = num(p, 'stochPeriod', 14);
      const kSm = num(p, 'kSmooth', 3);
      const dP = num(p, 'dPeriod', 3);
      const rsiVals = computeRsi(closes, rsiP);
      const hh = highest(rsiVals, stochP);
      const ll = lowest(rsiVals, stochP);
      const raw: NumSeries = rsiVals.map((r, i) => {
        if (r == null || hh[i] == null || ll[i] == null) return null;
        const span = hh[i]! - ll[i]!;
        return span === 0 ? 50 : ((r - ll[i]!) / span) * 100;
      });
      const k = sma(raw, kSm);
      const d = sma(k, dP);
      return {
        uid: cfg.uid,
        def,
        label: `StochRSI (${rsiP},${stochP})`,
        plots: [
          { key: 'k', label: '%K', kind: 'line', color: cfg.color, lineWidth: 2, values: k },
          { key: 'd', label: '%D', kind: 'line', color: '#38bdf8', lineWidth: 1, values: d },
        ],
        levels: def.levels,
      };
    }
    case 'cci': {
      const period = num(p, 'period', 20);
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      const ma = sma(tp, period);
      const values: NumSeries = new Array(n).fill(null);
      for (let i = period - 1; i < n; i++) {
        if (ma[i] == null) continue;
        let mad = 0;
        for (let j = i - period + 1; j <= i; j++) mad += Math.abs(tp[j] - ma[i]!);
        mad /= period;
        values[i] = mad === 0 ? 0 : (tp[i] - ma[i]!) / (0.015 * mad);
      }
      return {
        uid: cfg.uid,
        def,
        label: `CCI (${period})`,
        plots: [{ key: 'cci', label: 'CCI', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'willr': {
      const period = num(p, 'period', 14);
      const hh = highest(highs, period);
      const ll = lowest(lows, period);
      const values: NumSeries = closes.map((c, i) => {
        if (hh[i] == null || ll[i] == null) return null;
        const span = hh[i]! - ll[i]!;
        return span === 0 ? -50 : ((hh[i]! - c) / span) * -100;
      });
      return {
        uid: cfg.uid,
        def,
        label: `W%R (${period})`,
        plots: [{ key: 'willr', label: 'W%R', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'roc': {
      const period = num(p, 'period', 12);
      const values: NumSeries = closes.map((c, i) =>
        i >= period && closes[i - period] !== 0 ? ((c - closes[i - period]) / closes[i - period]) * 100 : null,
      );
      return {
        uid: cfg.uid,
        def,
        label: `ROC (${period})`,
        plots: [{ key: 'roc', label: 'ROC %', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'mom': {
      const period = num(p, 'period', 10);
      const values: NumSeries = closes.map((c, i) => (i >= period ? c - closes[i - period] : null));
      return {
        uid: cfg.uid,
        def,
        label: `MOM (${period})`,
        plots: [{ key: 'mom', label: 'MOM', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'adx': {
      const period = num(p, 'period', 14);
      const tr: NumSeries = new Array(n).fill(null);
      const plusDm: NumSeries = new Array(n).fill(null);
      const minusDm: NumSeries = new Array(n).fill(null);
      for (let i = 1; i < n; i++) {
        const upMove = bars[i].high - bars[i - 1].high;
        const downMove = bars[i - 1].low - bars[i].low;
        plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
        minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
        tr[i] = Math.max(
          bars[i].high - bars[i].low,
          Math.abs(bars[i].high - bars[i - 1].close),
          Math.abs(bars[i].low - bars[i - 1].close),
        );
      }
      const sTr = rma(tr, period);
      const sPlus = rma(plusDm, period);
      const sMinus = rma(minusDm, period);
      const plusDi: NumSeries = sTr.map((t, i) => (t && sPlus[i] != null ? (sPlus[i]! / t) * 100 : null));
      const minusDi: NumSeries = sTr.map((t, i) => (t && sMinus[i] != null ? (sMinus[i]! / t) * 100 : null));
      const dx: NumSeries = plusDi.map((pd, i) => {
        const md = minusDi[i];
        if (pd == null || md == null || pd + md === 0) return null;
        return (Math.abs(pd - md) / (pd + md)) * 100;
      });
      const adxLine = rma(dx, period);
      return {
        uid: cfg.uid,
        def,
        label: `ADX (${period})`,
        plots: [
          { key: 'adx', label: 'ADX', kind: 'line', color: cfg.color, lineWidth: 2, values: adxLine },
          { key: 'pdi', label: '+DI', kind: 'line', color: '#22c55e', lineWidth: 1, values: plusDi },
          { key: 'mdi', label: '-DI', kind: 'line', color: '#ef4444', lineWidth: 1, values: minusDi },
        ],
        levels: def.levels,
      };
    }
    case 'ao': {
      const fast = num(p, 'fast', 5);
      const slow = num(p, 'slow', 34);
      const hl2 = bars.map((b) => (b.high + b.low) / 2);
      const sFast = sma(hl2, fast);
      const sSlow = sma(hl2, slow);
      const values: NumSeries = hl2.map((_, i) => (sFast[i] != null && sSlow[i] != null ? sFast[i]! - sSlow[i]! : null));
      const colors = values.map((v, i) => {
        if (v == null) return undefined;
        const prev = i > 0 ? values[i - 1] ?? v : v;
        return v >= prev ? 'rgba(34,197,94,0.85)' : 'rgba(239,68,68,0.85)';
      });
      return {
        uid: cfg.uid,
        def,
        label: `AO (${fast},${slow})`,
        plots: [{ key: 'ao', label: 'AO', kind: 'histogram', color: cfg.color, values, colors }],
        levels: def.levels,
      };
    }
    case 'trix': {
      const period = num(p, 'period', 15);
      const e3 = ema(ema(ema(closes, period), period), period);
      const values: NumSeries = e3.map((v, i) =>
        i > 0 && v != null && e3[i - 1] != null && e3[i - 1] !== 0 ? ((v - e3[i - 1]!) / e3[i - 1]!) * 100 : null,
      );
      return {
        uid: cfg.uid,
        def,
        label: `TRIX (${period})`,
        plots: [{ key: 'trix', label: 'TRIX', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'uo': {
      const p1 = num(p, 'p1', 7);
      const p2 = num(p, 'p2', 14);
      const p3 = num(p, 'p3', 28);
      const bp: number[] = new Array(n).fill(0);
      const tr: number[] = new Array(n).fill(0);
      for (let i = 1; i < n; i++) {
        const pc = closes[i - 1];
        bp[i] = closes[i] - Math.min(lows[i], pc);
        tr[i] = Math.max(highs[i], pc) - Math.min(lows[i], pc);
      }
      const sumRatio = (win: number, i: number) => {
        let sbp = 0, str = 0;
        for (let j = i - win + 1; j <= i; j++) {
          sbp += bp[j];
          str += tr[j];
        }
        return str === 0 ? 0 : sbp / str;
      };
      const values: NumSeries = new Array(n).fill(null);
      const maxP = Math.max(p1, p2, p3);
      for (let i = maxP; i < n; i++) {
        values[i] = (100 * (4 * sumRatio(p1, i) + 2 * sumRatio(p2, i) + sumRatio(p3, i))) / 7;
      }
      return {
        uid: cfg.uid,
        def,
        label: `UO (${p1},${p2},${p3})`,
        plots: [{ key: 'uo', label: 'UO', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'aroon': {
      const period = num(p, 'period', 25);
      const up: NumSeries = new Array(n).fill(null);
      const down: NumSeries = new Array(n).fill(null);
      for (let i = period; i < n; i++) {
        let hiIdx = i;
        let loIdx = i;
        for (let j = i - period; j <= i; j++) {
          if (highs[j] >= highs[hiIdx]) hiIdx = j;
          if (lows[j] <= lows[loIdx]) loIdx = j;
        }
        up[i] = ((period - (i - hiIdx)) / period) * 100;
        down[i] = ((period - (i - loIdx)) / period) * 100;
      }
      return {
        uid: cfg.uid,
        def,
        label: `Aroon (${period})`,
        plots: [
          { key: 'up', label: 'Up', kind: 'line', color: '#22c55e', lineWidth: 2, values: up },
          { key: 'down', label: 'Down', kind: 'line', color: '#ef4444', lineWidth: 2, values: down },
        ],
        levels: def.levels,
      };
    }
    case 'mfi': {
      const period = num(p, 'period', 14);
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      const values: NumSeries = new Array(n).fill(null);
      for (let i = period; i < n; i++) {
        let pos = 0, neg = 0;
        for (let j = i - period + 1; j <= i; j++) {
          const mf = tp[j] * volumes[j];
          if (tp[j] > tp[j - 1]) pos += mf;
          else if (tp[j] < tp[j - 1]) neg += mf;
        }
        if (neg === 0) values[i] = pos === 0 ? 50 : 100;
        else values[i] = 100 - 100 / (1 + pos / neg);
      }
      return {
        uid: cfg.uid,
        def,
        label: `MFI (${period})`,
        plots: [{ key: 'mfi', label: 'MFI', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'elder': {
      const period = num(p, 'period', 13);
      const e = ema(closes, period);
      const bull = highs.map((h, i) => (e[i] != null ? h - e[i]! : null));
      const bear = lows.map((l, i) => (e[i] != null ? l - e[i]! : null));
      return {
        uid: cfg.uid,
        def,
        label: `Elder Ray (${period})`,
        plots: [
          { key: 'bull', label: 'Bull', kind: 'histogram', color: 'rgba(34,197,94,0.75)', values: bull },
          { key: 'bear', label: 'Bear', kind: 'histogram', color: 'rgba(239,68,68,0.75)', values: bear },
        ],
        levels: def.levels,
      };
    }
    case 'chaikin_osc': {
      const fast = num(p, 'fast', 3);
      const slow = num(p, 'slow', 10);
      const ad = computeADLine(bars);
      const eFast = ema(ad, fast);
      const eSlow = ema(ad, slow);
      const values = ad.map((_, i) => (eFast[i] != null && eSlow[i] != null ? eFast[i]! - eSlow[i]! : null));
      return {
        uid: cfg.uid,
        def,
        label: `Chaikin (${fast},${slow})`,
        plots: [{ key: 'co', label: 'Chaikin', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }

    // ===================== VOLUME =====================
    case 'volume': {
      const maP = num(p, 'maPeriod', 20);
      const colors = bars.map((b) =>
        b.close >= b.open ? 'rgba(34,197,94,0.55)' : 'rgba(239,68,68,0.55)',
      );
      const plots: SeriesPlot[] = [
        { key: 'vol', label: 'Volume', kind: 'histogram', color: cfg.color, values: volumes, colors },
      ];
      if (maP > 0) {
        plots.push({
          key: 'volMa',
          label: `MA ${maP}`,
          kind: 'line',
          color: '#f59e0b',
          lineWidth: 1,
          values: sma(volumes, maP),
        });
      }
      return {
        uid: cfg.uid,
        def,
        label: maP > 0 ? `Volume (MA ${maP})` : 'Volume',
        plots,
      };
    }
    case 'obv': {
      const values: NumSeries = new Array(n).fill(0);
      for (let i = 1; i < n; i++) {
        if (closes[i] > closes[i - 1]) values[i] = values[i - 1]! + volumes[i];
        else if (closes[i] < closes[i - 1]) values[i] = values[i - 1]! - volumes[i];
        else values[i] = values[i - 1]!;
      }
      return {
        uid: cfg.uid,
        def,
        label: 'OBV',
        plots: [{ key: 'obv', label: 'OBV', kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'ad': {
      return {
        uid: cfg.uid,
        def,
        label: 'A/D Line',
        plots: [{ key: 'ad', label: 'A/D', kind: 'line', color: cfg.color, lineWidth: 2, values: computeADLine(bars) }],
      };
    }
    case 'cmf': {
      const period = num(p, 'period', 20);
      const mfv = bars.map((b) => {
        const range = b.high - b.low;
        const mfm = range === 0 ? 0 : (b.close - b.low - (b.high - b.close)) / range;
        return mfm * b.volume;
      });
      const values: NumSeries = new Array(n).fill(null);
      for (let i = period - 1; i < n; i++) {
        let sMfv = 0, sVol = 0;
        for (let j = i - period + 1; j <= i; j++) {
          sMfv += mfv[j];
          sVol += volumes[j];
        }
        values[i] = sVol === 0 ? 0 : sMfv / sVol;
      }
      return {
        uid: cfg.uid,
        def,
        label: `CMF (${period})`,
        plots: [{ key: 'cmf', label: 'CMF', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'fi': {
      const period = num(p, 'period', 13);
      const raw: NumSeries = closes.map((c, i) => (i > 0 ? (c - closes[i - 1]) * volumes[i] : null));
      return {
        uid: cfg.uid,
        def,
        label: `Force (${period})`,
        plots: [{ key: 'fi', label: 'FI', kind: 'line', color: cfg.color, lineWidth: 2, values: ema(raw, period) }],
        levels: def.levels,
      };
    }

    // ===================== VOLATILITY =====================
    case 'atr': {
      const period = num(p, 'period', 14);
      return {
        uid: cfg.uid,
        def,
        label: `ATR (${period})`,
        plots: [{ key: 'atr', label: 'ATR', kind: 'line', color: cfg.color, lineWidth: 2, values: atr(bars, period) }],
      };
    }
    case 'hv': {
      const period = num(p, 'period', 20);
      const logRet: NumSeries = closes.map((c, i) =>
        i > 0 && closes[i - 1] > 0 && c > 0 ? Math.log(c / closes[i - 1]) : null,
      );
      const sd = stdev(logRet, period, true);
      const values = sd.map((s) => (s != null ? s * Math.sqrt(252) * 100 : null));
      return {
        uid: cfg.uid,
        def,
        label: `HV (${period})`,
        plots: [{ key: 'hv', label: 'HV %', kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'bbw': {
      const period = num(p, 'period', 20);
      const mult = num(p, 'mult', 2);
      const mid = sma(closes, period);
      const sd = stdev(closes, period);
      const values = mid.map((m, i) => (m && sd[i] != null ? ((2 * mult * sd[i]!) / m) * 100 : null));
      return {
        uid: cfg.uid,
        def,
        label: `BBW (${period}, ${mult})`,
        plots: [{ key: 'bbw', label: 'BBW %', kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    case 'bbp': {
      const period = num(p, 'period', 20);
      const mult = num(p, 'mult', 2);
      const mid = sma(closes, period);
      const sd = stdev(closes, period);
      const values = closes.map((c, i) => {
        if (mid[i] == null || sd[i] == null || sd[i] === 0) return null;
        const lower = mid[i]! - mult * sd[i]!;
        const upper = mid[i]! + mult * sd[i]!;
        return (c - lower) / (upper - lower);
      });
      return {
        uid: cfg.uid,
        def,
        label: `%B (${period}, ${mult})`,
        plots: [{ key: 'bbp', label: '%B', kind: 'line', color: cfg.color, lineWidth: 2, values }],
        levels: def.levels,
      };
    }
    case 'ui': {
      const period = num(p, 'period', 14);
      const values: NumSeries = new Array(n).fill(null);
      for (let i = period - 1; i < n; i++) {
        let maxClose = -Infinity;
        let sqSum = 0;
        for (let j = i - period + 1; j <= i; j++) {
          if (closes[j] > maxClose) maxClose = closes[j];
          const dd = maxClose > 0 ? ((closes[j] - maxClose) / maxClose) * 100 : 0;
          sqSum += dd * dd;
        }
        values[i] = Math.sqrt(sqSum / period);
      }
      return {
        uid: cfg.uid,
        def,
        label: `Ulcer (${period})`,
        plots: [{ key: 'ui', label: 'UI', kind: 'line', color: cfg.color, lineWidth: 2, values }],
      };
    }
    default:
      return null;
  }
}

function computeADLine(bars: Bar[]): NumSeries {
  let acc = 0;
  return bars.map((b) => {
    const range = b.high - b.low;
    const mfm = range === 0 ? 0 : (b.close - b.low - (b.high - b.close)) / range;
    acc += mfm * b.volume;
    return acc;
  });
}
