import type { MarketSymbol } from "@/types";
import { replaceCustomMarketSymbols } from "./symbols";
import { forgetCustomSourceHealth, setCustomSourceHealth } from "./customSourceHealth";

export interface CustomDataSource {
  id: string;
  name: string;
  endpoint: string;
  symbol: string;
  pricePrecision: number;
  enabled: boolean;
}
const STORAGE_KEY = "marketlens-custom-data-sources-v1";
let sources: readonly CustomDataSource[] = [];
const tokens = new Map<string, string>();
const listeners = new Set<() => void>();
let loaded = false;
export const MAX_CUSTOM_SOURCES = 20;
const revisions = new Map<string, number>();
export const getCustomSourceRevision = (id: string) => revisions.get(id) ?? 0;
export const customSourceSymbol = (source: CustomDataSource): string => `CUSTOM:${source.id}:${source.symbol}`.toUpperCase();
export const getCustomSources = () => sources;
export const getCustomToken = (id: string) => tokens.get(id) ?? "";
export const subscribeCustomSources = (listener: () => void) => {listeners.add(listener);return () => {listeners.delete(listener);};};

export function validateCustomSource(input: CustomDataSource): CustomDataSource {
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(input.id)) throw new Error("数据源 ID 无效");
  if(!input.name.trim() || input.name.length>80 || !/^[a-zA-Z0-9._/-]{1,60}$/.test(input.symbol)) throw new Error("请填写名称和有效的原始商品代码");
  const url=new URL(input.endpoint);
  const local = ["localhost","127.0.0.1"].includes(url.hostname);
  if((url.protocol!=="https:" && !(process.env.NODE_ENV!=="production" && local && url.protocol==="http:")) || url.username || url.password || url.hash || url.search) throw new Error("API 地址须为 HTTPS，且不能含账号密码、查询参数或片段");
  if(!Number.isInteger(input.pricePrecision)||input.pricePrecision<0||input.pricePrecision>10) throw new Error("价格小数位须为 0–10");
  // Construct an explicit allowlist: accidental extra fields (including keys)
  // can never enter localStorage with the connection metadata.
  return {id:input.id,name:input.name.trim(),endpoint:url.toString(),symbol:input.symbol.trim(),pricePrecision:input.pricePrecision,enabled:input.enabled===true};
}
function publish(persist: boolean) {
  const symbols: MarketSymbol[] = sources.map(source=>({
    id:customSourceSymbol(source),name:source.name,provider:"custom",sourceId:source.id,
    assetClass:"stock",exchange:source.name,pricePrecision:source.pricePrecision,
    tickSize:10**-source.pricePrecision,providerSymbol:source.symbol,streamable:source.enabled,
  }));
  replaceCustomMarketSymbols(symbols);
  if(persist && typeof window!=="undefined") localStorage.setItem(STORAGE_KEY,JSON.stringify(sources));
  listeners.forEach(listener=>listener());
}
export function hydrateCustomSources() {
  if(loaded || typeof window==="undefined")return;
  loaded=true;
  try {
    const raw: unknown=JSON.parse(localStorage.getItem(STORAGE_KEY)??"[]");
    if(Array.isArray(raw)) sources=raw.flatMap(value=>{
      try {return [validateCustomSource({...value,enabled:false})];} catch {return [];}
    });
  } catch { sources=[]; }
  publish(false);
}
export function saveCustomSource(source: CustomDataSource, token: string, expectedRevision?: number) {
  const valid=validateCustomSource(source);
  if(expectedRevision !== undefined && expectedRevision !== getCustomSourceRevision(valid.id)) throw new Error("数据源已更改或删除，请重新操作");
  if(!sources.some(item=>item.id===valid.id) && sources.length>=MAX_CUSTOM_SOURCES) throw new Error("最多保存 20 个数据源，请先删除不需要的来源");
  const next=[...sources.filter(item=>item.id!==valid.id),valid];
  if(typeof window!=="undefined")localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
  sources=next;
  tokens.set(valid.id,token.trim());
  if(!valid.enabled)setCustomSourceHealth(valid.id,"disconnected");
  revisions.set(valid.id,getCustomSourceRevision(valid.id)+1);
  publish(false);
}
export function removeCustomSource(id: string) {
  const next=sources.filter(source=>source.id!==id);
  if(typeof window!=="undefined")localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
  sources=next;
  tokens.delete(id);
  forgetCustomSourceHealth(id);
  revisions.set(id,getCustomSourceRevision(id)+1);
  publish(false);
}
