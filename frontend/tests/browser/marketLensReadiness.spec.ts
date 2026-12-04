import { expect, test } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";

test("root page publishes chart and terminal history readiness", async ({ page }) => {
  await gotoMarketLens(page);
  const chart = await waitForMarketLens(page, "chart", { state: "ready" });
  expect(chart.appShell).toBe("ready");
  expect(chart.chart).toBe("ready");

  const finalSnapshot = await waitForMarketLens(page, "history", {
    state: ["ready", "error", "empty"],
  });
  expect(["ready", "error", "empty"]).toContain(finalSnapshot.history);
  if (finalSnapshot.history === "error") expect(finalSnapshot.historyError).toBeTruthy();
});
