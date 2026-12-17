import { expect, test, type Page } from "@playwright/test";
import { activateCrosshair, drawingSnapshot } from "./drawingInteractionsTestSupport";

async function exerciseTrendlineTransaction(page: Page) {
  await page.evaluate(() => window.__drawingInteractionTest!.clear());
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.65 };
  const end = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.35 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  const created = await drawingSnapshot(page);
  expect(created.drawings[0].tool).toBe("trendline");
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.drawings[0].id,
  );
  expect(projected).not.toBeNull();
  const [projectedStart, projectedEnd] = projected!;
  const selectionPoint = {
    x: projectedStart.x + (projectedEnd.x - projectedStart.x) * 0.75,
    y: projectedStart.y + (projectedEnd.y - projectedStart.y) * 0.75,
  };

  await activateCrosshair(page, created.activeTool);
  // The midpoint owns inline text editing, so selection and drag deliberately
  // use body points away from that overlay.
  await page.mouse.click(selectionPoint.x, selectionPoint.y);
  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId)
    .not.toBeNull();

  const selectedProjection = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    created.drawings[0].id,
  );
  const [selectedStart, selectedEnd] = selectedProjection!;
  const dragPoint = {
    x: selectedStart.x + (selectedEnd.x - selectedStart.x) * 0.18,
    y: selectedStart.y + (selectedEnd.y - selectedStart.y) * 0.18,
  };
  const pointInspection = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
    dragPoint,
  );
  expect(pointInspection.insideCanvas).toBe(true);
  expect(pointInspection.overDrawingUi).toBe(false);
  expect(pointInspection.hits.some((hit) => hit.id === created.drawings[0].id)).toBe(true);

  const beforeMove = (await drawingSnapshot(page)).drawings[0].points;
  await page.mouse.move(dragPoint.x, dragPoint.y);
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState)
    .toBe("MovingDrawing");
  await page.mouse.move(dragPoint.x + 48, dragPoint.y + 24, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points)
    .not.toEqual(beforeMove);
  const afterMove = (await drawingSnapshot(page)).drawings[0].points;

  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points)
    .toEqual(beforeMove);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[0].points)
    .toEqual(afterMove);

  await page.keyboard.press("Delete");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
}

test("trendline transaction is stable and preserves chart interaction", async ({ page }) => {
  test.setTimeout(120_000);
  for (let iteration = 0; iteration < 3; iteration++) {
    await exerciseTrendlineTransaction(page);
  }

  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const beforeZoom = chart.viewport.revision;
  await page.mouse.move(pane.x + pane.width * 0.5, pane.y + pane.height * 0.5);
  await page.mouse.wheel(0, -400);
  await expect.poll(async () =>
    page.evaluate(() => window.__chartInteractionTest!.snapshot().viewport.revision),
  ).toBeGreaterThan(beforeZoom);
});

test("creation cancellation and explicit freeform completion are transactional", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.25, y: pane.y + pane.height * 0.6 };
  const second = { x: pane.x + pane.width * 0.55, y: pane.y + pane.height * 0.35 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  await page.mouse.click(first.x, first.y);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Drawing");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  expect((await drawingSnapshot(page)).drawings).toHaveLength(0);
  expect((await drawingSnapshot(page)).activeTool).toBe("crosshair");

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Path\b/ }).click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.click(second.x, second.y);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Drawing");
  await page.mouse.click(second.x + 20, second.y + 20, { button: "right" });
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  expect((await drawingSnapshot(page)).drawings[0].tool).toBe("path");

  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  await page.evaluate(() => window.__drawingInteractionTest!.clear());
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Triangle\b/ }).click();
  await page.mouse.click(first.x, first.y);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Drawing");
  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  expect((await drawingSnapshot(page)).drawings).toHaveLength(0);
});

test("rectangle completion releases one-shot creation before hover movement", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.24, y: pane.y + pane.height * 0.68 };
  const second = { x: pane.x + pane.width * 0.56, y: pane.y + pane.height * 0.38 };
  const hover = { x: pane.x + pane.width * 0.76, y: pane.y + pane.height * 0.2 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if ((await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.move(second.x, second.y, { steps: 4 });
  await page.mouse.click(second.x, second.y);

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
  const committed = (await drawingSnapshot(page)).drawings[0].points;

  await page.mouse.move(hover.x, hover.y, { steps: 8 });
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  const afterHover = await drawingSnapshot(page);
  expect(afterHover.machineState).toBe("Idle");
  expect(afterHover.activeTool).toBe("crosshair");
  expect(afterHover.drawings).toHaveLength(1);
  expect(afterHover.drawings[0].points).toEqual(committed);
});

test("keep-drawing rectangle waits for a new pointerdown after commit", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.22, y: pane.y + pane.height * 0.7 };
  const second = { x: pane.x + pane.width * 0.5, y: pane.y + pane.height * 0.42 };
  const hover = { x: pane.x + pane.width * 0.74, y: pane.y + pane.height * 0.22 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if (!(await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.move(second.x, second.y, { steps: 4 });
  await page.mouse.click(second.x, second.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("rectangle");

  await page.mouse.move(hover.x, hover.y, { steps: 8 });
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  const afterHover = await drawingSnapshot(page);
  expect(afterHover.machineState).toBe("Idle");
  expect(afterHover.drawings).toHaveLength(1);

  await keepDrawing.click();
});

test("keep-drawing does not reuse the finishing pointer for another rectangle", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.2, y: pane.y + pane.height * 0.72 };
  const second = { x: pane.x + pane.width * 0.48, y: pane.y + pane.height * 0.44 };
  const whileHeld = { x: pane.x + pane.width * 0.74, y: pane.y + pane.height * 0.22 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if (!(await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.move(second.x, second.y, { steps: 4 });
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await page.mouse.move(whileHeld.x, whileHeld.y, { steps: 8 });
  await page.mouse.up();
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));

  const afterRelease = await drawingSnapshot(page);
  expect(afterRelease.drawings).toHaveLength(1);
  expect(afterRelease.machineState).toBe("Idle");
  expect(afterRelease.activeTool).toBe("rectangle");
  await keepDrawing.click();
});

test("rectangle commit does not reopen creation while the finishing pointer is held", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const first = { x: pane.x + pane.width * 0.2, y: pane.y + pane.height * 0.72 };
  const second = { x: pane.x + pane.width * 0.48, y: pane.y + pane.height * 0.44 };
  const whileHeld = { x: pane.x + pane.width * 0.72, y: pane.y + pane.height * 0.24 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if ((await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.click(first.x, first.y);
  await page.mouse.move(second.x, second.y, { steps: 4 });
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  await page.mouse.move(whileHeld.x, whileHeld.y, { steps: 8 });
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  expect((await drawingSnapshot(page)).drawings).toHaveLength(1);
  expect((await drawingSnapshot(page)).machineState).toBe("Idle");
  await page.mouse.up();
});

test("rectangle drag-release commits and exits creation mode", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.22, y: pane.y + pane.height * 0.7 };
  const end = { x: pane.x + pane.width * 0.58, y: pane.y + pane.height * 0.34 };
  const hover = { x: pane.x + pane.width * 0.78, y: pane.y + pane.height * 0.2 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if ((await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
  const committed = (await drawingSnapshot(page)).drawings[0].points;

  await page.mouse.move(hover.x, hover.y, { steps: 8 });
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  const afterHover = await drawingSnapshot(page);
  expect(afterHover.drawings).toHaveLength(1);
  expect(afterHover.machineState).toBe("Idle");
  expect(afterHover.drawings[0].points).toEqual(committed);
});

test("two-point drag follows owned pointer when buttons telemetry is zero", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.26, y: pane.y + pane.height * 0.66 };
  const end = { x: pane.x + pane.width * 0.62, y: pane.y + pane.height * 0.3 };
  const keepDrawing = page.getByRole("button", { name: "Keep drawing", exact: true });
  if ((await keepDrawing.getAttribute("class"))?.includes("bg-brand/10")) {
    await keepDrawing.click();
  }

  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    target?.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      buttons: 0,
      pressure: 0,
      clientX: x,
      clientY: y,
    }));
    target?.dispatchEvent(new PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      buttons: 0,
      pressure: 0,
      clientX: x,
      clientY: y,
    }));
  }, end);
  await page.mouse.up();

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe("crosshair");
});

test("eraser is undoable and pass-through modes never start creation", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const start = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.62 };
  const end = { x: pane.x + pane.width * 0.58, y: pane.y + pane.height * 0.32 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Eraser\b/ }).click();
  await page.mouse.click(
    start.x + (end.x - start.x) * 0.75,
    start.y + (end.y - start.y) * 0.75,
  );
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).click();
  await page.mouse.click(start.x, start.y);
  const snapshot = await drawingSnapshot(page);
  expect(snapshot.machineState).toBe("Idle");
  expect(snapshot.drawings).toHaveLength(1);
});
