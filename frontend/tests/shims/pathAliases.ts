/**
 * CommonJS resolver shim for the `@/` TypeScript path alias.
 *
 * `tsc` rewrites no import specifiers at emit time, so compiled test
 * dependencies still call `require("@/types")`. The Next.js bundler understands
 * the alias; a plain `node --test` process does not. Preloading this module maps
 * every `@/x` request onto the compiled `.test-build/src/x` output and leaves
 * relative imports, `node:` builtins, and third-party packages untouched.
 *
 * Used by the `test:market-data` script, mirroring the `--require` shim
 * approach `test:trade` already uses for `ky`.
 */
import Module from "node:module";
import path from "node:path";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;

const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const buildRoot = path.resolve(__dirname, "..", "..");
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);

moduleLoader._resolveFilename = (request, parent, isMain, options) => {
  if (request.startsWith("@/")) {
    return originalResolveFilename(
      path.join(buildRoot, "src", request.slice(2)),
      parent,
      isMain,
      options,
    );
  }
  return originalResolveFilename(request, parent, isMain, options);
};
