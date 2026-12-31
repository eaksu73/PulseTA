import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';

import {
  FUNDAMENTAL_TS_QUARTERLY_TYPES,
  clampIntervalForRange,
  getAllowedIntervalsForRange,
  isIntervalAllowedForRange,
  normalizeYahooChart,
  normalizeYahooFundamentals,
} from '../src/services/yahooCore.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadTsModule(relPath) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulseta-test-'));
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

test('range x interval guard blocks invalid Yahoo combos and clamps cleanly', () => {
  assert.equal(isIntervalAllowedForRange('1y', '15m'), false);
  assert.equal(isIntervalAllowedForRange('6mo', '5m'), false);
  assert.equal(isIntervalAllowedForRange('1mo', '1m'), false);
  assert.equal(isIntervalAllowedForRange('5d', '15m'), true);
  assert.equal(isIntervalAllowedForRange('1d', '1m'), true);
  assert.equal(isIntervalAllowedForRange('1y', '1h'), true);
  assert.equal(isIntervalAllowedForRange('5y', '1wk'), true);

  assert.equal(clampIntervalForRange('1y', '15m'), '1d');
  assert.equal(clampIntervalForRange('5y', '15m'), '1wk');
  assert.equal(clampIntervalForRange('1d', '1d'), '5m');
  assert.equal(clampIntervalForRange('5d', '15m'), '15m');

  assert.ok(getAllowedIntervalsForRange('1y').includes('1d'));
  assert.ok(!getAllowedIntervalsForRange('1y').includes('15m'));
});

test('normalizeYahooChart merges trailing live-day bar into active 1wk candle without overwriting OHLCV', () => {
  // Monday Dec 28, 2026 14:30 UTC and Thursday Dec 31, 2026 19:00 UTC (same week)
  const monSec = Math.floor(Date.parse('2026-12-28T14:30:00Z') / 1000);
  const thuSec = Math.floor(Date.parse('2026-12-31T19:00:00Z') / 1000);
  const prevWeekSec = Math.floor(Date.parse('2026-12-21T14:30:00Z') / 1000);

  const json = {
    chart: {
      result: [{
        meta: { symbol: 'NOK', regularMarketPrice: 8.11, regularMarketChangePercent: -1.88 },
        timestamp: [prevWeekSec, monSec, thuSec],
        indicators: {
          quote: [{
            open: [8.00, 8.50, 8.21],
            high: [8.40, 8.70, 8.24],
            low: [7.90, 8.05, 8.08],
            close: [8.45, 8.20, 8.11],
            volume: [200_000_000, 120_000_000, 10_270_000],
          }],
        },
      }],
    },
  };

  const out = normalizeYahooChart(json, 'NOK', '5y', '1wk');
  assert.equal(out.bars.length, 2, 'trailing live-day bar should merge into active weekly bar');
  const activeWeek = out.bars[1];
  assert.equal(activeWeek.open, 8.50, 'weekly open must be preserved');
  assert.equal(activeWeek.high, 8.70, 'weekly high must be preserved');
  assert.equal(activeWeek.low, 8.05, 'weekly low must be preserved');
  assert.equal(activeWeek.close, 8.11, 'close should update to live price');
  assert.equal(activeWeek.volume, 120_000_000, 'weekly volume must not be overwritten by single-day volume');
});

test('normalizeYahooChart merges trailing live-day bar into active 1mo candle', () => {
  const novSec = Math.floor(Date.parse('2026-11-01T00:00:00Z') / 1000);
  const decStartSec = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);
  const decEndSec = Math.floor(Date.parse('2026-12-31T19:00:00Z') / 1000);

  const json = {
    chart: {
      result: [{
        meta: { symbol: 'NVDA', regularMarketPrice: 134.77 },
        timestamp: [novSec, decStartSec, decEndSec],
        indicators: {
          quote: [{
            open: [150, 145, 135.46],
            high: [165, 152, 136.64],
            low: [118, 118.25, 134.67],
            close: [145, 135.0, 134.77],
            volume: [2_000_000_000, 1_800_000_000, 56_800_000],
          }],
        },
      }],
    },
  };

  const out = normalizeYahooChart(json, 'NVDA', 'max', '1mo');
  assert.equal(out.bars.length, 2);
  assert.equal(out.bars[1].open, 145);
  assert.equal(out.bars[1].high, 152);
  assert.equal(out.bars[1].low, 118.25);
  assert.equal(out.bars[1].close, 134.77);
  assert.equal(out.bars[1].volume, 1_800_000_000);
});

test('normalizeYahooChart merges phantom intraday V=0 flat quote bar', () => {
  const bar1 = Math.floor(Date.parse('2026-12-31T18:00:00Z') / 1000);
  const bar2 = Math.floor(Date.parse('2026-12-31T19:00:00Z') / 1000);
  const phantom = Math.floor(Date.parse('2026-12-31T19:12:00Z') / 1000);

  const json = {
    chart: {
      result: [{
        meta: { symbol: 'AAPL', regularMarketPrice: 336.11 },
        timestamp: [bar1, bar2, phantom],
        indicators: {
          quote: [{
            open: [338, 337, 336.11],
            high: [339, 337.5, 336.11],
            low: [336.5, 336.2, 336.11],
            close: [337, 336.4, 336.11],
            volume: [500_000, 400_000, 0],
          }],
        },
      }],
    },
  };

  const out = normalizeYahooChart(json, 'AAPL', '1y', '1h');
  assert.equal(out.bars.length, 2);
  assert.equal(out.bars[1].close, 336.11);
  assert.equal(out.bars[1].low, 336.11);
  assert.equal(out.bars[1].volume, 400_000);
});

test('quarterly fundamentals fetch Cash & STI and auto-compute Net Debt', () => {
  assert.ok(FUNDAMENTAL_TS_QUARTERLY_TYPES.includes('quarterlyCashCashEquivalentsAndShortTermInvestments'));
  assert.ok(FUNDAMENTAL_TS_QUARTERLY_TYPES.includes('quarterlyNetDebt'));

  const payload = normalizeYahooFundamentals({
    symbol: 'META',
    timeseriesJson: {
      timeseries: {
        result: [
          {
            meta: { type: ['quarterlyOperatingRevenue'] },
            quarterlyOperatingRevenue: [{ asOfDate: '2026-09-30', currencyCode: 'USD', reportedValue: { raw: 63.5e9 } }],
          },
          {
            meta: { type: ['quarterlyCashCashEquivalentsAndShortTermInvestments'] },
            quarterlyCashCashEquivalentsAndShortTermInvestments: [{ asOfDate: '2026-09-30', currencyCode: 'USD', reportedValue: { raw: 82.45e9 } }],
          },
          {
            meta: { type: ['quarterlyCashAndCashEquivalents'] },
            quarterlyCashAndCashEquivalents: [{ asOfDate: '2026-09-30', currencyCode: 'USD', reportedValue: { raw: 11.22e9 } }],
          },
          {
            meta: { type: ['quarterlyTotalDebt'] },
            quarterlyTotalDebt: [{ asOfDate: '2026-09-30', currencyCode: 'USD', reportedValue: { raw: 114.84e9 } }],
          },
        ],
      },
    },
  });

  assert.equal(payload.statements.quarterly.length, 1);
  const q = payload.statements.quarterly[0];
  assert.equal(q.cashAndShortTerm, 82.45e9, 'must prefer Cash & STI over pure Cash');
  assert.equal(q.cash, 11.22e9);
  assert.ok(Math.abs(q.netDebt - (114.84e9 - 82.45e9)) < 1, 'must auto-compute Net Debt = Total Debt - Cash & STI');
});

test('getBarsPerYear, computeRiskStats, and computePivotLevels handle weekly scaling and negative clamps', async () => {
  const { getBarsPerYear, computeRiskStats, computePivotLevels } = await loadTsModule('src/ta/analysis.ts');

  assert.equal(getBarsPerYear('1d', false), 252);
  assert.equal(getBarsPerYear('1wk', false), 52);
  assert.equal(getBarsPerYear('1mo', false), 12);
  assert.equal(getBarsPerYear('1h', true), 252 * 6.5);

  // Build synthetic weekly bars with alternating ±5% moves (~36% annualized weekly, NOT ~79% daily)
  const bars = [];
  let price = 100;
  for (let i = 0; i < 60; i++) {
    const ret = i % 2 === 0 ? 0.05 : -0.047619;
    const next = price * (1 + ret);
    bars.push({
      time: 1700000000 + i * 7 * 86400,
      open: price,
      high: Math.max(price, next) * 1.01,
      low: Math.min(price, next) * 0.99,
      close: next,
      volume: 1_000_000,
    });
    price = next;
  }

  const weeklyStats = computeRiskStats(bars, 80, 120, false, '1wk', 'OPEN');
  assert.ok(weeklyStats.annualizedVolPct > 25 && weeklyStats.annualizedVolPct < 50, `unexpected weekly vol: ${weeklyStats.annualizedVolPct}`);
  assert.equal(weeklyStats.relVolIsPartial, true);
  assert.equal(weeklyStats.interval, '1wk');

  const closedStats = computeRiskStats(bars, 80, 120, false, '1wk', 'CLOSED');
  assert.equal(closedStats.relVolIsPartial, false);

  // Extreme range where Standard Pivot S3 goes negative (like NVDA 5Y)
  const extremeBars = [
    { time: 1, open: 240, high: 243, low: 10, close: 130, volume: 100 },
    { time: 2, open: 130, high: 135, low: 120, close: 134, volume: 100 },
  ];
  const piv = computePivotLevels(extremeBars, 'standard');
  const s3 = piv.supports.find((s) => s.label === 'S3');
  assert.equal(s3.value, null, 'negative Pivot S3 must be clamped to null');
});

test('rankIndicators prioritizes exact title/acronym matches over description substrings', async () => {
  const { rankIndicators } = await loadTsModule('src/ta/search.ts');
  const { INDICATOR_REGISTRY } = await loadTsModule('src/ta/registry.ts');

  const cci = rankIndicators(INDICATOR_REGISTRY, 'CCI');
  assert.equal(cci[0].id, 'cci', `expected cci first, got ${cci[0]?.id}`);

  const atr = rankIndicators(INDICATOR_REGISTRY, 'ATR');
  assert.equal(atr[0].id, 'atr', `expected atr first, got ${atr[0]?.id}`);

  const vwap = rankIndicators(INDICATOR_REGISTRY, 'VWAP');
  assert.equal(vwap[0].id, 'vwap', `expected vwap first, got ${vwap[0]?.id}`);

  const obv = rankIndicators(INDICATOR_REGISTRY, 'OBV');
  assert.equal(obv[0].id, 'obv', `expected obv first, got ${obv[0]?.id}`);
});

test('formatSignedPrice avoids 4 decimals on >=$1 moves and formatShortTime includes intraday date', async () => {
  const { formatSignedPrice, formatShortTime, formatTimezoneAbbr } = await loadTsModule('src/utils/format.ts');

  assert.equal(formatSignedPrice(-0.6831, 2), '-0.68');
  assert.equal(formatSignedPrice(1.256, 2), '+1.26');
  assert.equal(formatTimezoneAbbr('America/New_York'), 'ET');

  const ts = Math.floor(Date.parse('2026-12-31T19:30:00Z') / 1000);
  const formatted = formatShortTime(ts, true, 'America/New_York');
  assert.match(formatted, /Dec/, 'intraday short time should include month');
  assert.match(formatted, /31/, 'intraday short time should include day');
  assert.match(formatted, /14:30/, 'intraday short time should convert to ET');
});

test('financialsMath handles skipped quarters and semantic delta polarity', async () => {
  const { computeStatementDelta, deltaToneClass, detectMissingQuarters } = await loadTsModule('src/utils/financialsMath.ts');

  const missing = detectMissingQuarters([
    { asOfDate: '2025-12-31', periodLabel: "Q4 '25" },
    { asOfDate: '2026-03-31', periodLabel: "Q1 '26" },
    { asOfDate: '2026-09-30', periodLabel: "Q3 '26" },
  ]);
  assert.deepEqual(missing, ["Q2 '26"]);

  assert.equal(deltaToneClass(-18.8, 'inverse'), 'text-bull', 'debt reduction should be green');
  assert.equal(deltaToneClass(12.4, 'inverse'), 'text-bear', 'debt increase should be red');
  assert.equal(deltaToneClass(32.5, 'neutral'), 'text-fg-muted', 'R&D should be neutral');
  assert.equal(deltaToneClass(15.1, 'positive'), 'text-bull', 'revenue growth should be green');

  const capexDelta = computeStatementDelta(-6.04e9, -3.24e9, { absDelta: true });
  assert.ok(capexDelta > 86 && capexDelta < 87, `expected ~+86.4%, got ${capexDelta}`);
  assert.equal(deltaToneClass(capexDelta, 'neutral'), 'text-fg-muted');
});
