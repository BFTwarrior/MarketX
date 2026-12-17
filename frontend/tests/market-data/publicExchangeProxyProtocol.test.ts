import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  buildPublicExchangeUpstream,
  PUBLIC_EXCHANGE_PROXY_PATH,
  PublicExchangeRequestError,
} from "../../src/services/market-data/publicExchangeProxyProtocol.ts";

function request(query: string) {
  return new URL(PUBLIC_EXCHANGE_PROXY_PATH + "?" + query, "http://127.0.0.1:1420");
}

test("protocol accepts the frozen public exchange allowlist", () => {
  const plan = buildPublicExchangeUpstream(
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Fcandlesticks&currency_pair=BTC_USDT&from=1700000000&to=1700003600&limit=100"),
  );

  equal(plan.provider, "gate");
  equal(plan.endpoint, "/api/v4/spot/candlesticks");
  equal(plan.upstream.href, "https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=BTC_USDT&from=1700000000&to=1700003600&limit=100");
});

test("protocol preserves every supported Gate candle parameter", () => {
  const plan = buildPublicExchangeUpstream(
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Fcandlesticks&currency_pair=ETH_USDT&interval=1h&from=1&to=2&limit=3"),
  );

  deepStrictEqual(
    Object.fromEntries(plan.upstream.searchParams),
    { currency_pair: "ETH_USDT", interval: "1h", from: "1", to: "2", limit: "3" },
  );
});

test("protocol rejects methods, arbitrary origins, paths, and parameters", () => {
  const cases = [
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers"),
    request("provider=unknown&path=%2Fapi%2Fv4%2Fspot%2Ftickers"),
    request("provider=gate&path=https%3A%2F%2Fevil.example%2Fcollect"),
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers&redirect=https%3A%2F%2Fevil.example"),
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers&currency_pair=BTC_USDT%2F%2Fevil"),
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Fcandlesticks&limit=1001"),
    request("provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers&provider=binance"),
  ];

  throws(() => buildPublicExchangeUpstream(cases[0], "POST"), PublicExchangeRequestError);
  for (const url of cases.slice(1)) {
    throws(() => buildPublicExchangeUpstream(url), PublicExchangeRequestError);
  }
});
