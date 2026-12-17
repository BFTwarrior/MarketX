import type { Page } from "@playwright/test";
import type { DrawingInteractionTestHarness } from "../../src/components/chart/drawing/testing/testHarnessTypes";

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}

export const FIXTURE_URL =
  "/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2";

export async function drawingSnapshot(page: Page) {
  return page.evaluate(() => {
    if (!window.__drawingInteractionTest) {
      throw new Error("Drawing test harness unavailable");
    }
    return window.__drawingInteractionTest.snapshot();
  });
}

export async function activateCrosshair(page: Page, activeTool: string): Promise<void> {
  if (activeTool === "crosshair") return;
  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
}
