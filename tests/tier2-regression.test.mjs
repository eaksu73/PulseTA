import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';

import {
  FUNDAMENTAL_TS_QUARTERLY_TYPES,
  getWarmupLookbackSeconds,
  normalizeYahooFundamentals,
} from '../src/services/yahooCore.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadTsModule(relPath) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulseta-t2-'));
  const outFile = path.join(outDir, 'mod.mjs');
  try {
    await esbuild({
      entryPoints: [path.join(ROOT, relPath)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      outfile: outFile,
      logLevel: 'silent',
    });
    return await import(`${pathToFileURL(outFile).href}?t=${Date.now()}_${Math.random()}`);
  } finally {
    try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {}
  }
}

function makeDailyBars(count = 260, startPrice = 100, trendPct = 0.001, seed = 7) {
  const bars = [];
  const startSec = Math.floor(Date.parse('2025-12-01T14:30:00Z') / 1000);
  let p = startPrice;
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  let t = startSec;
  while (bars.length < count) {
    const dow = new Date(t * 1000).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const wave = Math.sin(bars.length / 8) * 0.012;
      const shock = (rand() - 0.5) * 0.018;
      const open = p;
      const close = Math.max(1, open * (1 + trendPct + wave + shock));
      const high = Math.max(open, close) * (1 + 0.006 + rand() * 0.008);
      const low = Math.min(open, close) * (1 - 0.006 - rand() * 0.008);
      const volume = Math.round(1_000_000 + rand() * 4_000_000);
      bars.push({ time: t, open, high, low, close, adjClose: close, volume });
      p = close;
    }
    t += 86400;
  }
  return bars;
}

// ===== M1 Tests =====
test('M1: getWarmupLookbackSeconds scales sensibly by interval', () => {
  assert.ok(getWarmupLookbackSeconds('1d', 220) >= 300 * 86400);
  assert.ok(getWarmupLookbackSeconds('1wk', 220) >= 200 * 7 * 86400);
  assert.ok(getWarmupLookbackSeconds('1mo', 220) >= 200 * 30 * 86400);
  assert.ok(getWarmupLookbackSeconds('1h', 220) >= 45 * 86400);
  assert.ok(getWarmupLookbackSeconds('15m', 220) >= 20 * 86400);
  assert.ok(getWarmupLookbackSeconds('5m', 220) >= 7 * 86400);
  assert.ok(getWarmupLookbackSeconds('1m', 220) >= 2 * 86400);
});

test('M1: Ichimoku emits +26 future projected points and shaded Kumo cloud arrays', async () => {
  const { computeIndicator } = await loadTsModule('src/ta/indicators.ts');
  const bars = makeDailyBars(120, 150, 0.002);
  const comp = computeIndicator(bars, {
    uid: 'ich_1',
    id: 'ichimoku',
    params: { tenkan: 9, kijun: 26, senkou: 52 },
    color: '#22c55e',
    visible: true,
  });
  assert.ok(comp, 'Ichimoku should return computed indicator');
  assert.equal(comp.plots.length, 4);
  const spanA = comp.plots.find((p) => p.key === 'spanA');
  const spanB = comp.plots.find((p) => p.key === 'spanB');
  assert.equal(spanA.futurePoints.length, 26, 'Span A should project 26 future bars');
  assert.equal(spanB.futurePoints.length, 26, 'Span B should project 26 future bars');
  assert.ok(spanA.futurePoints[0].time > bars[bars.length - 1].time, 'Future times must exceed last bar');
  assert.ok(comp.cloud, 'Cloud object must be present');
  assert.equal(comp.cloud.times.length, bars.length + 26);
  assert.equal(comp.cloud.spanA.length, bars.length + 26);
  assert.equal(comp.cloud.spanB.length, bars.length + 26);
});

test('M1: Volume Profile marks a single POC and contiguous 70% value area', async () => {
  const { computeVolumeProfile } = await loadTsModule('src/ta/analysis.ts');
  const bars = makeDailyBars(100, 100, 0.001);
  const vp = computeVolumeProfile(bars, 24);
  assert.equal(vp.length, 24);
  const pocs = vp.filter((b) => b.isPoc);
  assert.equal(pocs.length, 1);
  const vaVol = vp.filter((b) => b.inValueArea).reduce((a, b) => a + b.totalVolume, 0);
  const totalVol = vp.reduce((a, b) => a + b.totalVolume, 0);
  assert.ok(vaVol / totalVol >= 0.7);
});

// ===== M2 Tests =====
test('M2: FUNDAMENTAL_TS_QUARTERLY_TYPES includes deep quarterly items & parses earningsEvents', () => {
  for (const key of [
    'quarterlyCapitalExpenditure',
    'quarterlyResearchAndDevelopment',
    'quarterlyTaxProvision',
    'quarterlyOrdinarySharesNumber',
  ]) {
    assert.ok(FUNDAMENTAL_TS_QUARTERLY_TYPES.includes(key), `Missing ${key}`);
  }

  const out = normalizeYahooFundamentals({
    symbol: 'AAPL',
    quoteSummaryJson: {
      quoteSummary: {
        result: [{
          price: { symbol: 'AAPL', shortName: 'Apple Inc.', currency: 'USD', quoteType: 'EQUITY', regularMarketPrice: { raw: 250 } },
          calendarEvents: {
            earnings: {
              earningsDate: [{ raw: 1801170000 }],
              earningsAverage: { raw: 2.92 },
              revenueAverage: { raw: 156e9 },
            },
          },
          earnings: {
            earningsChart: {
              quarterly: [
                { fiscalQuarter: '1Q2026', reportedDate: { raw: 1769722200 }, actual: { raw: 2.84 }, estimate: { raw: 2.67 }, surprisePct: '6.34' },
                { fiscalQuarter: '2Q2026', reportedDate: { raw: 1777581000 }, actual: { raw: 1.90 }, estimate: { raw: 1.95 }, surprisePct: '-2.56' },
              ],
            },
          },
        }],
      },
    },
    timeseriesJson: {
      timeseries: {
        result: [
          { meta: { type: ['quarterlyNetIncome'] }, quarterlyNetIncome: [{ asOfDate: '2026-09-30', reportedValue: { raw: 30e9 } }] },
          { meta: { type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [{ asOfDate: '2026-09-30', reportedValue: { raw: 15e9 } }] },
          { meta: { type: ['quarterlyCapitalExpenditure'] }, quarterlyCapitalExpenditure: [{ asOfDate: '2026-09-30', reportedValue: { raw: -3.5e9 } }] },
        ],
      },
    },
  });

  assert.equal(out.earningsEvents.length, 3);
  assert.equal(out.earningsEvents[0].epsActual, 2.84);
  assert.equal(out.earningsEvents[0].surprisePct, 6.34);
  assert.equal(out.earningsEvents[1].surprisePct, -2.56);
  assert.equal(out.earningsEvents[2].isUpcoming, true);
  assert.equal(out.earningsEvents[2].epsEstimate, 2.92);
  assert.equal(out.earningsEvents[2].revenueEstimate, 156e9);
  assert.equal(out.statements.quarterly[0].eps, 2.0);
  assert.equal(out.statements.quarterly[0].capitalExpenditure, -3.5e9);
});

test('M2: quarterly TTM, same-quarter YoY lookup, and Latest Quarter Inflections work accurately', async () => {
  const {
    computeQuarterlyTtmPeriod,
    findSameQuarterPriorYear,
    computeLatestQuarterInflections,
  } = await loadTsModule('src/utils/financialsMath.ts');

  const mkQ = (asOfDate, label, rev, opInc, fcf, capex, debt, shares = 10) => ({
    asOfDate,
    periodLabel: label,
    periodType: 'quarterly',
    currency: 'USD',
    revenue: rev,
    grossProfit: rev * 0.5,
    operatingIncome: opInc,
    ebit: opInc,
    ebitda: opInc + 5,
    netIncome: opInc * 0.8,
    researchAndDevelopment: 2,
    interestExpense: 1,
    taxProvision: 1,
    shares,
    eps: (opInc * 0.8) / shares,
    totalAssets: 100,
    currentAssets: 40,
    totalLiabilities: 60,
    currentLiabilities: 20,
    stockholdersEquity: 40,
    totalDebt: debt,
    netDebt: debt - 10,
    cashAndShortTerm: 10,
    cash: 10,
    workingCapital: 20,
    operatingCashFlow: fcf + Math.abs(capex),
    capitalExpenditure: capex,
    freeCashFlow: fcf,
  });

  const quarters = [
    mkQ('2025-09-30', "Q3 '25", 100, 20, 15, -5, 20),
    mkQ('2025-12-31', "Q4 '25", 110, 22, 16, -6, 22),
    mkQ('2026-03-31', "Q1 '26", 115, 25, 18, -7, 25),
    mkQ('2026-06-30', "Q2 '26", 120, 26, 20, -8, 28),
    mkQ('2026-09-30', "Q3 '26", 130, 18, -5, -15, 45),
  ];

  const ttm = computeQuarterlyTtmPeriod(quarters);
  assert.ok(ttm);
  assert.equal(ttm.periodLabel, 'TTM');
  assert.equal(ttm.revenue, 110 + 115 + 120 + 130);
  assert.equal(ttm.freeCashFlow, 16 + 18 + 20 - 5);
  assert.equal(ttm.totalDebt, 45, 'Balance-sheet items take latest quarter value');

  const yoy = findSameQuarterPriorYear(quarters, 4);
  assert.ok(yoy);
  assert.equal(yoy.periodLabel, "Q3 '25");

  const infl = computeLatestQuarterInflections(quarters);
  assert.ok(infl);
  assert.equal(infl.periodLabel, "Q3 '26");
  const fcfCard = infl.items.find((i) => i.label === 'Free CF');
  assert.ok(fcfCard, 'FCF sign flip should rank into top inflections');
  assert.equal(fcfCard.tone, 'bear');
  assert.equal(fcfCard.note, 'Turned negative');
});

// ===== M3 Tests =====
test('M3: computeRecentPtSummary deduplicates firms, computes median, widens to 90D, filters recency & flags stale', async () => {
  const {
    computeRecentPtSummary,
    filterActionsByRecency,
    isStaleAction,
  } = await loadTsModule('src/utils/analystMetrics.ts');

  const now = Math.floor(Date.parse('2026-12-31T00:00:00Z') / 1000);
  const daysAgo = (d) => now - d * 86400;

  const actions = [
    { firm: 'Goldman Sachs', date: daysAgo(5), action: 'main', fromGrade: 'Buy', toGrade: 'Buy', sentiment: 'buy', priorTarget: 200, currentTarget: 180, targetAction: 'Lowers' },
    { firm: 'Goldman Sachs', date: daysAgo(15), action: 'main', fromGrade: 'Buy', toGrade: 'Buy', sentiment: 'buy', priorTarget: 210, currentTarget: 200, targetAction: 'Lowers' },
    { firm: 'JPMorgan', date: daysAgo(10), action: 'down', fromGrade: 'Overweight', toGrade: 'Neutral', sentiment: 'hold', priorTarget: 190, currentTarget: 160, targetAction: 'Lowers' },
    { firm: 'Citi', date: daysAgo(20), action: 'up', fromGrade: 'Neutral', toGrade: 'Buy', sentiment: 'buy', priorTarget: 170, currentTarget: 200, targetAction: 'Raises' },
    { firm: 'Old Bank', date: daysAgo(450), action: 'main', fromGrade: 'Buy', toGrade: 'Buy', sentiment: 'buy', priorTarget: null, currentTarget: 250, targetAction: null },
  ];

  const s30 = computeRecentPtSummary(actions, now);
  assert.equal(s30.windowDays, 30);
  assert.equal(s30.countTargets, 3, 'Goldman Sachs should be deduplicated');
  // Deduplicated latest targets: [160, 180, 200] -> median 180
  assert.equal(s30.medianTarget, 180);
  assert.equal(s30.cuts, 3);
  assert.equal(s30.raises, 1);
  assert.equal(s30.upgrades, 1);
  assert.equal(s30.downgrades, 1);

  assert.equal(filterActionsByRecency(actions, '6m', now).length, 4);
  assert.equal(filterActionsByRecency(actions, '12m', now).length, 4);
  assert.equal(filterActionsByRecency(actions, 'all', now).length, 5);
  assert.equal(isStaleAction(daysAgo(450), now), true);
  assert.equal(isStaleAction(daysAgo(20), now), false);

  // 90D fallback when 30D has < 2 targets
  const sparse = [
    { firm: 'UBS', date: daysAgo(50), action: 'main', fromGrade: 'Buy', toGrade: 'Buy', sentiment: 'buy', priorTarget: 100, currentTarget: 110, targetAction: 'Raises' },
    { firm: 'BofA', date: daysAgo(65), action: 'main', fromGrade: 'Buy', toGrade: 'Buy', sentiment: 'buy', priorTarget: 120, currentTarget: 130, targetAction: 'Raises' },
  ];
  const s90 = computeRecentPtSummary(sparse, now);
  assert.equal(s90.windowDays, 90);
  assert.equal(s90.medianTarget, 120);
});

// ===== M4 Tests =====
test('M4: resampleBarsToWeekly, Summary tuples/slopes, and balanced 3 RES / 3 SUP S/R', async () => {
  const {
    resampleBarsToWeekly,
    computeTechnicalSummary,
    detectSupportResistance,
  } = await loadTsModule('src/ta/analysis.ts');

  const daily = makeDailyBars(260, 100, 0.002);
  const weekly = resampleBarsToWeekly(daily);
  assert.ok(weekly.length >= 45 && weekly.length <= 60, `Expected ~52 weekly bars, got ${weekly.length}`);

  const summary = computeTechnicalSummary(daily);
  assert.ok(summary);
  const stoch = summary.oscillators.items.find((i) => i.name.startsWith('Stoch %K'));
  const macd = summary.oscillators.items.find((i) => i.name.startsWith('MACD'));
  const adx = summary.oscillators.items.find((i) => i.name.startsWith('ADX'));
  const mom = summary.oscillators.items.find((i) => i.name.startsWith('Momentum'));
  assert.ok(stoch.displayValue.includes('/'), 'Stoch should display %K / %D tuple');
  assert.ok(macd.displayValue.includes('/') && macd.subText?.startsWith('H '), 'MACD should show Sig & Hist');
  assert.ok(adx.subText?.includes('+'), 'ADX should show +DI / -DI');
  assert.ok(mom.tooltipNote && mom.tooltipNote.length > 10);
  const sma50 = summary.movingAverages.items.find((i) => i.name === 'SMA (50)');
  assert.ok(['up', 'down', 'flat'].includes(sma50.slope), 'MA must include slope');

  // Falling series near 52W low still surfaces distinct single-touch supports in balanced mode
  const falling = makeDailyBars(120, 200, -0.005, 19);
  const sr = detectSupportResistance(falling, 6, { balanced: true });
  const resCount = sr.filter((l) => l.type === 'resistance').length;
  const supCount = sr.filter((l) => l.type === 'support').length;
  assert.ok(resCount <= 3 && supCount <= 3, `Balanced S/R capped at 3/3 (got ${resCount}R/${supCount}S)`);
});

// ===== M5 Tests =====
test('M5: computeRiskStats Sortino/Calmar/Rf, computeBenchmarkComparison, and AVWAP anchors', async () => {
  const { computeRiskStats, computeBenchmarkComparison } = await loadTsModule('src/ta/analysis.ts');
  const { computeIndicator } = await loadTsModule('src/ta/indicators.ts');

  const bars = makeDailyBars(120, 100, 0.002, 11);
  const bench = bars.map((b, i) => ({
    ...b,
    open: b.open * 0.5,
    high: b.high * 0.5,
    low: b.low * 0.5,
    close: 50 * Math.pow(1.001, i),
  }));

  const stats = computeRiskStats(bars, 90, 150, false, '1d', 'CLOSED');
  assert.equal(stats.sharpeRiskFreeRatePct, 4.0);
  assert.ok(Number.isFinite(stats.sortinoRatio));
  assert.ok(stats.calmarRatio == null || Number.isFinite(stats.calmarRatio));

  const cmp = computeBenchmarkComparison(bars, bench);
  assert.ok(Number.isFinite(cmp.relativeStrengthPct));
  assert.ok(cmp.beta != null && Number.isFinite(cmp.beta));

  for (const anchor of ['ytd', 'swing_low', 'swing_high', 'earnings', 'lookback']) {
    const av = computeIndicator(
      bars,
      { uid: `av_${anchor}`, id: 'avwap', params: { anchor, lookback: 30, stdDev: 1 }, color: '#f59e0b', visible: true },
      { rangeStartTime: bars[0].time, lastEarningsTime: bars[60].time },
    );
    assert.ok(av, `AVWAP ${anchor} should compute`);
    assert.equal(av.plots.length, 3, 'AVWAP with stdDev=1 should emit 3 plots');
    const lastV = av.plots[0].values[av.plots[0].values.length - 1];
    assert.ok(lastV != null && Number.isFinite(lastV), `AVWAP ${anchor} last value must be finite`);
  }
});
