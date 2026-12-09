import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Page } from "@playwright/test";
import { drawingSnapshot } from "./trendLineSettingsHelpers";

/**
 * Render guard for the tab panels that were lifted out of
 * `ObjectSettingsDialog.tsx` (regression inputs, volume-profile inputs, text).
 *
 * Each panel is render-only and takes the settings model as its single prop, so
 * a wrong prop or a missed import still type-checks at the call site but breaks
 * the panel. These tests drive the real dialog: open the tab, prove the controls
 * render, change one value, cancel, and prove the change was rolled back.
 */

const FIXTURE_URL = "/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2";

type Point = { x: number; y: number };

async function createTwoPointDrawing(page: Page, groupName: RegExp, toolId: string) {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points: Point[] = [
    { x: pane.x + pane.width * 0.32, y: pane.y + pane.height * 0.6 },
    { x: pane.x + pane.width * 0.68, y: pane.y + pane.height * 0.38 },
  ];

  await page.getByRole("button", { name: groupName }).first().click();
  await page.locator(`[data-drawing-tool-id="${toolId}"]`).first().click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  if ((await drawingSnapshot(page)).activeTool !== "crosshair") {
    await page.locator('[data-drawing-tool-id="crosshair"]').last().click();
  }
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");

  const created = (await drawingSnapshot(page)).drawings[0];
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.id,
  );
  expect(projected, "the drawing must project back to screen coordinates").not.toBeNull();
  return { id: created.id, projected: projected! };
}

/**
 * Some tools draw a body that is not the chord between their two anchors (a
 * regression line, for example, runs across the anchor span but only touches it
 * at the ends). Sampling the chord midpoint therefore misses the hit test. Ask
 * the harness where this drawing is actually hit and click there instead: one
 * evaluate, so the sampling costs nothing.
 */
async function findHitPoint(page: Page, id: string, projected: Point[]) {
  const hit = await page.evaluate(
    ({ drawingId, points }) => {
      const harness = window.__drawingInteractionTest!;
      const candidates: { x: number; y: number }[] = [];
      const [from, to] = points;
      if (from && to) {
        for (let along = 0; along <= 1.0001; along += 0.04) {
          for (let offset = -32; offset <= 32; offset += 4) {
            candidates.push({
              x: from.x + (to.x - from.x) * along,
              y: from.y + (to.y - from.y) * along + offset,
            });
          }
        }
      } else if (from) {
        // One-point annotations are hit-tested around the anchor, not along a line.
        for (let dx = -40; dx <= 40; dx += 4) {
          for (let dy = -30; dy <= 30; dy += 4) candidates.push({ x: from.x + dx, y: from.y + dy });
        }
      }
      for (const point of candidates) {
        const info = harness.inspectClientPoint(point.x, point.y);
        if (info.hits.some((entry) => entry.id === drawingId)) return point;
      }
      return null;
    },
    { drawingId: id, points: projected },
  );
  expect(hit, `the drawing ${id} must be hit-testable on screen`).not.toBeNull();
  return hit!;
}

async function openSettings(page: Page, id: string, projected: Point[]) {
  const dialog = page.getByRole("dialog", { name: /settings$/i });
  const point = await findHitPoint(page, id, projected);
  await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId).toBe(id);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  return dialog;
}

/** The label span's parent is the whole row (label + control). */
function row(dialog: ReturnType<Page["getByRole"]>, label: string) {
  return dialog.getByText(label, { exact: true }).locator("..");
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, FIXTURE_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest));
  await expect(page.getByTestId("chart-loading-overlay")).toBeHidden({ timeout: 45_000 });
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});

test("regression inputs panel renders, commits, and rolls back on cancel", async ({ page }) => {
  const { id, projected } = await createTwoPointDrawing(page, /^Trend line/, "regressionTrend");
  let dialog = await openSettings(page, id, projected);

  await dialog.getByRole("tab", { name: "Inputs", exact: true }).click();
  const upper = row(dialog, "Upper Deviation").getByRole("textbox");
  const lower = row(dialog, "Lower Deviation").getByRole("textbox");
  await expect(upper).toHaveValue("2");
  await expect(lower).toHaveValue("-2");
  const source = row(dialog, "Source").getByRole("combobox");
  await expect(source).toHaveValue("close");

  // NumberField commits on change, so this really writes to the drawing first.
  await upper.fill("5");
  await upper.blur();
  await expect(upper).toHaveValue("5");

  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  dialog = await openSettings(page, id, projected);
  await dialog.getByRole("tab", { name: "Inputs", exact: true }).click();
  await expect(row(dialog, "Upper Deviation").getByRole("textbox")).toHaveValue("2");
});

test("volume profile inputs panel renders, commits, and rolls back on cancel", async ({ page }) => {
  const { id, projected } = await createTwoPointDrawing(page, /^Ranges/, "fixedVolumeProfile");
  let dialog = await openSettings(page, id, projected);

  await dialog.getByRole("tab", { name: "Inputs", exact: true }).click();
  const rows = row(dialog, "Rows").getByRole("textbox");
  await expect(rows).toHaveValue("24");
  await expect(row(dialog, "Value Area, %").getByRole("textbox")).toHaveValue("70");
  await expect(row(dialog, "Width, %").getByRole("textbox")).toHaveValue("30");

  await rows.fill("30");
  await rows.blur();
  await expect(rows).toHaveValue("30");

  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  dialog = await openSettings(page, id, projected);
  await dialog.getByRole("tab", { name: "Inputs", exact: true }).click();
  await expect(row(dialog, "Rows").getByRole("textbox")).toHaveValue("24");
});

test("text panel renders both variants and rolls back on cancel", async ({ page }) => {
  // Variant A: trendline gets the TradingView 50px-row editor.
  const trendline = await createTwoPointDrawing(page, /^Trend line/, "trendline");
  let dialog = await openSettings(page, trendline.id, trendline.projected);
  await dialog.getByRole("tab", { name: "Text", exact: true }).click();
  const trendlineArea = dialog.locator("textarea");
  await expect(trendlineArea).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Bold", exact: true })).toHaveAttribute("aria-pressed", "false");
  await trendlineArea.fill("hello");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => window.__drawingInteractionTest?.clear());

  // Variant B: shape tools get the compact stack; `callout` also exposes alignment.
  const callout = await createTwoPointDrawing(page, /^Text$/, "callout");
  dialog = await openSettings(page, callout.id, callout.projected);
  await dialog.getByRole("tab", { name: "Text", exact: true }).click();
  const calloutArea = dialog.locator("textarea");
  await expect(calloutArea).toHaveCount(1);
  await expect(calloutArea).toHaveValue("");
  await expect(dialog.getByText("Text alignment", { exact: true })).toBeVisible();
  await calloutArea.fill("note");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  dialog = await openSettings(page, callout.id, callout.projected);
  await dialog.getByRole("tab", { name: "Text", exact: true }).click();
  await expect(dialog.locator("textarea")).toHaveValue("");
});

test("template menu resets to tool defaults on the tv variant only", async ({ page }) => {
  // TV variant: the footer menu offers "Apply Defaults" and it really writes the
  // tool's manifest defaults back to the drawing (trendline lineWidth 2).
  const trendline = await createTwoPointDrawing(page, /^Trend line/, "trendline");
  const dialog = await openSettings(page, trendline.id, trendline.projected);

  await dialog.getByRole("button", { name: "Color with thickness" }).click();
  await page.getByRole("button", { name: "4px" }).click();
  await expect
    .poll(async () => (await drawingSnapshot(page)).drawings[0].lineWidth, {
      message: "the width control must write lineWidth 4 before the reset is tested",
    })
    .toBe(4);

  // The colour popover paints a full-screen click-catcher; clicking it closes the
  // popover and leaves the dialog open.
  await page.mouse.click(5, 5);
  await expect(page.getByRole("button", { name: "#f23645" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Template" }).click();
  await expect(dialog.getByRole("button", { name: "Save as template…" })).toBeVisible();
  const applyDefaults = dialog.getByRole("button", { name: "Apply Defaults" });
  await expect(applyDefaults).toBeVisible();
  await applyDefaults.click();
  // Assert the value that reached the drawing, not the menu closing - a menu that
  // closes without writing would pass the weaker check.
  await expect
    .poll(async () => (await drawingSnapshot(page)).drawings[0].lineWidth, {
      message: "Apply Defaults must restore the manifest default lineWidth",
    })
    .toBe(2);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => window.__drawingInteractionTest?.clear());
});

test("plain-text panel keeps its own width and never grows the reset item", async ({ page }) => {
  // priceLabel is a `text` profile tool (tabs Text / Coordinates / Visibility),
  // but unlike text/note/comment/callout it is not in the list whose Settings
  // entry opens the inline editor, so a double click reaches this dialog.
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  await page.getByRole("button", { name: /^Text/ }).first().click();
  await page.locator('[data-drawing-tool-id="priceLabel"]').first().click();
  await page.mouse.click(pane.x + pane.width * 0.45, pane.y + pane.height * 0.5);
  // Creation opens the inline editor and Escape drops an empty object, so type
  // something and commit it by clicking empty canvas first.
  await page.keyboard.type("probe label");
  await page.mouse.click(pane.x + 16, pane.y + 16);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  const created = (await drawingSnapshot(page)).drawings[0];
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.id,
  );
  expect(projected, "the price label must project back to screen coordinates").not.toBeNull();
  await page.mouse.dblclick(projected![0].x, projected![0].y);

  const dialog = page.getByRole("dialog", { name: /settings$/i });
  await expect(dialog).toBeVisible({ timeout: 10_000 });

  // The two dialogs are separate layouts: 380px for the plain-text one, 378px for
  // the TradingView one. Pinning this makes a mistakenly reused layout fail here.
  const box = await dialog.boundingBox();
  expect(box?.width, "the plain-text panel is 380px wide").toBe(380);

  // The panel's own text page must still be live after the body moved out: type,
  // flip Bold, and read both back from the drawing rather than from the DOM.
  const textarea = dialog.locator("textarea");
  await expect(textarea).toBeVisible();
  await textarea.fill("edited label");
  await expect
    .poll(async () => (await drawingSnapshot(page)).drawings[0].text, {
      message: "typing in the text area must write drawing.text",
    })
    .toBe("edited label");
  const bold = dialog.getByRole("button", { name: "Bold", exact: true });
  await expect(bold).toHaveAttribute("aria-pressed", "false");
  await bold.click();
  await expect
    .poll(async () => (await drawingSnapshot(page)).drawings[0].bold, {
      message: "the Bold toggle must write drawing.bold",
    })
    .toBe(true);

  const tabs = dialog.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  for (const label of ["Text", "Coordinates", "Visibility"]) {
    const tab = dialog.getByRole("tab", { name: label, exact: true });
    await expect(tab).toBeVisible();
    await tab.click();
    await expect(tab, `the ${label} tab must become the selected tab`).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }

  // The variant boundary: this footer shares one menu component with the TV
  // dialog, and the reset item must not leak into it.
  await dialog.getByRole("button", { name: "Template" }).click();
  await expect(dialog.getByRole("button", { name: "Save as template…" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply Defaults" })).toHaveCount(0);
});
