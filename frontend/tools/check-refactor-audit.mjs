import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const output = resolve('../../../文档/TypeScript配置修复-20261018');
mkdirSync(output, { recursive: true });
const npmCli = resolve(process.execPath, '../node_modules/npm/bin/npm-cli.js');
function run(name, args, { env, expectedFailure = false } = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, ...env },
    maxBuffer: 24 * 1024 * 1024,
  });
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  writeFileSync(resolve(output, `${name}.log`), text);
  if (result.error || result.signal || result.status === null) throw result.error ?? new Error(`${name} terminated`);
  if (!expectedFailure) assert.equal(result.status, 0, `${name} failed; see ${output}`);
  return { status: result.status, text };
}

run('final-build', [npmCli, 'run', 'test:build']);
const testFiles = readdirSync('.test-build/tests', { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) => readdirSync(`.test-build/tests/${entry.name}`)
    .filter((name) => name.endsWith('.test.js'))
    .map((name) => `.test-build/tests/${entry.name}/${name}`));
assert.ok(testFiles.length > 100, 'test discovery unexpectedly empty or incomplete');
const suite = run('final-tests', ['--require', './.test-build/tests/shims/ky.js', '--test',
  '--test-reporter=tap', ...testFiles, 'tests/chart/chartRuntimeInitialization.test.mjs',
  'tests/ui/playwrightPortGuard.test.mjs']);
function requireSuccessfulSuite(result) {
  const failures = [...result.text.matchAll(/^not ok \d+ - (.+)$/gm)].map((match) => match[1].trim());
  assert.deepEqual(failures, []);
  assert.equal(result.status, 0);
  assert.match(result.text, /# fail 0\r?\n/);
}
// No baseline allowance: every failure, including the old one, is rejected.
const extraFailure = { status: 1, text: `${suite.text}\nnot ok 9999 - unexpected regression\n` };
const checkControl = (gate) => assert.throws(() => gate(extraFailure));
checkControl(requireSuccessfulSuite);
assert.throws(() => checkControl(() => {}), /Missing expected exception/);
requireSuccessfulSuite(suite);

run('final-runtime', ['--test', 'tests/chart/chartRuntimeInitialization.test.mjs']);
for (const mutant of ['missing-ready-dependency', 'missing-ready-guard', 'missing-ready-prop']) {
  const result = run(`mutant-${mutant}`, ['--test', 'tests/chart/chartRuntimeInitialization.test.mjs'], {
    env: { MARKETLENS_RUNTIME_MUTANT: mutant }, expectedFailure: true,
  });
  assert.equal(result.status, 1, `${mutant} survived`);
  assert.match(result.text, /AssertionError/);
  assert.doesNotMatch(result.text, /mutant must match exactly once|Unresolved source dependency/);
  console.log(`KILLED ${mutant}`);
}
run('final-typecheck', [npmCli, 'run', 'typecheck']);
run('final-test-types-ts7', ['node_modules/@typescript/native/bin/tsc', '-p', 'tsconfig.test.json', '--noEmit']);
run('final-tools-build', [npmCli, 'run', 'tools:build']);
run('final-toolchain-mutants', ['tools/check-toolchain-config.mjs']);
run('final-lint', ['node_modules/eslint/bin/eslint.js', '--max-warnings=0',
  'src/components/chart/PriceChart.tsx', 'src/components/chart/runtime/usePriceChartCandles.ts',
  'tests/chart/chartRuntimeInitialization.test.mjs', 'tests/trade/managedMt5DialogContract.test.ts',
  'tools/check-refactor-audit.mjs', 'tools/check-toolchain-config.mjs',
  'src/services/api/client.ts', 'src/components/chart/drawing/data/volumeProfileHistory.ts',
  'tests/architecture/frameworkToolchainUpgrade.test.ts', 'tests/alerts/alertsApi.test.ts',
  'tests/chart/chartVisualProfile.test.ts', 'tests/trade/journalApi.test.ts',
  'tests/trade/simTradingApi.test.ts', 'tests/ui/apiClientSessionRecovery.test.ts']);
const paths = ['src/components/chart/PriceChart.tsx', 'src/components/chart/runtime/usePriceChartCandles.ts',
  'tests/chart/chartRuntimeInitialization.test.mjs', 'tests/trade/managedMt5DialogContract.test.ts',
  'tsconfig.test.json', 'tools/check-refactor-audit.mjs', 'tools/check-toolchain-config.mjs',
  'src/services/api/client.ts', 'src/components/chart/drawing/data/volumeProfileHistory.ts',
  'tests/architecture/frameworkToolchainUpgrade.test.ts', 'tests/alerts/alertsApi.test.ts',
  'tests/chart/chartVisualProfile.test.ts', 'tests/trade/journalApi.test.ts',
  'tests/trade/simTradingApi.test.ts', 'tests/ui/apiClientSessionRecovery.test.ts'];
writeFileSync(resolve(output, 'source-hashes.json'), JSON.stringify(Object.fromEntries(paths.map((path) =>
  [path, createHash('sha256').update(readFileSync(path)).digest('hex')])), null, 2));
console.log(suite.text.slice(suite.text.lastIndexOf('1..')));
console.log('PASS: all tests passed; no failure exemptions.');
console.log(`Logs: ${output}`);
