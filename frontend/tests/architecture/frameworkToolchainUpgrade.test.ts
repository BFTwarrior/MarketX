import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

type PackageManifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function readManifest(): PackageManifest {
  return JSON.parse(readSource("package.json")) as PackageManifest;
}

test("frontend manifest pins the approved Vite, Tailwind, and TypeScript toolchain", () => {
  const manifest = readManifest();

  assert.equal(manifest.dependencies?.next, undefined);
  assert.equal(manifest.devDependencies?.["@playwright/test"], "1.61.1");
  assert.equal(manifest.devDependencies?.vite, "8.4.2");
  assert.equal(manifest.devDependencies?.["@vitejs/plugin-react"], "6.3.1");
  assert.equal(manifest.devDependencies?.tailwindcss, "4.3.3");
  assert.equal(manifest.devDependencies?.["@tailwindcss/postcss"], "4.3.3");
  assert.equal(manifest.devDependencies?.typescript, "7.0.2");
  assert.equal(manifest.devDependencies?.["@typescript/typescript6"], "6.0.2");
  assert.equal(manifest.devDependencies?.autoprefixer, undefined);
});

test("frontend config uses Tailwind v4 and checks types before the Vite build", () => {
  const postcss = readSource("postcss.config.mjs");
  const globals = readSource("src/app/globals.css");
  const vite = readSource("vite.config.ts");

  assert.match(postcss, /["']@tailwindcss\/postcss["']\s*:/);
  assert.doesNotMatch(postcss, /\btailwindcss\s*:/);
  assert.doesNotMatch(postcss, /\bautoprefixer\s*:/);
  assert.match(globals, /@theme\s*\{/);
  for (const token of [
    "terminal-bg",
    "terminal-panel",
    "terminal-border",
    "ink",
    "brand",
    "bull",
    "bear",
    "bos",
    "choch",
    "fvg",
    "ob",
    "liquidity",
  ]) {
    assert.match(globals, new RegExp(`--color-${token}:`));
  }
  assert.equal(existsSync(resolve(process.cwd(), "tailwind.config.ts")), false);
  assert.match(globals, /@import\s+["']tailwindcss["'];/);
  assert.doesNotMatch(globals, /@tailwind\s+(base|components|utilities)/);
  assert.match(vite, /plugins:\s*\[\s*react\(\)\s*[,\]]/);
  const { scripts } = JSON.parse(readSource("package.json"));
  assert.equal(scripts.build, "npm run typecheck && vite build");
  assert.equal(scripts.typecheck, "npm run typecheck:app && npm run typecheck:tests");
  assert.equal(scripts["typecheck:app"], "node ./node_modules/typescript/bin/tsc --noEmit");
  assert.equal(scripts["typecheck:tests"], "node ./node_modules/typescript/bin/tsc -p tests/tsconfig.json --noEmit");
  const app = JSON.parse(readSource("tsconfig.json"));
  const tests = JSON.parse(readSource("tests/tsconfig.json"));
  assert.ok(app.include.includes("src/**/*.tsx"));
  assert.ok(app.include.includes("src/**/*.ts"));
  assert.equal(tests.extends, "../tsconfig.json");
  assert.deepEqual(tests.exclude, []);
  for (const glob of [
    "**/*.test.ts", "../src/**/*.test.ts", "../src/**/*.test.tsx",
    "browser/**/*.ts", "api/**/*.ts", "../src/components/chart/chartInteractionTestHarness.ts",
  ]) {
    assert.ok(tests.include.includes(glob), glob);
  }
});

test("both TypeScript entry points stay installed and separately addressable", () => {
  const api = JSON.parse(
    readSource("node_modules/@typescript/typescript6/package.json"),
  ) as { name?: string; bin?: Record<string, string> };
  const native = JSON.parse(
    readSource("node_modules/typescript/package.json"),
  ) as { name?: string; version?: string; bin?: Record<string, string> };

  // The API package must expose the JavaScript compiler API used by the source-level tests.
  assert.equal(api.name, "@typescript/typescript6");
  assert.equal(
    existsSync(resolve(process.cwd(), "node_modules/@typescript/typescript6/lib/typescript.js")),
    true,
  );
  // The TypeScript 7 native compiler owns the `tsc` binary the scripts call.
  assert.equal(native.name, "typescript");
  assert.equal(native.version, "7.0.2");
  assert.equal(native.bin?.tsc, "./bin/tsc");
  assert.equal(api.bin?.tsc, undefined);
});

test("no tsconfig reintroduces options TypeScript 7 removed", () => {
  const configs = readdirSync(".").filter((file) => /^tsconfig(?:\..+)?\.json$/.test(file));
  assert.ok(configs.includes("tsconfig.json"));
  for (const file of configs) {
    const config = readSource(file);
    assert.doesNotMatch(config, /"baseUrl"/, `${file} still sets baseUrl`);
    assert.doesNotMatch(
      config,
      /"moduleResolution"\s*:\s*"(Node|node|node10)"/,
      `${file} still uses the removed node10 module resolution`,
    );
  }
});

test("Node runs the inherited tests through tsx without changing Vite resolution", () => {
  const { compilerOptions } = JSON.parse(readSource("tsconfig.json"));
  assert.equal(compilerOptions.module, "ESNext");
  assert.equal(compilerOptions.moduleResolution, "Bundler");
  assert.equal(compilerOptions.ignoreDeprecations, undefined);
  assert.equal(compilerOptions.strict, true);
  assert.equal(compilerOptions.noEmit, true);
  assert.equal(JSON.parse(readSource("tests/package.json")).type, "commonjs");
  const { scripts } = JSON.parse(readSource("package.json"));
  assert.match(scripts["test:inherited"], /^TSX_TSCONFIG_PATH=tests\/tsconfig\.json node --import tsx --test /);
});
