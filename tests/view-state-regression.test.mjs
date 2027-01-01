import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');

async function loadTsModule(relPath) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulseta-vh-'));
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
    try {
      fs.rmSync(outDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}

const makePattern = (i, name = 'Hammer') => ({
  time: 1700000000 + i * 86400,
  name,
  shortName: name.slice(0, 3).toUpperCase(),
  direction: 'bullish',
  reliability: 2,
});

const makeDiv = (id, startIdx, endIdx) => ({
  id,
  indicator: 'RSI',
  kind: 'regular',
  direction: 'bullish',
  startTime: 1700000000 + startIdx * 86400,
  endTime: 1700000000 + endIdx * 86400,
  startPrice: 100,
  endPrice: 95,
  startOsc: 28,
  endOsc: 35,
  summary: 'Bullish divergence',
});

describe('State-Preserving Signal Inspection & View History', () => {
  test('enterSignalInspection preserves initial snapshot across consecutive clicks on same dataset', async () => {
    const { enterSignalInspection } = await loadTsModule('src/utils/viewHistory.ts');
    const snap1 = {
      datasetKey: 'AAPL|1y|1d|1',
      logicalRange: { from: 40, to: 160 },
      fromMobileTab: 'signals',
      fromTabletDrawerOpen: true,
      fromDrawerTab: 'signals',
      signalsScrollTop: 320,
    };
    const t1 = { kind: 'pattern', id: 'pat_1', label: 'Hammer', direction: 'bullish', time: 1700000100 };
    const state1 = enterSignalInspection(null, snap1, t1);
    assert.deepEqual(state1.snapshot, snap1);
    assert.equal(state1.target.id, 'pat_1');

    // Clicking a 2nd signal on the same dataset keeps the ORIGINAL snapshot
    const snap2 = {
      datasetKey: 'AAPL|1y|1d|1',
      logicalRange: { from: 10, to: 55 },
      fromMobileTab: 'chart',
      fromTabletDrawerOpen: false,
      fromDrawerTab: 'signals',
      signalsScrollTop: 0,
    };
    const t2 = { kind: 'divergence', id: 'div_1', label: 'RSI Bull Div', direction: 'bullish', time: 1700000500 };
    const state2 = enterSignalInspection(state1, snap2, t2);
    assert.deepEqual(state2.snapshot, snap1);
    assert.equal(state2.target.id, 'div_1');

    // Switching dataset replaces the snapshot
    const snap3 = { ...snap2, datasetKey: 'MSFT|1y|1d|2', logicalRange: { from: 5, to: 120 }, signalsScrollTop: 80 };
    const state3 = enterSignalInspection(state2, snap3, t1);
    assert.deepEqual(state3.snapshot, snap3);
  });

  test('resolveVisiblePatterns shows only clicked pattern when global toggle is OFF', async () => {
    const { resolveVisiblePatterns, addPinnedPattern, removePinnedPattern, patternKey } =
      await loadTsModule('src/utils/viewHistory.ts');
    const patterns = Array.from({ length: 45 }, (_, i) => makePattern(i, `P${i}`));
    const oldPat = patterns[0];
    const secondPat = patterns[2];
    const recentPat = patterns[44];

    assert.deepEqual(resolveVisiblePatterns(patterns, false, [], null), []);
    assert.deepEqual(resolveVisiblePatterns(patterns, false, [], oldPat), [oldPat]);

    // Pinning patterns is additive & deduplicated
    let pinned = addPinnedPattern([], oldPat);
    pinned = addPinnedPattern(pinned, oldPat);
    assert.equal(pinned.length, 1);
    assert.deepEqual(resolveVisiblePatterns(patterns, false, pinned, secondPat), [oldPat, secondPat]);
    pinned = removePinnedPattern(pinned, patternKey(oldPat));
    assert.equal(pinned.length, 0);

    // When showPatterns is ON, last 40 are shown; inspecting an older pattern appends it without dupes
    const onWithOld = resolveVisiblePatterns(patterns, true, [], oldPat);
    assert.equal(onWithOld.length, 41);
    assert.equal(onWithOld[onWithOld.length - 1].name, 'P0');

    const onWithRecent = resolveVisiblePatterns(patterns, true, [], recentPat);
    assert.equal(onWithRecent.length, 40);
  });

  test('resolveVisibleDivergences supports additive pinning, inspection, Back, and removal', async () => {
    const { resolveVisibleDivergences, addPinnedDivergence, removePinnedDivergence } =
      await loadTsModule('src/utils/viewHistory.ts');
    const d1 = makeDiv('d1', 10, 25);
    const d2 = makeDiv('d2', 40, 60);
    const divs = [d1, d2];

    assert.equal(resolveVisibleDivergences(divs, false, [], null), undefined);
    assert.deepEqual(resolveVisibleDivergences(divs, false, [], d1), [d1]);

    // Keep #1 -> inspect #2 -> both visible while inspecting
    let pinned = addPinnedDivergence([], d1);
    pinned = addPinnedDivergence(pinned, d1); // dedupe
    assert.equal(pinned.length, 1);
    assert.deepEqual(resolveVisibleDivergences(divs, false, pinned, d2), [d1, d2]);

    // Back from #2 -> only #1 remains
    assert.deepEqual(resolveVisibleDivergences(divs, false, pinned, null), [d1]);

    // Keep #2 -> both remain
    pinned = addPinnedDivergence(pinned, d2);
    assert.deepEqual(resolveVisibleDivergences(divs, false, pinned, null), [d1, d2]);

    // Remove #1 individually -> only #2 remains
    pinned = removePinnedDivergence(pinned, 'd1');
    assert.deepEqual(resolveVisibleDivergences(divs, false, pinned, null), [d2]);

    // Global Plot ON returns full list
    assert.equal(resolveVisibleDivergences(divs, true, pinned, null), divs);
  });

  test('computeFocusLogicalRange centers single patterns and frames divergence ranges', async () => {
    const { computeFocusLogicalRange } = await loadTsModule('src/utils/viewHistory.ts');
    const bars = Array.from({ length: 200 }, (_, i) => ({ time: 1700000000 + i * 86400 }));

    // Single pattern — desktop span 45, mobile span 32
    const desktopPat = computeFocusLogicalRange(bars, { time: bars[100].time }, false);
    assert.deepEqual(desktopPat, { from: 77.5, to: 122.5 });
    const mobilePat = computeFocusLogicalRange(bars, { time: bars[100].time }, true);
    assert.deepEqual(mobilePat, { from: 84, to: 116 });

    // Clamped near start
    const startPat = computeFocusLogicalRange(bars, { time: bars[3].time }, false);
    assert.equal(startPat.from, 0);

    // Divergence frames startTime..endTime with padding
    const divRange = computeFocusLogicalRange(
      bars,
      { startTime: bars[60].time, time: bars[90].time },
      false,
    );
    assert.ok(divRange.from < 60 && divRange.to > 90);
    assert.equal(divRange.from, 46);
    assert.equal(divRange.to, 104);

    // Empty bars returns null
    assert.equal(computeFocusLogicalRange([], { time: 1700000000 }, false), null);
  });

  test('view history stack deduplicates, caps at 10, pops by dataset, and shifts on prepend', async () => {
    const { pushViewHistory, popViewHistory, shiftViewHistory, shiftLogicalRange } =
      await loadTsModule('src/utils/viewHistory.ts');
    const dk = 'NVDA|1y|1d|1';

    let stack = [];
    // Invalid range ignored
    stack = pushViewHistory(stack, { datasetKey: dk, range: { from: 10, to: 10 }, label: 'bad' });
    assert.equal(stack.length, 0);

    // Push + deduplicate near-identical top
    stack = pushViewHistory(stack, { datasetKey: dk, range: { from: 10, to: 50 }, label: 'v1' });
    stack = pushViewHistory(stack, { datasetKey: dk, range: { from: 10.2, to: 50.3 }, label: 'dup' });
    assert.equal(stack.length, 1);

    // Push 12 distinct entries -> capped at 10
    for (let i = 1; i <= 12; i++) {
      stack = pushViewHistory(stack, { datasetKey: dk, range: { from: i * 5, to: i * 5 + 40 }, label: `v${i}` });
    }
    assert.equal(stack.length, 10);
    assert.equal(stack[stack.length - 1].label, 'v12');

    // Shift matching dataset only
    stack = pushViewHistory(stack, { datasetKey: 'OTHER|1y|1d|2', range: { from: 1, to: 20 }, label: 'other' });
    const shifted = shiftViewHistory(stack, dk, 15);
    const nvdaEntry = shifted.find((e) => e.datasetKey === dk && e.label === 'v12');
    const otherEntry = shifted.find((e) => e.datasetKey === 'OTHER|1y|1d|2');
    assert.deepEqual(nvdaEntry.range, { from: 75, to: 115 });
    assert.deepEqual(otherEntry.range, { from: 1, to: 20 });

    assert.deepEqual(shiftLogicalRange({ from: 20, to: 80 }, 12), { from: 32, to: 92 });
    assert.equal(shiftLogicalRange(null, 12), null);

    // Pop ignores other dataset entries
    const { entry, nextStack } = popViewHistory(shifted, dk);
    assert.equal(entry.label, 'v12');
    assert.ok(nextStack.every((e) => e.datasetKey === dk));
  });

  test('computeTabHistoryAction maintains shallow 0-1-2 browser history depth', async () => {
    const { computeTabHistoryAction } = await loadTsModule('src/utils/viewHistory.ts');
    assert.deepEqual(computeTabHistoryAction(0, 'chart', 'chart'), { type: 'none' });
    assert.deepEqual(computeTabHistoryAction(0, 'chart', 'signals'), {
      type: 'push',
      state: { pulsetaNav: 'tab', tab: 'signals', depth: 1 },
    });
    assert.deepEqual(computeTabHistoryAction(1, 'signals', 'stats'), {
      type: 'replace',
      state: { pulsetaNav: 'tab', tab: 'stats', depth: 1 },
    });
    assert.deepEqual(computeTabHistoryAction(1, 'signals', 'chart'), { type: 'pop', steps: 1 });
    assert.deepEqual(computeTabHistoryAction(2, 'signals', 'chart'), { type: 'pop', steps: 2 });
    assert.deepEqual(computeTabHistoryAction(2, 'chart', 'stats'), { type: 'pop', steps: 1 });
  });
});
