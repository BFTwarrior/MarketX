import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { publicExchangeProxy } from "./vite.publicExchangeProxy.ts";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig(({ mode }) => {
  const publicEnvironment = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_");
  const configuredApiBase = publicEnvironment.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";
  const useViteOriginForApi =
    publicEnvironment.NEXT_PUBLIC_DEV_API_PROXY ??
    (mode === "development" && !configuredApiBase ? "true" : "false");

  const agentCache = process.env.MARKETX_VITE_CACHE_DIR;

  const localEntry = "local-preview/main.tsx";
  const useLocalEntry =
    mode === "development" &&
    Boolean(process.env.MARKETX_VITE_SESSION) &&
    existsSync(new URL("./src/" + localEntry, import.meta.url));

  return {
    cacheDir: mode === "development" && agentCache && isAbsolute(agentCache) ? agentCache : undefined,
    plugins: [
      react(),
      publicExchangeProxy(),
      useLocalEntry && {
        name: "local-preview-entry",
        apply: "serve",
        transformIndexHtml: {
          order: "pre",
          handler: (html) => html.replace('src="/src/main.tsx"', 'src="/src/' + localEntry + '"'),
        },
      },
    ],
    resolve: {
      alias: { "@": sourceDirectory },
    },
    ...(mode === "test"
      ? {}
      : {
          define: {
            "process.env": JSON.stringify({
              ...publicEnvironment,
              NEXT_PUBLIC_DEV_API_PROXY: useViteOriginForApi,
              NODE_ENV: mode,
            }),
          },
        }),
    server: {
      host: "127.0.0.1",
      port: 1420,
      strictPort: true,
    },
    test: {
      include: ["src/**/*.test.{ts,tsx}"],
      environment: "jsdom",
      clearMocks: true,
      restoreMocks: true,
    },
  };
});
