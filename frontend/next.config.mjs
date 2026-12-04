import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(frontendDir, "..");

function parseEnvValue(rawValue) {
  const value = rawValue.trim();
  const quote = value[0];
  const last = value[value.length - 1];
  if ((quote === `"` && last === `"`) || (quote === `'` && last === `'`)) {
    return value.slice(1, -1).replace(/\\n/g, "\n");
  }
  return value;
}

function loadRepoRootEnvIfMissing(fileName) {
  const filePath = path.join(repoRoot, fileName);
  if (!existsSync(filePath)) return;

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(trimmed);
    if (!match) continue;

    const [, key, rawValue] = match;
    if (process.env[key] == null || process.env[key] === "") {
      process.env[key] = parseEnvValue(rawValue);
    }
  }
}

// Monorepo fallback: when Next is run from frontend/, it does not read the
// repository root .env files. Load them only for missing keys so Vercel/project
// env vars and frontend/.env.local keep priority.
loadRepoRootEnvIfMissing(".env.local");
loadRepoRootEnvIfMissing(".env");

/**
 * Production builds write to their own directory so they cannot destroy a
 * running dev server.
 *
 * `npm run dev` and `npm run build` both used to own `.next/`. Dev keeps its
 * whole build under `.next/dev/` (turbopack cache, static chunks, manifests,
 * and a `lock` file the running server holds), while `next build` used to
 * rewrite the `.next/` root; running a build next to a live dev server wiped
 * that dev tree and left the server answering 500 until the process was killed
 * and `.next` deleted entirely.
 *
 * The split is resolved from the phase, so it holds even when a caller invokes
 * `next build` directly instead of going through `npm run build` — no manual
 * env var is required. `NEXT_BUILD_DIST_DIR` stays as an escape hatch and wins
 * when set, which `npm start` uses to serve the directory the build produced.
 * Dev never gets a build directory, so dev keeps the standard `.next`.
 *
 * Verified 2026-11-21 with a live dev server on :3000: `next build` exited 0,
 * production output landed in `.next-prod` (85 MB, own BUILD_ID), the dev
 * manifests kept identical md5 sums, `.next/dev/lock` kept its mtime, and the
 * dev server kept answering 200 throughout.
 *
 * Side effect worth knowing about: Next rewrites `tsconfig.json`'s `include`
 * during a build, appending `<distDir>/types/**\/*.ts` and
 * `<distDir>/dev/types/**\/*.ts` for whatever `distDir` resolves to. That means
 * `.next-prod/dev/types/**\/*.ts` appears in the committed tsconfig even though
 * no such directory exists — it is generated, not hand-written. Measured: a
 * clean `tsconfig.json` (md5 1715dc31…) became 5d3a1883… after one
 * `next build`, with no manual edit. Do not remove those entries; the next
 * build puts them back and the working tree goes dirty again.
 */
const buildDistDir = process.env.NEXT_BUILD_DIST_DIR?.trim();

/** @type {import('next').NextConfig} */
const nextConfig = (phase) => ({
  ...(phase === PHASE_PRODUCTION_BUILD || phase === PHASE_PRODUCTION_SERVER
    ? { distDir: buildDistDir || ".next-prod" }
    : buildDistDir
      ? { distDir: buildDistDir }
      : {}),
  // Charts manage their own imperative lifecycle; double-invoke in dev breaks them.
  reactStrictMode: false,
  // The local dev server binds to loopback while the browser may open either
  // localhost or 127.0.0.1. Allow both origins so Next dev chunks and HMR can
  // load during local initialization.
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // Build-time type checking runs through the TypeScript JS API, not the CLI.
  // Next resolves the CLI strictly as `typescript/bin/tsc`, and this project
  // installs `typescript` as the TypeScript 6 API-compatibility package (bin
  // `tsc6`) so ESLint/typescript-eslint keep a working compiler API; the
  // TypeScript 7 native compiler owns `tsc` under the `@typescript/native`
  // alias and checks the same project via `npm run typecheck`. Type errors are
  // never ignored here - `typescript.ignoreBuildErrors` stays unset.
  experimental: {
    useTypeScriptCli: false,
  },
  // Keep the framework dev badge from covering app controls on compact viewports.
  devIndicators: false,
  // Native Web Workers via `new Worker(new URL('./x.worker.ts', import.meta.url))`
  // are supported out of the box by the Next 15 / Turbopack + webpack pipeline.
  async headers() {
    return [
      {
        source: "/downloads/MarketLensExecutionEA.ex5",
        headers: [
          {
            key: "Content-Type",
            value: "application/octet-stream",
          },
          {
            key: "Content-Disposition",
            value: 'attachment; filename="MarketLensExecutionEA.ex5"',
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300, must-revalidate",
          },
        ],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=(), local-network=(self), loopback-network=(self), local-network-access=(self)",
          },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
});

export default nextConfig;
