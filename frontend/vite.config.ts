import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { publicExchangeProxy } from "./vite.publicExchangeProxy.ts";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

// Restrict groups to static imports. A dialog or SDK reached only through
// import() must remain independently loadable even if it shares a directory.
function initialGroup(name: string, test: RegExp, priority: number) {
  return { name, test, tags: ["$initial" as const], priority };
}

const startupGroups = [
  initialGroup("react-runtime", /node_modules\/(?:react|react-dom|scheduler)\//, 10),
  initialGroup("chart-engine", /node_modules\/(?:lightweight-charts|fancy-canvas)\//, 9),
  initialGroup("dependencies", /node_modules\//, 8),
  initialGroup("locales", /src\/i18n\/locales\//, 7),
  initialGroup("drawing-tools", /src\/components\/chart\/drawing\/(?:tools|settings|coordinates)\//, 6),
  initialGroup("state", /src\/(?:store|services)\//, 5),
  initialGroup("drawing", /src\/components\/chart\/drawing\//, 4),
  initialGroup("chart", /src\/components\/chart\//, 3),
];

export default defineConfig(({ mode }) => {
  const publicEnvironment = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_");
  const agentCache = process.env.MARKETX_VITE_CACHE_DIR;

  const localEntry = "local-preview/main.tsx";
  const useLocalEntry =
    mode === "development" &&
    Boolean(process.env.MARKETX_VITE_SESSION) &&
    existsSync(new URL("./src/" + localEntry, import.meta.url));

  return {
    build: {
      rolldownOptions: { output: { codeSplitting: { groups: startupGroups } } },
    },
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
