import assert from "node:assert/strict";
import test from "node:test";
import Module from "node:module";
import path from "node:path";
const loader=Module as unknown as {_resolveFilename:(request:string,...args:unknown[])=>string};
const resolve=loader._resolveFilename;
loader._resolveFilename=(request,...args)=>resolve.call(Module,request.startsWith("@/")?path.resolve(__dirname,"../../src",request.slice(2)):request,...args);
const sources=require("../../src/services/market-data/customDataSources") as typeof import("../../src/services/market-data/customDataSources");
const symbols=require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");
const { CustomDataProvider }=require("../../src/services/market-data/providers/CustomDataProvider") as typeof import("../../src/services/market-data/providers/CustomDataProvider");
const source={id:"demo",name:"Demo feed",endpoint:"https://feed.example.com/data",symbol:"ABC",pricePrecision:2,enabled:true};

test("saved source metadata allowlists fields and does not contain the in-memory token",()=>{
  sources.saveCustomSource({...source,token:"must-not-persist"} as typeof source,"memory-secret");
  assert.equal(sources.getCustomToken("demo"),"memory-secret");
  assert.ok(!JSON.stringify(sources.getCustomSources()).includes("secret"));
  assert.ok(!JSON.stringify(sources.getCustomSources()).includes("token"));
  const id=sources.customSourceSymbol(source);
  symbols.replaceMarketSymbols([]);
  assert.equal(symbols.getMarketSymbol(id)?.provider,"custom");
  sources.removeCustomSource("demo");
  assert.equal(symbols.getMarketSymbol(id),undefined);
  assert.equal(sources.getCustomToken("demo"),"");
});

test("endpoint credentials cannot be persisted through query parameters",()=>{
  assert.throws(()=>sources.validateCustomSource({...source,endpoint:"https://feed.example.com/data?api_key=secret"}));
});

test("saving a 21st source fails explicitly and keeps all existing source IDs",()=>{
  try {
    for(let i=0;i<20;i++)sources.saveCustomSource({...source,id:`limit-${i}`},"");
    assert.throws(()=>sources.saveCustomSource({...source,id:"limit-overflow"},""),/20/);
    assert.equal(sources.getCustomSources().length,20);
  } finally { for(const item of [...sources.getCustomSources()])sources.removeCustomSource(item.id); }
});

test("a pending save cannot recreate a source deleted after validation began",()=>{
  const item={...source,id:"deleted-during-validation"};
  sources.saveCustomSource(item,"");
  sources.removeCustomSource(item.id);
  const guardedSave=sources.saveCustomSource as (value:typeof item,token:string,expectedRevision:number)=>unknown;
  try {
    assert.throws(()=>guardedSave(item,"",1),/更改|删除/);
    assert.equal(sources.getCustomSources().some(s=>s.id===item.id),false);
  } finally {sources.removeCustomSource(item.id);}
});

test("custom provider publishes real protocol candles and quote capabilities, then cancels",async()=>{
  const previousFetch=globalThis.fetch;
  sources.saveCustomSource(source,"memory-secret");
  const events:import("../../src/types").MarketDataEvent[]=[];
  let requestBody:Record<string,unknown>|undefined;
  globalThis.fetch=(async(_url,init)=>{
    requestBody=JSON.parse(String(init?.body));
    return new Response(JSON.stringify({candles:[{time:1792500000,open:100,high:102,low:99,close:101,volume:4}],quote:{last:101,timestamp:1792500060000,prevClose:100,bid:100.9,ask:101.1}}));
  }) as typeof fetch;
  const provider=new CustomDataProvider(event=>events.push(event));
  try{
    const symbol=sources.customSourceSymbol(source);
    provider.subscribe({symbol,timeframe:"5m",channels:["kline"]});
    await new Promise(setImmediate);
    assert.equal(requestBody?.symbol,"ABC");
    assert.equal(requestBody?.token,"memory-secret");
    const candle=events.find(event=>event.type==="candle");assert.equal(candle?.type,"candle");
    if(candle?.type==="candle"){assert.equal(candle.timeframe,"5m");assert.equal(candle.candle.close,101);}
    const quote=events.find(event=>event.type==="quote");assert.equal(quote?.type,"quote");
    if(quote?.type==="quote"){assert.equal(quote.quote.bid,100.9);assert.equal(quote.quote.prevClose,100);}
    provider.unsubscribe(symbol,"5m");
    assert.equal((events[events.length-1] as {status:string}).status,"disconnected");
  }finally{provider.disconnect();sources.removeCustomSource("demo");globalThis.fetch=previousFetch;}
});

test("one source failure never replaces another active source's connected provider status",async()=>{
  const previousFetch=globalThis.fetch;
  const a={...source,id:"status-a",symbol:"A"},b={...source,id:"status-b",symbol:"B"};
  sources.saveCustomSource(a,"");sources.saveCustomSource(b,"");
  const events:import("../../src/types").MarketDataEvent[]=[];
  let rejectA:(reason:Error)=>void=()=>{};
  globalThis.fetch=(async(_url,init)=>{
    const body=JSON.parse(String(init?.body)) as {symbol:string};
    if(body.symbol==="A")return await new Promise<Response>((_resolve,reject)=>{rejectA=reject;});
    return new Response(JSON.stringify({candles:[]}));
  }) as typeof fetch;
  const provider=new CustomDataProvider(event=>events.push(event));
  try {
    provider.subscribe({symbol:sources.customSourceSymbol(a),timeframe:"1m",channels:["kline"]});
    provider.subscribe({symbol:sources.customSourceSymbol(b),timeframe:"1m",channels:["kline"]});
    await new Promise(setImmediate);
    rejectA(new Error("source A offline"));
    await new Promise(setImmediate);
    const states=events.filter(e=>e.type==="status");
    assert.equal(states[states.length-1]?.status,"connected");
  } finally {provider.disconnect();sources.removeCustomSource(a.id);sources.removeCustomSource(b.id);globalThis.fetch=previousFetch;}
});

test("stopping one timeframe retains health while the same source has another active poll",async()=>{
  const previousFetch=globalThis.fetch;
  const item={...source,id:"two-timeframes"};sources.saveCustomSource(item,"");
  const health=require("../../src/services/market-data/customSourceHealth") as typeof import("../../src/services/market-data/customSourceHealth");
  globalThis.fetch=(async()=>new Response(JSON.stringify({candles:[]}))) as typeof fetch;
  const provider=new CustomDataProvider(()=>{});
  try {
    const symbol=sources.customSourceSymbol(item);
    provider.subscribe({symbol,timeframe:"1m",channels:["kline"]});
    provider.subscribe({symbol,timeframe:"5m",channels:["kline"]});
    await new Promise(setImmediate);
    provider.unsubscribe(symbol,"1m");
    assert.equal(health.getCustomSourceHealth()[item.id].status,"connected");
  } finally {provider.disconnect();sources.removeCustomSource(item.id);globalThis.fetch=previousFetch;}
});
