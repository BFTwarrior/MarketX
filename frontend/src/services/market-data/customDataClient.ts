import type { MarketCandle, Timeframe } from "@/types";
import { getCustomSources, getCustomToken, type CustomDataSource } from "./customDataSources";
import { getMarketSymbol } from "./symbols";
import { parseCustomDataPayload } from "./customDataProtocol";
import { customRequestPool } from "./customRequestPool";

export async function requestCustomData(
  source: CustomDataSource,
  timeframe: string,
  limit: number,
  before?: number,
  signal?: AbortSignal,
  token = getCustomToken(source.id),
) {
  const deadline = AbortSignal.timeout(10_000);
  const boundedSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  return customRequestPool.run(async () => {
  const response=await fetch("/api/market-data/custom",{
    method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:boundedSignal,
    body:JSON.stringify({endpoint:source.endpoint,token,symbol:source.symbol,timeframe,limit,before}),
  });
  const body=await response.json() as unknown;
  if(!response.ok)throw new Error((body as {error?:string})?.error || `API HTTP ${response.status}`);
  return parseCustomDataPayload(body);
  }, boundedSignal);
}

export function sourceForCustomSymbol(symbol: string): CustomDataSource {
  const sourceId=getMarketSymbol(symbol)?.sourceId;
  const source=getCustomSources().find(item=>item.id===sourceId);
  if(!source || !source.enabled)throw new Error("数据源未连接，请在右侧 API 面板连接");
  return source;
}
export async function loadCustomHistory(symbol: string,timeframe: Timeframe,limit: number,before?: number,signal?: AbortSignal): Promise<MarketCandle[]> {
  const payload=await requestCustomData(sourceForCustomSymbol(symbol),timeframe,limit,before,signal);
  return payload.candles.filter(candle=>before===undefined||candle.time<before).slice(-limit);
}
