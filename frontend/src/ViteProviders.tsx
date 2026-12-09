import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, getDefaultStore, useAtomValue } from "jotai";
import { applyThemeToDocument, themeAtom } from "@/store/uiStore";

function ThemeDocumentSync() {
  const theme = useAtomValue(themeAtom);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  return null;
}

export function ViteProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
        },
      }),
  );

  return (
    <Provider store={getDefaultStore()}>
      <QueryClientProvider client={client}>
        <ThemeDocumentSync />
        {children}
      </QueryClientProvider>
    </Provider>
  );
}
