"use client";

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { applyThemeToDocument, themeAtom } from "@/store/uiStore";
import { installMarketLensBrowserTestApi } from "@/testing/marketLensTestApi";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
        },
      }),
  );
  const theme = useAtomValue(themeAtom);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => installMarketLensBrowserTestApi(), []);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
