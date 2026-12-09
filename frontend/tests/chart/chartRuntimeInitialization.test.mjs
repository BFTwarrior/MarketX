import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as lightweightCharts from 'lightweight-charts';

const nodeRequire = createRequire(import.meta.url);

function sourceFor(file) {
  let source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const mutant = process.env.MARKETLENS_RUNTIME_MUTANT;
  const replacements = {
    'missing-ready-dependency': ['usePriceChartCandles.ts', '  }, [\n    ready,', '  }, ['],
    'missing-ready-guard': ['usePriceChartCandles.ts', 'if (!cs || !ready) return;', 'if (!cs) return;'],
    'missing-ready-prop': ['PriceChart.tsx', 'usePriceChartCandles(rt, {\n    ready,', 'usePriceChartCandles(rt, {'],
  };
  const replacement = replacements[mutant];
  if (mutant && !replacement) throw new Error(`Unknown mutant ${mutant}`);
  if (replacement && file.endsWith(replacement[0])) {
    assert.equal(source.split(replacement[1]).length - 1, 1, 'mutant must match exactly once');
    source = source.replace(replacement[1], replacement[2]);
  }
  return source;
}

// Execute the actual TS hook and its actual local helpers. Only React's effect
// scheduling and the chart/RAF platform boundaries are substituted. No test
// renderer or DOM dependency is added to the application.
function fixture() {
  let previousDeps;
  let pendingEffect;
  const cache = new Map();
  const frames = new Map();
  let frameId = 0;
  const react = {
    useLayoutEffect(effect, deps) {
      if (!previousDeps || deps.some((value, i) => !Object.is(value, previousDeps[i]))) {
        pendingEffect = effect;
        previousDeps = deps;
      }
    },
  };
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const loadedModule = { exports: {} };
    cache.set(file, loadedModule);
    const code = ts.transpileModule(sourceFor(file), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      fileName: file,
    }).outputText;
    function requireSource(id) {
      if (id === 'react') return react;
      if (id === 'lightweight-charts') return lightweightCharts;
      if (!id.startsWith('.') && !id.startsWith('@/')) return nodeRequire(id);
      const base = id.startsWith('@/') ? resolve('src', id.slice(2)) : resolve(dirname(file), id);
      const target = [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')]
        .find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
      if (!target) throw new Error(`Unresolved source dependency ${id} from ${file}`);
      return load(target);
    }
    runInNewContext(code, {
      module: loadedModule, exports: loadedModule.exports, require: requireSource, process, console,
      performance, Date, Map, Set, structuredClone,
      requestAnimationFrame: (callback) => { frames.set(++frameId, callback); return frameId; },
      cancelAnimationFrame: (id) => frames.delete(id),
    }, { filename: file });
    return loadedModule.exports;
  }
  const { usePriceChartCandles: runCandleEffect } = load(resolve('src/components/chart/runtime/usePriceChartCandles.ts'));
  const ref = (current) => ({ current });
  const rt = Object.fromEntries([
    ['candleSeries', null], ['chart', null], ['viewport', null],
    ['appliedMarketSeriesKey', null], ['autoFitRaf', null], ['candleAnimationRaf', null],
    ['candleByTime', new Map()], ['fitted', false], ['historyPrependViewportRaf', null],
    ['initializedReplaySession', null], ['lastAutoFitLength', 0],
    ['pendingMarketViewportReset', true], ['prevCandles', []], ['prevTheme', ''],
    ['renderedCandleCount', 0], ['renderedLatestCandle', null], ['replayViewportInitRaf', null],
    ['activeMarketSeriesKey', 'TEST:1m'], ['activeReplaySession', null], ['candles', []],
  ].map(([key, value]) => [key, ref(value)]));
  const writes = [];
  const resets = [];
  const whitespace = [];
  const deps = {
    ready: false, candles: [], replayActive: false, replayPlaying: false,
    replaySessionId: null, replaySpeed: 1, scheduleVersionBump: () => {},
    marketSeriesKey: 'TEST:1m', symbol: 'TEST', theme: 'light', timeframe: '1m',
    writeTimeScaleWhitespace: (source) => whitespace.push(source),
  };
  return {
    rt, deps, writes, resets, whitespace,
    createSeries() {
      rt.candleSeries.current = {
        setData: (data) => writes.push(['setData', data]),
        update: (data) => writes.push(['update', data]),
        applyOptions() {},
      };
      rt.chart.current = { timeScale: () => ({ getVisibleLogicalRange: () => null }) };
      rt.viewport.current = {
        reset: (...args) => resets.push(args),
        snapshot: () => ({ revision: 0, programmaticWrites: 0 }),
        resetIfRevision: (...args) => resets.push(args),
      };
    },
    render(patch = {}) {
      Object.assign(deps, patch);
      rt.candles.current = deps.candles;
      runCandleEffect(rt, deps);
      const effect = pendingEffect;
      pendingEffect = null;
      effect?.();
      const queued = [...frames.entries()];
      for (const [id, callback] of queued) {
        frames.delete(id);
        callback(100);
      }
    },
  };
}

const candles = Array.from({ length: 30 }, (_, i) => ({
  time: 1700000000 + i * 60, open: 100 + i, high: 102 + i,
  low: 99 + i, close: 101 + i, volume: 10,
}));

test('cached candles initialize when the chart becomes ready without a new tick', () => {
  const f = fixture();
  f.render({ candles }); // Layout effects precede passive chart creation.
  assert.equal(f.writes.length, 0);
  f.createSeries();
  f.render({ ready: true }); // The candle array identity did not change.
  assert.equal(f.writes.length, 1, 'ready must trigger the deferred first candle write');
  assert.equal(f.writes[0][1].length, 30);
  assert.equal(f.rt.renderedLatestCandle.current, candles.at(-1));
  assert.equal(f.rt.renderedCandleCount.current, 30);
  assert.equal(f.resets.length, 1, 'first ready write must initialize the viewport');
  assert.equal(f.whitespace.length, 1);
  f.render();
  assert.equal(f.writes.length, 1, 'ordinary rerenders must not rewrite candles');
});

test('an empty ready chart accepts its first snapshot and subsequent live updates', () => {
  const f = fixture();
  f.render();
  f.createSeries();
  f.render({ ready: true });
  assert.equal(f.rt.appliedMarketSeriesKey.current, 'TEST:1m', 'ready initializes even an empty series');
  f.render({ candles });
  assert.equal(f.rt.renderedLatestCandle.current, candles.at(-1));
  const next = [...candles.slice(0, -1), { ...candles.at(-1), close: 130 }];
  f.render({ candles: next });
  assert.equal(f.rt.renderedLatestCandle.current.close, 130);
  assert.equal(f.writes.at(-1)[0], 'update');
  assert.equal(f.resets.length, 1, 'a forming tick must preserve the viewport');
});

test('a not-ready runtime never writes through an allocated but retiring series', () => {
  const f = fixture();
  f.createSeries();
  f.render({ candles, ready: false });
  assert.equal(f.writes.length, 0);
  assert.equal(f.rt.renderedLatestCandle.current, null);
});

test('the PriceChart assembly passes its readiness state into the candle hook', () => {
  const file = resolve('src/components/chart/PriceChart.tsx');
  const ast = ts.createSourceFile(file, sourceFor(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const calls = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'usePriceChartCandles') calls.push(node);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(calls.length, 1);
  const options = calls[0].arguments[1];
  assert.ok(ts.isObjectLiteralExpression(options));
  assert.ok(options.properties.some((prop) => prop.getText(ast) === 'ready'),
    'the real component must pass ready, not merely the unit fixture');
});
