import assert from "node:assert/strict";
import { test } from "node:test";

import { computeRisk } from "../../src/services/tradeEngine";
import {
  formatTicketRatio,
  formatTicketSize,
  parseTicketNumber,
  ticketLotOverride,
  getTicketPreview,
} from "../../src/components/trade/tradeTicketMath";
import {
  defaultOrderRiskPercent,
  isDefaultPositionRisk,
  PROP_ACCOUNT_DEFAULT_RISK_PERCENT,
  STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT,
} from "../../src/services/execution/orderRiskDefaults";

test("ticket defaults risk conservatively for prop accounts", () => {
  assert.equal(defaultOrderRiskPercent(true), PROP_ACCOUNT_DEFAULT_RISK_PERCENT);
  assert.equal(
    defaultOrderRiskPercent(false),
    STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT,
  );
  assert.equal(isDefaultPositionRisk(1, true), true);
  assert.equal(isDefaultPositionRisk(25, undefined), true);
  assert.equal(isDefaultPositionRisk(1, false), false);
  assert.equal(isDefaultPositionRisk(25, false), false);
});

test("trade ticket parses formatted prices with thousands separators", () => {
  assert.equal(parseTicketNumber("62,751.61"), 62751.61);
  assert.equal(parseTicketNumber("  2,500.00  "), 2500);
  assert.equal(parseTicketNumber(""), undefined);
  assert.equal(parseTicketNumber("abc"), undefined);
});

test("limit ticket metrics stay finite when prefilled prices contain commas", () => {
  const entry = parseTicketNumber("62,751.61");
  const stopLoss = parseTicketNumber("62,124.09");
  const takeProfit = parseTicketNumber("63,379.12");

  const metrics = computeRisk(
    {
      side: "long",
      price: entry,
      stopLoss,
      takeProfit,
      riskPct: 25,
    },
    62776,
    10_000,
  );

  assert.equal(Number.isFinite(metrics.positionSize), true);
  assert.equal(Number.isFinite(metrics.rewardAmount), true);
  assert.equal(Number.isFinite(metrics.riskReward), true);
  assert.equal(formatTicketSize(metrics.positionSize), "3.9839");
  assert.equal(formatTicketRatio(metrics.riskReward), "1.00");
});

test("risk math and ticket formatters do not surface NaN for invalid drafts", () => {
  const metrics = computeRisk(
    {
      side: "long",
      price: Number.NaN,
      stopLoss: Number.NaN,
      takeProfit: Number.NaN,
      riskPct: Number.NaN,
    },
    62776,
    10_000,
  );

  assert.equal(formatTicketSize(metrics.positionSize), "0.1593");
  assert.equal(metrics.rewardAmount, 0);
  assert.equal(formatTicketRatio(metrics.riskReward), "-");
});

test("risk percent owns sizing in auto mode and manual mode is explicit", () => {
  assert.equal(ticketLotOverride("auto", "0.01"), undefined);
  assert.equal(ticketLotOverride("manual", "0.01"), 0.01);
});

test("manual quantity without protection does not advertise bounded risk", () => {
  const preview = getTicketPreview({
    side: "long", type: "market", marketPrice: 100, equity: 10_000,
    entry: "", stopLoss: "", takeProfit: "110", sizeMode: "manual", quantity: "2", risk: "1",
  });
  assert.equal(preview.issue, null);
  assert.equal(preview.quantity, 2);
  assert.equal(preview.risk, null);
  assert.equal(preview.reward, 20);
  assert.equal(preview.ratio, null);
  assert.equal(preview.notional, 200);
});

test("risk sizing needs a stop and estimates by selected direction", () => {
  const draft = {
    side: "short", type: "limit", marketPrice: 100, equity: 10_000,
    entry: "105", stopLoss: "110", takeProfit: "95", sizeMode: "auto", quantity: "", risk: "1",
  } as const;
  const preview = getTicketPreview(draft);
  assert.equal(preview.issue, null);
  assert.equal(preview.quantity, 20);
  assert.equal(preview.risk, 100);
  assert.equal(preview.reward, 200);
  assert.equal(preview.ratio, 2);
  assert.equal(getTicketPreview({ ...draft, stopLoss: "" }).issue, "stopRequired");
  assert.equal(getTicketPreview({ ...draft, side: "long" }).issue, "stopDirection");
  assert.equal(getTicketPreview({ ...draft, takeProfit: "115" }).issue, "targetDirection");
});

test("invalid drafts and no current quote block submission", () => {
  const draft = {
    side: "long", type: "stop", marketPrice: 100, equity: 10_000,
    entry: "105", stopLoss: "95", takeProfit: "", sizeMode: "manual", quantity: "1", risk: "1",
  } as const;
  assert.equal(getTicketPreview({ ...draft, entry: "1,2" }).issue, "entryInvalid");
  assert.equal(getTicketPreview({ ...draft, quantity: "0" }).issue, "quantityInvalid");
  assert.equal(getTicketPreview({ ...draft, marketPrice: 0 }).issue, "quoteUnavailable");
  assert.equal(getTicketPreview({ ...draft, sizeMode: "auto", risk: "0" }).issue, "riskInvalid");
  assert.equal(getTicketPreview({ ...draft, stopLoss: "-10" }).issue, "stopInvalid");
});