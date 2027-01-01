import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';
import { createAuthMiddleware } from '../server/authApi.mjs';
import { normalizeYahooFundamentals } from '../src/services/yahooCore.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadTsModule(relPath) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulseta-t3-'));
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

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulseta-tier3-test-'));

after(() => {
  try {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures on Windows file locks
  }
});

async function startAuthServer() {
  const mw = createAuthMiddleware({ dataDir: tempDataDir });
  const server = http.createServer((req, res) => {
    mw(req, res, () => {
      res.writeHead(404);
      res.end('Not found');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      mw.close();
    },
  };
}

function getCookie(resp) {
  const setCookie = resp.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

describe('Tier 3 — Auth & Per-User Workspace API', () => {
  test('register, duplicate 409, login, workspace round-trip, unauth 401, password change, logout', async () => {
    const srv = await startAuthServer();
    try {
      // Unauthenticated me
      const me0 = await fetch(`${srv.baseUrl}/api/auth/me`);
      assert.equal(me0.status, 200);
      const me0Json = await me0.json();
      assert.equal(me0Json.authAvailable, true);
      assert.equal(me0Json.user, null);

      // Unauthenticated workspace -> 401
      const wsUnauth = await fetch(`${srv.baseUrl}/api/workspace`);
      assert.equal(wsUnauth.status, 401);

      // Register
      const reg = await fetch(`${srv.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'analyst1',
          displayName: 'Test Analyst',
          password: 'password123',
          initialWorkspace: { version: 1, symbol: 'AAPL', watchlist: ['AAPL', 'NVDA'] },
        }),
      });
      assert.equal(reg.status, 201);
      const cookie1 = getCookie(reg);
      assert.ok(cookie1.startsWith('pulseta_session='));
      const regJson = await reg.json();
      assert.equal(regJson.user.username, 'analyst1');
      assert.equal(regJson.workspace.symbol, 'AAPL');

      // Duplicate username -> 409
      const dup = await fetch(`${srv.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Analyst1', password: 'password123' }),
      });
      assert.equal(dup.status, 409);

      // Authenticated me
      const me1 = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Cookie: cookie1 },
      });
      const me1Json = await me1.json();
      assert.equal(me1Json.user.username, 'analyst1');

      // Save updated workspace
      const putWs = await fetch(`${srv.baseUrl}/api/workspace`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
        body: JSON.stringify({
          data: {
            version: 1,
            symbol: 'MSFT',
            theme: 'light',
            watchlist: ['MSFT', 'SPY'],
            savedLayouts: [{ id: 'l1', name: 'Swing', chartType: 'candlestick', priceScaleMode: 'log', indicators: [], showEvents: true, createdAt: 1 }],
          },
        }),
      });
      assert.equal(putWs.status, 200);

      // Read back workspace
      const getWs = await fetch(`${srv.baseUrl}/api/workspace`, {
        headers: { Cookie: cookie1 },
      });
      assert.equal(getWs.status, 200);
      const getWsJson = await getWs.json();
      assert.equal(getWsJson.workspace.symbol, 'MSFT');
      assert.equal(getWsJson.workspace.theme, 'light');
      assert.deepEqual(getWsJson.workspace.watchlist, ['MSFT', 'SPY']);
      assert.equal(getWsJson.workspace.savedLayouts.length, 1);

      // Oversized payload -> 413
      const huge = 'x'.repeat(600 * 1024);
      const bigResp = await fetch(`${srv.baseUrl}/api/workspace`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
        body: JSON.stringify({ data: { blob: huge } }),
      });
      assert.equal(bigResp.status, 413);

      // Change password
      const pwCh = await fetch(`${srv.baseUrl}/api/auth/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
        body: JSON.stringify({ currentPassword: 'password123', newPassword: 'newpassword456' }),
      });
      assert.equal(pwCh.status, 200);

      // Logout clears session
      const out = await fetch(`${srv.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookie1 },
      });
      assert.equal(out.status, 200);
      const wsAfterLogout = await fetch(`${srv.baseUrl}/api/workspace`, {
        headers: { Cookie: cookie1 },
      });
      assert.equal(wsAfterLogout.status, 401);

      // Old password fails, new password succeeds
      const oldLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'analyst1', password: 'password123' }),
      });
      assert.equal(oldLogin.status, 401);

      const newLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'analyst1', password: 'newpassword456' }),
      });
      assert.equal(newLogin.status, 200);
      const loginJson = await newLogin.json();
      assert.equal(loginJson.workspace.symbol, 'MSFT');
    } finally {
      await srv.close();
    }
  });
});

describe('Tier 3 — Forward Consensus Estimates (earningsTrend)', () => {
  test('normalizeYahooFundamentals parses 0q/+1q/0y/+1y forward EPS & revenue estimates', () => {
    const mockQs = {
      quoteSummary: {
        result: [
          {
            price: { symbol: 'AAPL', longName: 'Apple Inc.', currency: 'USD', quoteType: 'EQUITY' },
            earningsTrend: {
              trend: [
                {
                  period: '0q',
                  endDate: '2026-12-31',
                  growth: { raw: 0.095 },
                  earningsEstimate: {
                    avg: { raw: 2.65 },
                    low: { raw: 2.48 },
                    high: { raw: 2.82 },
                    yearAgoEps: { raw: 2.42 },
                    numberOfAnalysts: { raw: 31 },
                  },
                  epsTrend: {
                    current: { raw: 2.65 },
                    '7daysAgo': { raw: 2.64 },
                    '30daysAgo': { raw: 2.58 },
                    '60daysAgo': { raw: 2.55 },
                    '90daysAgo': { raw: 2.51 },
                  },
                  epsRevisions: {
                    upLast7days: { raw: 4 },
                    upLast30days: { raw: 14 },
                    downLast7days: { raw: 1 },
                    downLast30days: { raw: 2 },
                  },
                  revenueEstimate: {
                    avg: { raw: 138_500_000_000 },
                    low: { raw: 134_000_000_000 },
                    high: { raw: 142_000_000_000 },
                    yearAgoRevenue: { raw: 124_300_000_000 },
                    growth: { raw: 0.114 },
                    numberOfAnalysts: { raw: 28 },
                  },
                },
                {
                  period: '+1y',
                  endDate: '2028-09-30',
                  growth: { raw: 0.12 },
                  earningsEstimate: { avg: { raw: 9.8 } },
                  revenueEstimate: { avg: { raw: 490_000_000_000 } },
                },
                {
                  period: '-1y',
                  earningsEstimate: { avg: { raw: 6.5 } },
                },
              ],
            },
          },
        ],
      },
    };
    const out = normalizeYahooFundamentals({ symbol: 'AAPL', quoteSummaryJson: mockQs });
    assert.equal(out.forwardEstimates.length, 2);
    assert.equal(out.forwardEstimates[0].period, '0q');
    assert.equal(out.forwardEstimates[0].periodLabel, 'Curr Q');
    assert.equal(out.forwardEstimates[0].epsAvg, 2.65);
    assert.equal(out.forwardEstimates[0].epsTrend30d, 2.58);
    assert.equal(out.forwardEstimates[0].epsRevisionsUp30d, 14);
    assert.equal(out.forwardEstimates[0].epsRevisionsDown30d, 2);
    assert.equal(out.forwardEstimates[0].revGrowth, 0.114);
    assert.equal(out.forwardEstimates[1].periodLabel, 'Next FY');
  });
});

describe('Tier 3 — Client TA, Share URL, Alerts & Monthly Resampling', () => {
  test('source modules compile & core pure functions behave accurately via Vite SSR / TS bundle', async () => {
    const { encodeWorkspaceShareHash, decodeWorkspaceShareHash } = await loadTsModule('src/utils/workspaceUrl.ts');
    const hash = encodeWorkspaceShareHash({
      symbol: 'NVDA',
      range: '2y',
      interval: '1d',
      chartType: 'heikin-ashi',
      priceScaleMode: 'log',
      compareSymbol: 'SPY',
      compareNormalized: true,
      showEvents: false,
      indicators: [{ uid: 'u1', id: 'rsi', params: { period: 14 }, color: '#a78bfa', visible: true }],
      drawings: [{ id: 'd1', tool: 'horizontal', points: [{ time: 1700000000, price: 120.5 }], color: '#f59e0b', lineWidth: 2, lineStyle: 'dashed', label: 'Support' }],
    });
    assert.ok(hash.startsWith('#ws='));
    const decoded = decodeWorkspaceShareHash(hash);
    assert.ok(decoded);
    assert.equal(decoded.symbol, 'NVDA');
    assert.equal(decoded.range, '2y');
    assert.equal(decoded.chartType, 'heikin-ashi');
    assert.equal(decoded.priceScaleMode, 'log');
    assert.equal(decoded.compareSymbol, 'SPY');
    assert.equal(decoded.showEvents, false);
    assert.equal(decoded.indicators.length, 1);
    assert.equal(decoded.drawings[0].label, 'Support');
    assert.equal(decodeWorkspaceShareHash('#ws=NOT_VALID_BASE64!!!'), null);

    const { evaluateAlertsForSymbol } = await loadTsModule('src/utils/alerts.ts');
    const alerts = [
      { id: 'a1', symbol: 'AAPL', kind: 'price-above', threshold: 200, active: true, triggeredAt: null, createdAt: 1 },
      { id: 'a2', symbol: 'AAPL', kind: 'price-below', threshold: 150, active: true, triggeredAt: null, createdAt: 2 },
      { id: 'a3', symbol: 'AAPL', kind: 'rsi-below', threshold: 30, active: true, triggeredAt: null, createdAt: 3 },
    ];
    const evalRes = evaluateAlertsForSymbol(alerts, 205, 28, 9999);
    assert.equal(evalRes.triggered.length, 2);
    assert.equal(evalRes.updated[0].active, false);
    assert.equal(evalRes.updated[0].triggeredAt, 9999);
    assert.equal(evalRes.updated[1].active, true);
    assert.equal(evalRes.updated[2].active, false);
  });

  test('resampleBarsToMonthly, detectDivergences, computeSqueezeReadiness, detectConfluenceZones', async () => {
    const {
      resampleBarsToMonthly,
      detectDivergences,
      computeSqueezeReadiness,
      detectConfluenceZones,
    } = await loadTsModule('src/ta/analysis.ts');

    // Monthly resampling across 24 months (~520 daily bars)
    const daily = [];
    const base = Date.UTC(2025, 0, 1) / 1000;
    for (let i = 0; i < 620; i++) {
      const c = 100 + Math.sin(i / 10) * 5 + i * 0.05;
      daily.push({
        time: base + i * 86400,
        open: c - 0.5,
        high: c + 1,
        low: c - 1,
        close: c,
        volume: 1_000_000,
      });
    }
    const monthly = resampleBarsToMonthly(daily);
    assert.ok(monthly.length >= 20, `Expected >=20 monthly bars, got ${monthly.length}`);

    // Low-volatility squeeze dataset (flat narrow band at end)
    const sqBars = [];
    for (let i = 0; i < 60; i++) {
      const vol = i < 30 ? 4 : 0.25;
      const c = 100 + (i % 2 === 0 ? vol * 0.5 : -vol * 0.5);
      sqBars.push({
        time: base + i * 86400,
        open: c,
        high: c + vol * 0.5,
        low: c - vol * 0.5,
        close: c,
        volume: 500_000,
      });
    }
    const sq = computeSqueezeReadiness(sqBars, [
      { price: 105, type: 'resistance', touches: 3, strength: 3 },
      { price: 95, type: 'support', touches: 3, strength: 3 },
    ]);
    assert.ok(sq);
    assert.ok(sq.bandWidthPercentile != null && sq.bandWidthPercentile <= 35);
    assert.ok(sq.distToResPct != null && sq.distToResPct > 0);
    assert.ok(sq.distToSupPct != null && sq.distToSupPct > 0);

    // Confluence zone clustering
    const zones = detectConfluenceZones({
      currentPrice: 100,
      srLevels: [{ price: 110.2, type: 'resistance', touches: 4, strength: 4 }],
      pivots: {
        method: 'standard',
        pivot: 100.5,
        resistances: [{ label: 'R1', value: 110.8 }],
        supports: [{ label: 'S1', value: 90 }],
      },
      volumeProfile: null,
      bars: sqBars,
      analystAvgTarget: 111.0,
    });
    assert.ok(zones.length >= 1);
    assert.ok(zones[0].sources.length >= 2);

    // Synthetic regular bullish divergence on RSI (two sharp lower lows with weaker selloff)
    const divBars = [];
    const prices = [
      120,119,118,117,116,115,114,113,112,111,
      110,108,106,104,102,100,98,96,94,92,
      90,93,96,99,102,104,105,104,102,100,
      98,96,95,94,93,91.5,90.5,89.8,89.2,88.8,
      91,93,95,97,99,101,103,105,106,107,
    ];
    for (let i = 0; i < prices.length; i++) {
      const p = prices[i];
      divBars.push({
        time: base + i * 86400,
        open: p + 0.3,
        high: p + 1.2,
        low: p - 1.2,
        close: p,
        volume: 1_000_000 + (i < 25 ? 500_000 : -200_000),
      });
    }
    const divs = detectDivergences(divBars);
    assert.ok(Array.isArray(divs));
    assert.ok(divs.some((d) => d.direction === 'bullish'), `Expected bullish divergence in ${JSON.stringify(divs)}`);
  });
});
