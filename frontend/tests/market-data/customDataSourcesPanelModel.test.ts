import assert from "node:assert/strict";
import test from "node:test";
import Module from "node:module";
import path from "node:path";

const loader = Module as unknown as { _resolveFilename: (request: string, ...args: unknown[]) => string };
const resolve = loader._resolveFilename;
loader._resolveFilename = (request, ...args) => resolve.call(
  Module,
  request.startsWith("@/") ? path.resolve(__dirname, "../../src", request.slice(2)) : request,
  ...args,
);

const {
  createCustomDataSourceDraft,
  getCustomDataSourceCardModel,
  customSourceFallback,
} = require("../../src/components/layout/customDataSourcesPanelModel") as typeof import("../../src/components/layout/customDataSourcesPanelModel");

const source = {
  id: "feed-a",
  name: "Feed A",
  endpoint: "https://market.example.org/v1/quotes",
  symbol: "ABC",
  pricePrecision: 2,
  enabled: true,
};

test("a new source draft starts without a source id or remembered secret", () => {
  assert.deepEqual(createCustomDataSourceDraft(), {
    id: "",
    name: "",
    endpoint: "",
    symbol: "",
    pricePrecision: "2",
    token: "",
  });
});

test("source card model exposes only the endpoint host and configured/selected state", () => {
  assert.deepEqual(getCustomDataSourceCardModel(source, "CUSTOM:FEED-A:ABC"), {
    endpointHost: "market.example.org",
    enabled: true,
    chartSelected: true,
  });
  assert.deepEqual(getCustomDataSourceCardModel({ ...source, enabled: false }, "NASDAQ:XYZ"), {
    endpointHost: "market.example.org",
    enabled: false,
    chartSelected: false,
  });
});

test("invalid endpoint metadata does not leak path or token into the card host", () => {
  assert.deepEqual(getCustomDataSourceCardModel({ ...source, endpoint: "not a URL" }, ""), {
    endpointHost: "地址无效",
    enabled: true,
    chartSelected: false,
  });
});

test("disconnect fallback prefers a base market and never selects a disabled custom source", () => {
  const market = { id:"CUSTOM:FEED-B:ABC", provider:"custom", sourceId:"feed-b", streamable:false } as import("../../src/types").MarketSymbol;
  assert.equal(customSourceFallback([market], "feed-a"), null);
  assert.equal(customSourceFallback([{...market,streamable:true}], "feed-a"),market.id);
  assert.equal(customSourceFallback([{...market,streamable:true}, {...market,id:"BINANCE:BTCUSDT",provider:"binance"}], "feed-a"),"BINANCE:BTCUSDT");
  assert.equal(customSourceFallback([{...market,streamable:true}], "feed-b"), null);
});
