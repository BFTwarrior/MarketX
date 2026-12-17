import { expect, test } from "@playwright/test";
import { drawingSnapshot } from "./drawingInteractionsTestSupport";

test("rectangle resize and generic double-click settings preserve chart state", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = {
    x: pane.x + pane.width * 0.28,
    y: pane.y + pane.height * 0.68,
  };
  const second = {
    x: pane.x + pane.width * 0.62,
    y: pane.y + pane.height * 0.38,
  };

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.click(second.x, second.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  let snapshot = await drawingSnapshot(page);
  const drawingId = snapshot.drawings[0].id;
  const originalPoints = snapshot.drawings[0].points;
  if (snapshot.activeTool !== "crosshair") {
    await page.getByRole("button", { name: "Cursor", exact: true }).click();
    await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  }
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    drawingId,
  );
  expect(projected).toHaveLength(2);

  // Select the drawing, then resize through one of the virtual corner handles.
  await page.mouse.click(
    projected![0].x + (projected![1].x - projected![0].x) * 0.25,
    projected![0].y + (projected![1].y - projected![0].y) * 0.25,
  );
  await expect.poll(async () =>
    (await drawingSnapshot(page)).selectedDrawingId
  ).toBe(drawingId);
  const handleHit = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
    projected![0],
  );
  expect(handleHit.overDrawingUi).toBe(false);
  expect(
    handleHit.hits.some((hit) =>
      hit.id === drawingId && hit.anchorIndex != null && hit.anchorIndex >= 0
    ),
  ).toBe(true);
  await page.mouse.move(projected![0].x, projected![0].y);
  await page.mouse.down();
  await expect.poll(async () =>
    (await drawingSnapshot(page)).machineState
  ).toBe("ResizingHandle");
  await page.mouse.move(projected![0].x - 30, projected![0].y + 24, {
    steps: 4,
  });
  await page.mouse.up();
  await expect.poll(async () =>
    (await drawingSnapshot(page)).history.lastUndoLabel
  ).toBe("Move Drawing");
  snapshot = await drawingSnapshot(page);
  expect(snapshot.drawings).toHaveLength(1);
  expect(snapshot.drawings[0].points).not.toEqual(originalPoints);

  const resized = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    drawingId,
  );
  const body = {
    x: resized![0].x + (resized![1].x - resized![0].x) * 0.25,
    y: resized![0].y + (resized![1].y - resized![0].y) * 0.25,
  };
  const drawingBeforeDoubleClick = await drawingSnapshot(page);
  const chartBeforeDoubleClick = await page.evaluate(() =>
    window.__chartInteractionTest!.snapshot()
  );
  await page.mouse.dblclick(body.x, body.y);

  await expect(
    page.getByRole("dialog", { name: "Rectangle settings" }),
  ).toBeVisible();
  const drawingAfterDoubleClick = await drawingSnapshot(page);
  const chartAfterDoubleClick = await page.evaluate(() =>
    window.__chartInteractionTest!.snapshot()
  );
  expect(drawingAfterDoubleClick.drawings).toEqual(
    drawingBeforeDoubleClick.drawings,
  );
  expect(drawingAfterDoubleClick.history).toEqual(
    drawingBeforeDoubleClick.history,
  );
  expect(drawingAfterDoubleClick.machineState).toBe("Idle");
  expect(chartAfterDoubleClick.visibleTimeRange).toEqual(
    chartBeforeDoubleClick.visibleTimeRange,
  );
  expect(chartAfterDoubleClick.barSpacing).toBe(
    chartBeforeDoubleClick.barSpacing,
  );
  expect(chartAfterDoubleClick.priceScaleRanges).toEqual(
    chartBeforeDoubleClick.priceScaleRanges,
  );
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Rectangle settings" }),
  ).toHaveCount(0);
});

test("rectangle creation returns to selection mode without an extra tool click", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.68 };
  const second = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.38 };

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.click(second.x, second.y);

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
});

test("rectangle hover exposes its toolbar and interactive cursor without clicking", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.68 };
  const second = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.38 };

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.click(second.x, second.y);
  const drawing = (await drawingSnapshot(page)).drawings[0];
  expect(drawing).toBeTruthy();
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
  const empty = {
    x: pane.x + pane.width * 0.92,
    y: pane.y + pane.height * 0.12,
  };
  await page.mouse.click(empty.x, empty.y);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId).toBeNull();

  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    drawing.id,
  );
  expect(projected).toHaveLength(2);
  const center = {
    x: (projected![0].x + projected![1].x) / 2,
    y: (projected![0].y + projected![1].y) / 2,
  };
  await page.mouse.move(center.x, center.y);

  const toolbar = page.locator(`[data-drawing-toolbar-for="${drawing.id}"]`);
  await expect(toolbar).toBeVisible();
  await expect.poll(async () => page.evaluate(() =>
    document.querySelector("[data-cursor-mode-overlay]")?.parentElement?.style.cursor,
  )).toBe("grab");

  const colorButton = toolbar.getByRole("button", { name: "Line color" });
  const normalBackground = await colorButton.evaluate((element) =>
    getComputedStyle(element).backgroundColor,
  );
  await colorButton.hover();
  await expect.poll(() => colorButton.evaluate((element) =>
    getComputedStyle(element).backgroundColor,
  )).not.toBe(normalBackground);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 12, center.y + 6, { steps: 2 });
  await expect.poll(async () => page.evaluate(() =>
    document.querySelector("[data-cursor-mode-overlay]")?.parentElement?.style.cursor,
  )).toBe("grabbing");
  await page.mouse.up();
});

test("save-template dialog validates, saves, reselects, and deletes a preset", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.65 };
  const end = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.35 };
  const presetName = "Browser behavior preset";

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

  const templates = page.getByRole("button", { name: "Templates", exact: true });
  await templates.click();
  await page.getByRole("button", { name: /Save as template/ }).click();
  let dialog = page.getByRole("dialog", { name: "Save drawing template" });
  await expect(dialog).toBeVisible();
  const nameInput = dialog.getByRole("textbox", { name: "New template name" });
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await nameInput.fill(`  ${presetName}  `);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await templates.click();
  await expect(page.getByRole("button", { name: presetName, exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Save as template/ }).click();
  dialog = page.getByRole("dialog", { name: "Save drawing template" });
  await dialog.getByRole("button", { name: "Show saved templates" }).click();
  await dialog.getByRole("button", { name: presetName, exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "New template name" })).toHaveValue(presetName);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await templates.click();
  await page.getByRole("button", { name: `Delete ${presetName}` }).click();
  await templates.click();
  await templates.click();
  await expect(page.getByRole("button", { name: presetName, exact: true })).toHaveCount(0);
});
