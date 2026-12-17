import { useEffect, useRef, useState } from "react";
import type { MarketSymbol } from "@/types";
import { loadPreviousClose } from "@/services/market-data/previousDailyClose";
import { isPublicSpotProvider } from "@/services/market-data/symbols";

type Close = { id: string; value: number; expires: number };

export function usePreviousClose(meta: MarketSymbol | undefined, explicit: number | undefined, enabled: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const [daily, setDaily] = useState<Close>();
  const id = meta?.id;
  const provider = meta?.provider;
  const symbol = meta?.providerSymbol;
  const quoted = explicit != null && Number.isFinite(explicit) && explicit > 0 ? explicit : undefined;
  const needsHistory = enabled && quoted == null;

  useEffect(() => {
    const element = row.current;
    if (!needsHistory || !element || !id || !isPublicSpotProvider(provider) || !symbol) return;
    if (typeof IntersectionObserver === "undefined") return;
    let active: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      active?.abort();
      active = undefined;
      clearTimeout(timer);
    };
    const refresh = async () => {
      const controller = new AbortController();
      active = controller;
      const result = await loadPreviousClose(provider, symbol, controller.signal).catch(() => undefined);
      if (controller.signal.aborted) return;
      setDaily(result && { id, ...result });
      timer = setTimeout(refresh, result ? Math.max(1000, result.expires - Date.now()) : 60_000);
    };
    const observer = new IntersectionObserver(entries => {
      if (!entries.at(-1)?.isIntersecting) stop();
      else if (!active) void refresh();
    });
    observer.observe(element);
    return () => {
      stop();
      observer.disconnect();
    };
  }, [id, needsHistory, provider, symbol]);

  const fallback = daily && daily.id === id && daily.expires > Date.now() ? daily.value : undefined;
  return { row, previous: quoted ?? fallback };
}
