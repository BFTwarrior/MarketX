import { expect, test } from "@playwright/test";
import { drawingSnapshot } from "./drawingInteractionsTestSupport";

test("shared color picker shields canvas input and repaints a selected shape", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.68 };
  const end = { x: pane.x + pane.width * 0.56, y: pane.y + pane.height * 0.48 };

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  const before = await page.locator("[data-drawing-canvas]").evaluate(
    (canvas: HTMLCanvasElement) => canvas.toDataURL(),
  );
  const toolbar = page.locator("[data-drawing-toolbar][data-chart-popup]");
  await toolbar.getByRole("button", { name: "Line color", exact: true }).click();
  const colorPopover = page.locator("[data-color-popover][data-drawing-toolbar-popover]");
  await expect(colorPopover).toHaveAttribute("data-chart-ui", "true");
  await colorPopover.getByRole("button", { name: "Add custom color", exact: true }).click();
  await expect(colorPopover).toHaveAttribute("data-color-picker-view", "custom");
  await colorPopover.getByRole("textbox", { name: "Custom color hex", exact: true }).fill("#123abc");
  await colorPopover.getByRole("button", { name: "Add", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.color).toBe("#123abc");

  const selectedAfterCustomColor = await drawingSnapshot(page);
  expect(selectedAfterCustomColor.selectedDrawingId).toBe(selectedAfterCustomColor.drawings[0].id);
  expect(selectedAfterCustomColor.drawings).toHaveLength(1);

  await toolbar.getByRole("button", { name: "Background color", exact: true }).click();
  const fillPopover = page.locator("[data-color-popover][data-drawing-toolbar-popover]");
  await fillPopover.getByRole("button", { name: "Use #ff9800", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.fillColor).toBe("#ff9800");

  await toolbar.getByRole("button", { name: "Background color", exact: true }).click();
  await page.locator("[data-color-popover] input[aria-label='Opacity percent']").fill("45");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.opacity).toBe(0.45);
  await expect.poll(async () => page.locator("[data-drawing-canvas]").evaluate(
    (canvas: HTMLCanvasElement) => canvas.toDataURL(),
  )).not.toBe(before);
});

test("selected drawing keeps its object color control after removing the global palette", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.68 };
  const end = { x: pane.x + pane.width * 0.56, y: pane.y + pane.height * 0.48 };

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  const drawing = (await drawingSnapshot(page)).drawings[0];
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId).toBe(drawing.id);

  const toolbar = page.locator(`[data-drawing-toolbar-for="${drawing.id}"]`);
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole("button", { name: "Line color", exact: true }).click();
  const colorPopover = page.locator("[data-color-popover][data-drawing-toolbar-popover]");
  await expect(colorPopover).toBeVisible();
  await colorPopover.getByRole("button", { name: "Use #ff9800", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.color).toBe("#ff9800");
});

test("shared coordinate editor updates anchors in one undoable transaction", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.65 };
  const end = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.35 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  const created = await drawingSnapshot(page);
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.drawings[0].id,
  );
  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  await page.mouse.click(
    projected![0].x + (projected![1].x - projected![0].x) * 0.75,
    projected![0].y + (projected![1].y - projected![0].y) * 0.75,
  );
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Trendline settings" });
  await dialog.getByRole("tab", { name: "Coordinates", exact: true }).click();
  // Capture the state the settings transaction actually opened with. Drawing
  // persistence may canonicalize click-projected floats between creation and
  // opening the editor by a few ULPs.
  const original = (await drawingSnapshot(page)).drawings[0].points;
  const nextPrice = original[0].price + 1.25;
  const nextTime = original[0].time + 60;
  await dialog.getByRole("spinbutton", { name: "Point 1 price", exact: true }).fill(String(nextPrice));
  await dialog.getByRole("spinbutton", { name: "Point 1 price", exact: true }).press("Enter");
  await dialog.getByRole("spinbutton", { name: "Point 1 Unix time", exact: true }).fill(String(nextTime));
  await dialog.getByRole("spinbutton", { name: "Point 1 Unix time", exact: true }).press("Enter");
  await dialog.getByRole("button", { name: "Ok", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points[0])
    .toEqual({ time: nextTime, price: nextPrice });
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points).toEqual(original);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points[0])
    .toEqual({ time: nextTime, price: nextPrice });
});

test("keep drawing creates consecutive objects and survives reload", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points = [
    { x: pane.x + pane.width * 0.2, y: pane.y + pane.height * 0.7 },
    { x: pane.x + pane.width * 0.4, y: pane.y + pane.height * 0.45 },
    { x: pane.x + pane.width * 0.5, y: pane.y + pane.height * 0.65 },
    { x: pane.x + pane.width * 0.7, y: pane.y + pane.height * 0.35 },
  ];

  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  await keepDrawing.click();
  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  for (const point of points) await page.mouse.click(point.x, point.y);

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(2);
  expect((await drawingSnapshot(page)).activeTool).toBe("trendline");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest));
  await expect(page.getByRole("button", { name: "Keep drawing", exact: true }))
    .toHaveClass(/text-brand/);
});

test("confirmed settings become the persisted default for the same tool", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.25, y: pane.y + pane.height * 0.65 };
  const end = { x: pane.x + pane.width * 0.55, y: pane.y + pane.height * 0.4 };

  const selectTrendline = async () => {
    await page.getByRole("button", { name: "Trend line", exact: true }).click();
    await page.getByRole("button", { name: /^Trendline\b/ }).click();
  };
  await selectTrendline();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  const created = await drawingSnapshot(page);
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.drawings[0].id,
  );
  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  await page.mouse.click(
    projected![0].x + (projected![1].x - projected![0].x) * 0.75,
    projected![0].y + (projected![1].y - projected![0].y) * 0.75,
  );
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Trendline settings" });
  await dialog.getByRole("button", { name: "Line style", exact: true }).click();
  const width = dialog.getByRole("slider", { name: "Line width", exact: true });
  await width.fill("4");
  await dialog.getByRole("button", { name: "Ok", exact: true }).click();

  await page.evaluate(() => window.__drawingInteractionTest!.clear());
  await selectTrendline();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.lineWidth).toBe(4);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest));
  await page.evaluate(() => window.__drawingInteractionTest!.clear());
  await selectTrendline();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.lineWidth).toBe(4);
});

test("strong OHLC magnet snaps creation and Ctrl temporarily disables it", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.37, y: pane.y + pane.height * 0.43 };
  const second = { x: pane.x + pane.width * 0.61, y: pane.y + pane.height * 0.57 };

  await page.getByRole("button", { name: "Magnet mode", exact: true }).click();
  await page.getByRole("button", { name: "Strong magnet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Magnet: Strong", exact: true }))
    .toHaveClass(/text-brand/);

  const chooseHorizontal = async () => {
    await page.getByRole("button", { name: "Trend line", exact: true }).click();
    await page.getByRole("button", { name: /^Horizontal line\b/ }).click();
  };
  const expectedStrong = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.magnetPointsAtClient(x, y).strong,
    first,
  );
  await chooseHorizontal();
  await page.mouse.click(first.x, first.y);
  await expect.poll(async () => {
    const point = (await drawingSnapshot(page)).drawings[0]?.points[0];
    return point && expectedStrong
      ? point.time === expectedStrong.time && Math.abs(point.price - expectedStrong.price) < 0.00001
      : false;
  }).toBe(true);

  await page.evaluate(() => window.__drawingInteractionTest!.clear());
  const expectedRaw = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.magnetPointsAtClient(x, y).raw,
    second,
  );
  await chooseHorizontal();
  await page.keyboard.down("Control");
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up("Control");
  await expect.poll(async () => {
    const point = (await drawingSnapshot(page)).drawings[0]?.points[0];
    return point && expectedRaw
      ? point.time === expectedRaw.time && Math.abs(point.price - expectedRaw.price) < 0.00001
      : false;
  }).toBe(true);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest));
  await expect(page.getByRole("button", { name: "Magnet: Strong", exact: true }))
    .toHaveClass(/text-brand/);
});

test("interval visibility settings filter drawings and quick presets update the model", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.65 };
  const end = { x: pane.x + pane.width * 0.58, y: pane.y + pane.height * 0.38 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.locator('[data-drawing-tool-id="trendline"]').click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  const created = await drawingSnapshot(page);
  const id = created.drawings[0].id;
  const projected = await page.evaluate(
    (drawingId) => window.__drawingInteractionTest!.projectDrawing(drawingId),
    id,
  );
  const body = {
    x: projected![0].x + (projected![1].x - projected![0].x) * 0.75,
    y: projected![0].y + (projected![1].y - projected![0].y) * 0.75,
  };

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  await page.mouse.click(body.x, body.y);

  // The Visibility tab now edits TradingView-style bands. The old "Current
  // interval" preset button no longer exists inside the dialog; presets live
  // in the drawing context menu as "Intervals: ..." actions.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Trendline settings" });
  await dialog.getByRole("tab", { name: "Visibility", exact: true }).click();
  await expect(dialog.locator("[data-interval-visibility]")).toBeVisible();
  await dialog.getByRole("button", { name: "Ok", exact: true }).click();

  await page.getByTestId("price-chart-root").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Intervals: Current interval", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.intervalVisibility)
    .toEqual({ timeframes: ["15m"] });

  await page.getByTestId("price-chart-root").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Intervals: Current and above", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.intervalVisibility)
    .toEqual({ timeframes: ["15m", "30m", "45m", "1H", "2H", "3H", "4H", "1D", "1W", "1M"] });

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const reopened = page.getByRole("dialog", { name: "Trendline settings" });
  await reopened.getByRole("tab", { name: "Visibility", exact: true }).click();
  await expect(reopened.locator("[data-interval-visibility]")).toBeVisible();
  await reopened.getByRole("button", { name: "Ok", exact: true }).click();
  await page.getByTestId("price-chart-root").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Intervals: Current interval", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0]?.intervalVisibility)
    .toEqual({ timeframes: ["15m"] });

  await page.evaluate(() => window.__drawingInteractionTest!.changeTimeframe("1H"));
  await expect.poll(async () => (await drawingSnapshot(page)).visibleDrawingIds).toEqual([]);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId).toBeNull();

  await page.evaluate(() => window.__drawingInteractionTest!.changeTimeframe("15m"));
  await expect.poll(async () => (await drawingSnapshot(page)).visibleDrawingIds).toEqual([id]);
});
