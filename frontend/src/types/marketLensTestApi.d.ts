import type { MarketLensBrowserTestApi } from "@/testing/marketLensTestApi";

declare global {
  interface Window {
    __marketLensTest?: MarketLensBrowserTestApi;
  }
}

export {};
