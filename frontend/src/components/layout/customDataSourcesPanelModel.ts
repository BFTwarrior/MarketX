import type { CustomDataSource } from "@/services/market-data/customDataSources";
import { customSourceSymbol } from "@/services/market-data/customDataSources";
import type { MarketSymbol } from "@/types";

export function customSourceFallback(symbols: readonly MarketSymbol[], removedSourceId: string): string | null {
  return symbols.find(item => item.provider !== "custom")?.id
    ?? symbols.find(item => item.sourceId !== removedSourceId && item.provider === "custom" && item.streamable === true)?.id
    ?? null;
}

export interface CustomDataSourceDraft {
  id: string;
  name: string;
  endpoint: string;
  symbol: string;
  pricePrecision: string;
  token: string;
}

export interface CustomDataSourceCardModel {
  endpointHost: string;
  enabled: boolean;
  chartSelected: boolean;
}

export function createCustomDataSourceDraft(): CustomDataSourceDraft {
  return {
    id: "",
    name: "",
    endpoint: "",
    symbol: "",
    pricePrecision: "2",
    token: "",
  };
}

export function getCustomDataSourceCardModel(
  source: CustomDataSource,
  chartSymbol: string,
): CustomDataSourceCardModel {
  let endpointHost = "地址无效";
  try {
    endpointHost = new URL(source.endpoint).hostname || endpointHost;
  } catch {
    // Invalid persisted metadata can occur after manual localStorage edits.
  }
  return {
    endpointHost,
    enabled: source.enabled,
    chartSelected: chartSymbol === customSourceSymbol(source),
  };
}
