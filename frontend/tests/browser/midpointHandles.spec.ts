import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Page } from "@playwright/test";
import type { DrawingInteractionTestHarness } from "../../src/components/chart/drawing/testing/testHarnessTypes";
import { stubDogeMarketData, switchToDoge } from "./marketDataStubs";

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}

// Deterministic stubbed Binance data: the live feed in this workspace depends on
// whatever symbol was last active and can hydrate an empty pane, so every
// evidence run pins the same DOGE series through `marketDataStubs`.
const CHART_URL = "/";
const SHOTS = "H:/shared/DSH/builds/MarketLens/手柄工程师/midpoint";

async function drawingSnapshot(page: Page) {
  return page.evaluate(() => {
    if (!window.__drawingInteractionTest) {
      throw new Error("Drawing test harness unavailable");
    }
    return window.__drawingInteractionTest.snapshot();
  });
}

async function projectedPoints(page: Page, id: string) {
  const projected = await page.evaluate(
    (drawingId) => window.__drawingInteractionTest!.projectDrawing(drawingId),
    id,
  );
  expect(projected).not.toBeNull();
  return projected!;
}

/**
 * Projected points once the viewport has stopped moving.
 *
 * The chart keeps fitting/scrolling for a few frames after the stubbed series
 * lands, so a projection cached at creation time can be tens of pixels stale by
 * the time the next click happens — which is how body clicks missed the line and
 * the selection silently stayed null.
 */
async function settledPoints(page: Page, id: string) {
  let previous = JSON.stringify(await projectedPoints(page, id));
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await page.waitForTimeout(120);
    const next = JSON.stringify(await projectedPoints(page, id));
    if (next === previous) return JSON.parse(next) as Array<{ x: number; y: number }>;
    previous = next;
  }
  return JSON.parse(previous) as Array<{ x: number; y: number }>;
}

/** Click the drawing's body at `ratio` along p0→p1, always on fresh geometry. */
async function clickLineBody(page: Page, id: string, ratio: number) {
  const [a, b] = await projectedPoints(page, id);
  await page.mouse.click(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio);
}

/** Select the drawing by clicking along its body, retrying on a null selection. */
async function selectDrawing(page: Page, id: string) {
  for (const ratio of [0.78, 0.6, 0.88, 0.5]) {
    if ((await drawingSnapshot(page)).selectedDrawingId === id) return;
    await clickLineBody(page, id, ratio);
    await page.waitForTimeout(150);
  }
  await expect
    .poll(async () => (await drawingSnapshot(page)).selectedDrawingId, { timeout: 5_000 })
    .toBe(id);
}

/**
 * Return to the selection (crosshair) tool after creating a drawing.
 *
 * Clicking the rail is not enough on its own: the tool only leaves drawing mode
 * through Escape or the cursor group, and a stale drawing tool silently disables
 * the whole hover path (`modeInteraction !== "selection"`), which is exactly the
 * bug that hid the midpoint hover halo.
 */
async function selectCursor(page: Page) {
  if ((await drawingSnapshot(page)).activeTool === "crosshair") return;
  await page.keyboard.press("Escape");
  if ((await drawingSnapshot(page)).activeTool === "crosshair") return;
  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  const cross = page.locator('[data-drawing-tool-id="crosshair"]');
  if (await cross.count()) {
    await cross.last().click();
  } else {
    await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  }
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
}

test.beforeEach(async ({ page }) => {
  await stubDogeMarketData(page);
  // The shared dev server can be mid-recompile while other agents edit the app;
  // one transient 500 must not be reported as a handle regression.
  for (let attempt = 0; ; attempt += 1) {
    try {
      await gotoMarketLens(page, CHART_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
      break;
    } catch (error) {
      if (attempt >= 2) throw error;
      await page.waitForTimeout(2_000);
    }
  }
  await page.waitForFunction(() =>
    Boolean(window.__drawingInteractionTest && window.__chartInteractionTest),
  );
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  await switchToDoge(page);
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});

/**
 * TradingView parity evidence for the two new handles.
 *
 * Reference (verified against TradingView Desktop 3.4.1 with real CDP mouse
 * input, plus the charting-library bundles vendored under
 * `the TradingView source/.../charting_library/bundles`):
 * - trend line: Settings -> "Middle point" (factory default OFF) adds a third
 *   handle on the projected midpoint of p1-p2. It is a *move* handle: dragging
 *   it translates the line (TradingView renders it through a SelectionRenderer
 *   with `HitTestResult.REGULAR`, while the real anchors use `CHANGEPOINT`), no
 *   parallel copy/channel is created and the drawing stays selected.
 * - vertical line: exactly one rounded-square handle at the pane's vertical
 *   middle (`VertLinePaneView`: `pane.height() / 2`), dragged horizontally to
 *   change the time only.
 */
test("trend line middle point translates the line like TradingView", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.62 };
  const end = { x: pane.x + pane.width * 0.66, y: pane.y + pane.height * 0.36 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.locator('[data-drawing-tool-id="trendline"]').click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await selectCursor(page);

  const created = await drawingSnapshot(page);
  const id = created.drawings[0].id;
  const [p0, p1] = await settledPoints(page, id);
  await selectDrawing(page, id);

  // Default: TradingView's "Middle point" is off, so the midpoint is plain body
  // (the inline "+ Add text" overlay owns it, exactly like the TV label).
  await page.screenshot({ path: `${SHOTS}/01-trendline-selected-default.png` });

  // Enable the TV setting: double-click -> Line tab -> "Midpoint" checkbox.
  // Re-project first: the dialog opens on whatever pixel is on the line now.
  {
    const [a, b] = await projectedPoints(page, id);
    await page.mouse.dblclick(a.x + (b.x - a.x) * 0.3, a.y + (b.y - a.y) * 0.3);
  }
  const dialog = page.getByRole("dialog", { name: /Trendline/i });
  await expect(dialog).toBeVisible();
  const midpointRow = dialog.locator(".dialog-field-row").filter({ hasText: /Midpoint|中点/ });
  const checkbox = midpointRow.getByRole("checkbox");
  await expect(checkbox).toHaveAttribute("aria-checked", "false");
  await checkbox.click();
  await expect(checkbox).toHaveAttribute("aria-checked", "true");
  // The settings dialog edits a draft; only OK commits it (Escape discards).
  await dialog.getByRole("button", { name: /^(Ok|OK|确定)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].showMidpoint)
    .toBe(true);
  // Editing settings must not drop the selection: TradingView keeps the object
  // selected, and every hover affordance (anchors + halo) only exists while the
  // drawing is selected.
  const afterDialog = await drawingSnapshot(page);
  expect(afterDialog.selectedDrawingId, "settings commit must keep the selection").toBe(id);
  expect(afterDialog.selectedDrawingIds).toContain(id);

  // Re-project after the dialog: opening/closing it can nudge the viewport by a
  // pixel, and every later step (hit probe, hover, grab, drag) must use the
  // geometry that is on screen right now.
  const [live0, live1] = await settledPoints(page, id);
  const midpoint = {
    x: (live0.x + live1.x) / 2,
    y: (live0.y + live1.y) / 2,
  };


  // The third handle must be reachable: no DOM overlay may cover the midpoint.
  const readMidHit = () =>
    page.evaluate(
      ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
      midpoint,
    );
  const midHit = await readMidHit();
  expect(midHit.insideCanvas).toBe(true);
  expect(midHit.overDrawingUi).toBe(false);
  // The store write from the dialog reaches the harness a frame later, so poll.
  await expect
    .poll(async () =>
      (await readMidHit()).hits.some((hit) => hit.id === id && hit.anchorIndex === 2),
    { timeout: 10_000, message: "middle handle must answer the hit test" },
    )
    .toBe(true);
  await page.screenshot({ path: `${SHOTS}/02-trendline-three-handles.png` });

  // Control: the endpoint handle carries the same TV hover halo, so this also
  // proves the halo pass still runs for a selected line.
  await page.mouse.move(p0.x + 2, p0.y + 2);
  await page.waitForTimeout(150);
  await page.mouse.move(p0.x, p0.y);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/02b-endpoint-hover.png` });

  // Hover feedback reuses the shared TV anchor renderer (visible as the 20%
  // halo around the shared ring; measured separately on the screenshot).
  // The hover pass runs on pointermove, so nudge twice: the first move may land
  // in the frame where the tool switch to the cursor has not settled yet.
  await page.mouse.move(midpoint.x + 4, midpoint.y + 4);
  await page.waitForTimeout(200);
  await page.mouse.move(midpoint.x, midpoint.y);
  await page.waitForTimeout(200);
  await page.mouse.move(midpoint.x + 1, midpoint.y);
  await page.waitForTimeout(120);
  await page.mouse.move(midpoint.x, midpoint.y);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/03-midpoint-hover.png` });

  // Drag the middle handle: pure translation, line stays parallel, still one
  // drawing and still selected (TV never spawns a parallel line).
  // Pointer-down hit resolution on a 1px-tall line is timing sensitive, so grab
  // and retry a couple of times before failing.
  const before = (await drawingSnapshot(page)).drawings[0].points;
  let grabbed = false;
  let lastGrabReason = "not attempted";
  for (let attempt = 0; attempt < 4 && !grabbed; attempt += 1) {
    // pointerdown is ignored unless the machine is back to Idle, so wait for the
    // previous attempt to settle instead of racing it.
    await expect.poll(async () => (await drawingSnapshot(page)).machineState)
      .toBe("Idle");
    // A plain click can drop the selection; re-select on the line body before
    // grabbing, otherwise the next pointerdown only re-selects.
    await selectDrawing(page, id);
    // Re-derive the handle position: hovering may have opened overlay affordances
    // and the viewport can drift while the chart streams.
    const [liveA, liveB] = await projectedPoints(page, id);
    const grabPoint = { x: (liveA.x + liveB.x) / 2, y: (liveA.y + liveB.y) / 2 };
    // Leave the line first, so the pointer is not already sitting on an overlay
    // affordance when the button goes down.
    await page.mouse.move(grabPoint.x, grabPoint.y - 120);
    await page.waitForTimeout(100);
    await page.mouse.move(grabPoint.x, grabPoint.y);
    await page.waitForTimeout(120);
    const probe = await page.evaluate(
      ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
      grabPoint,
    );
    if (probe.overDrawingUi) {
      lastGrabReason = `pointer over drawing UI at ${JSON.stringify(grabPoint)}`;
      continue;
    }
    await page.mouse.down();
    // Vertical-only nudge: it arms the transform without moving across a bar, so
    // the drag stays unambiguous in data space.
    await page.mouse.move(grabPoint.x, grabPoint.y + 6, { steps: 2 });
    // The machine arms the transform on the pointermove, which the interaction
    // layer processes in its next frame — poll instead of sampling once.
    grabbed = await expect
      .poll(async () => (await drawingSnapshot(page)).machineState, { timeout: 1_000 })
      .toBe("MovingDrawing")
      .then(() => true)
      .catch(() => false);
    if (grabbed) {
      // Continue the drag from where the handle sits now.
      await page.mouse.move(grabPoint.x, grabPoint.y + 96, { steps: 6 });
    } else {
      lastGrabReason =
        `machine=${(await drawingSnapshot(page)).machineState} after down at ` +
        `${JSON.stringify(grabPoint)}`;
      await page.mouse.up();
      await page.waitForTimeout(200);
    }
  }
  expect(grabbed, `grabbing the midpoint must start a move (${lastGrabReason})`).toBe(true);
  await page.screenshot({ path: `${SHOTS}/04-midpoint-drag-mid.png` });
  await page.mouse.up();
  await page.screenshot({ path: `${SHOTS}/05-midpoint-drag-after.png` });

  const after = await drawingSnapshot(page);
  expect(after.drawings).toHaveLength(1);
  expect(after.selectedDrawingId).toBe(id);
  const movedPoints = after.drawings[0].points;

  // Invariants live in DATA space (time / price), never in screen pixels: the
  // viewport can rescale, pan or resize mid-drag, while "both ends moved by the
  // same amount, so the span and the slope are unchanged" is the actual property
  // of a TradingView middle-point drag.
  const dTime = movedPoints.map((point, index) => point.time - before[index].time);
  const dPrice = movedPoints.map((point, index) => point.price - before[index].price);
  const barSeconds = 60;
  // The pointer never changed column, so time may only move by bar snapping.
  // Prices are continuous, so they carry the exact assertions.
  expect(Math.abs(dTime[0])).toBeLessThanOrEqual(barSeconds);
  expect(Math.abs(dTime[1])).toBeLessThanOrEqual(barSeconds);
  // Something actually moved.
  expect(Math.abs(dPrice[0])).toBeGreaterThan(0);
  // Equal translation => translate, not resize.
  expect(dPrice[1]).toBeCloseTo(dPrice[0], 9);
  // Span and slope preserved (price exactly; time within one snapped bar).
  expect(movedPoints[1].price - movedPoints[0].price)
    .toBeCloseTo(before[1].price - before[0].price, 9);
  expect(
    Math.abs(
      (movedPoints[1].time - movedPoints[0].time) - (before[1].time - before[0].time),
    ),
  ).toBeLessThanOrEqual(barSeconds);
});

test("vertical line exposes one square handle at the pane middle", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const at = { x: pane.x + pane.width * 0.55, y: pane.y + pane.height * 0.5 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.locator('[data-drawing-tool-id="vertical"]').click();
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await selectCursor(page);

  const created = await drawingSnapshot(page);
  const id = created.drawings[0].id;
  const [anchorPoint] = await projectedPoints(page, id);
  // TradingView keeps the vertical line's handle at `pane.height() / 2`, i.e.
  // vertically centred in the pane — not at the clicked price.
  const handlePoint = { x: anchorPoint.x, y: pane.y + pane.height / 2 };

  // Selecting the tool's own handle selects the drawing without moving it.
  await page.mouse.click(handlePoint.x, handlePoint.y);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId).toBe(id);
  await page.screenshot({ path: `${SHOTS}/06-vertical-selected.png` });

  const handleHit = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
    handlePoint,
  );
  expect(handleHit.overDrawingUi).toBe(false);
  expect(handleHit.hits.some((hit) => hit.id === id && hit.anchorIndex === 0)).toBe(true);

  await page.mouse.move(handlePoint.x, handlePoint.y + 2);
  await page.waitForTimeout(150);
  await page.mouse.move(handlePoint.x, handlePoint.y);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/07-vertical-hover.png` });

  const before = (await drawingSnapshot(page)).drawings[0].points;
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState)
    .toBe("ResizingHandle");
  await page.mouse.move(handlePoint.x + 90, handlePoint.y + 40, { steps: 5 });
  await page.mouse.up();
  await page.screenshot({ path: `${SHOTS}/08-vertical-dragged.png` });

  const after = (await drawingSnapshot(page)).drawings[0].points;
  expect(after).toHaveLength(1);
  expect(after[0].time).not.toBe(before[0].time);
  expect(after[0].price).toBeCloseTo(before[0].price, 9);
});
