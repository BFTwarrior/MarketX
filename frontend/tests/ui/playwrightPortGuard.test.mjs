import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { createServer as createViteServer } from "vite";
import { fileURLToPath } from "node:url";

const frontendRoot = fileURLToPath(new URL("../../", import.meta.url));
const viteConfigPath = fileURLToPath(new URL("../../vite.config.ts", import.meta.url));

function createProjectViteServer(serverOptions = {}) {
  return createViteServer({
    configFile: viteConfigPath,
    root: frontendRoot,
    logLevel: "silent",
    server: serverOptions,
  });
}

test("project Vite binds an available port and keeps its configured port strict", async () => {
  const configuredServer = await createProjectViteServer();
  try {
    assert.equal(configuredServer.config.server.port, 1420);
    assert.equal(configuredServer.config.server.strictPort, true);
  } finally {
    await configuredServer.close();
  }

  const availableServer = await createProjectViteServer({
    host: "127.0.0.1",
    port: 0,
    strictPort: true,
  });
  try {
    await availableServer.listen();
    const address = availableServer.httpServer.address();
    assert.ok(address && typeof address === "object");
    assert.ok(address.port > 0);
  } finally {
    await availableServer.close();
  }
});

test("only a managed development server can select an installed local preview", async () => {
  const original = process.env.MARKETX_VITE_SESSION;
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const installed = existsSync(new URL("../../src/local-preview/main.tsx", import.meta.url));
  try {
    for (const managed of [false, true]) {
      if (managed) process.env.MARKETX_VITE_SESSION = "1".repeat(32);
      else delete process.env.MARKETX_VITE_SESSION;
      const server = await createProjectViteServer({ middlewareMode: true, watch: null, hmr: false });
      try {
        const result = await server.transformIndexHtml("/", html);
        const entry = managed && installed ? "/src/local-preview/main.tsx" : "/src/main.tsx";
        assert.ok(result.includes('src="' + entry + '"'));
      } finally {
        await server.close();
      }
    }
  } finally {
    if (original === undefined) delete process.env.MARKETX_VITE_SESSION;
    else process.env.MARKETX_VITE_SESSION = original;
  }
});
