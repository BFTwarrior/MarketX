import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const file = resolve('.test-build/tests/architecture/frameworkToolchainUpgrade.test.js');
const configPath = resolve('tsconfig.test.json');
const original = JSON.parse(fs.readFileSync(configPath, 'utf8'));

// Exercise the actual compiled architecture tests, changing only their file-IO
// boundary. No source/config file on disk is mutated, so restores cannot leak.
function execute(config) {
  const cases = [];
  const loadedModule = { exports: {} };
  runInNewContext(fs.readFileSync(file, 'utf8'), {
    exports: loadedModule.exports, module: loadedModule, process,
    require: (id) => {
      if (id === 'node:test') return (name, body) => cases.push({ name, body });
      if (id === 'node:fs') return {
        ...fs,
        readFileSync: (path, ...args) => resolve(path) === configPath
          ? JSON.stringify(config) : fs.readFileSync(path, ...args),
      };
      return require(id);
    },
  }, { filename: file });
  assert.equal(cases.length, 5, 'all architecture contracts must be discovered');
  const failures = [];
  for (const entry of cases) {
    try { entry.body(); } catch (error) {
      assert.ok(error instanceof assert.AssertionError, `${entry.name}: unexpected harness error`);
      failures.push(entry.name);
    }
  }
  return failures;
}
assert.deepEqual(execute(original), []);
const variants = [
  ['legacy-node-resolution', { moduleResolution: 'node' }],
  ['incompatible-commonjs-mode', { module: 'CommonJS' }],
  ['deprecation-suppression', { ignoreDeprecations: '6.0' }],
];
for (const [name, change] of variants) {
  const config = structuredClone(original);
  Object.assign(config.compilerOptions, change);
  const failures = execute(config);
  assert.ok(failures.length > 0, `${name} survived`);
  console.log(`KILLED ${name}: ${failures.join(', ')}`);
}
assert.deepEqual(execute(original), []);
console.log('PASS: original config passes before and after three real config mutations.');
