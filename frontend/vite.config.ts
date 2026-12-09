import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const sourceDirectory = new URL("./src", import.meta.url).pathname;

export default defineConfig(({ mode }) => {
  const publicEnvironment = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_");
  const configuredApiBase = publicEnvironment.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";
  const useViteOriginForApi =
    publicEnvironment.NEXT_PUBLIC_DEV_API_PROXY ??
    (mode === "development" && !configuredApiBase ? "true" : "false");

  return {
    plugins: [react()],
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
