import { expect, test } from "@playwright/test";
import { activateCrosshair, drawingSnapshot } from "./drawingInteractionsTestSupport";

test("compact one-click Long position moves from the overlapping entry handles without changing its geometry", async ({ page }) => {
  await page.evaluate(() => window.__chartInteractionTest!.setBarSpacing(1.5));
  await expect.poll(async () =>
    (await page.evaluate(() => window.__chartInteractionTest!.snapshot())).barSpacing,
  ).toBe(1.5);
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const creationPoint = {
    x: pane.x + pane.width * 0.2,
    y: pane.y + pane.height * 0.52,
  };

  const longPositionButtons = page.getByRole("button", {
    name: "Long position",
    exact: true,
  });
  await longPositionButtons.first().click();
  await page.getByRole("button", { name: /^Long position\b/ }).last().click();
  await page.mouse.click(creationPoint.x, creationPoint.y);

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);
  const created = await drawingSnapshot(page);
  const drawing = created.drawings[0];
  expect(drawing.tool).toBe("long");
  expect(drawing.points).toHaveLength(3);

  const projectPosition = () => page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    drawing.id,
  );
  let projected = await projectPosition();
  expect(projected).not.toBeNull();
  const initialWidth = Math.abs(projected![1].x - projected![0].x);
  expect(initialWidth).toBeGreaterThanOrEqual(158);
  expect(projected![1].y).toBeGreaterThan(pane.y);
  expect(projected![1].y).toBeLessThan(pane.y + pane.height);
  expect(projected![2].y).toBeGreaterThan(pane.y);
  expect(projected![2].y).toBeLessThan(pane.y + pane.height);

  await activateCrosshair(page, created.activeTool);

  // First use the exact right-entry handle to create a deterministic 40px
  // compact object, then exercise the ambiguous
  // midpoint that used to be classified as another resize.
  projected = await projectPosition();
  expect(projected).not.toBeNull();
  const [initialEntryLeft, initialTargetRight] = projected!;
  const rightEntryHandle = {
    x: initialTargetRight.x,
    y: initialEntryLeft.y,
  };
  const handleInspection = await page.evaluate(
    ({ x, y }) => window.__drawingInteractionTest!.inspectClientPoint(x, y),
    rightEntryHandle,
  );
  const interactionSnapshot = await drawingSnapshot(page);
  expect(
    handleInspection.insideCanvas,
    JSON.stringify({
      rightEntryHandle,
      projected,
      canvas: interactionSnapshot.canvas,
      creationPoint,
      drawingPoints: drawing.points,
    }),
  ).toBe(true);
  expect(handleInspection.overDrawingUi).toBe(false);
  expect(handleInspection.hits.some((hit) =>
    hit.id === drawing.id && hit.anchorIndex === 4
  )).toBe(true);
  await page.mouse.move(rightEntryHandle.x, rightEntryHandle.y);
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState)
    .toBe("ResizingHandle");
  await page.mouse.move(initialEntryLeft.x + 40, initialEntryLeft.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");

  await expect.poll(async () => {
    const points = await projectPosition();
    return points ? Math.abs(points[1].x - points[0].x) : Number.POSITIVE_INFINITY;
  }).toBeLessThan(52);
  projected = await projectPosition();
  expect(projected).not.toBeNull();
  const [entryLeft, targetRight] = projected!;
  const compactWidth = Math.abs(targetRight.x - entryLeft.x);
  expect(compactWidth).toBeGreaterThan(12);
  const entryCenter = {
    x: (entryLeft.x + targetRight.x) / 2,
    y: entryLeft.y,
  };

  await expect.poll(async () => (await drawingSnapshot(page)).selectedDrawingId)
    .toBe(drawing.id);

  const before = (await drawingSnapshot(page)).drawings[0].points;
  const beforeGeometry = {
    timeWidth: before[1].time - before[0].time,
    stopTimeWidth: before[2].time - before[0].time,
    targetOffset: before[1].price - before[0].price,
    stopOffset: before[2].price - before[0].price,
  };

  await page.mouse.move(entryCenter.x, entryCenter.y);
  await page.mouse.down();
  await expect.poll(async () => (await drawingSnapshot(page)).machineState)
    .toBe("MovingDrawing");
  expect((await drawingSnapshot(page)).machineState).not.toBe("ResizingHandle");
  await page.mouse.move(entryCenter.x + 52, entryCenter.y + 28, { steps: 4 });
  await page.mouse.up();

  await expect.poll(async () => (await drawingSnapshot(page)).machineState).toBe("Idle");
  const after = (await drawingSnapshot(page)).drawings[0].points;
  expect(after).not.toEqual(before);
  expect(after[1].time - after[0].time).toBe(beforeGeometry.timeWidth);
  expect(after[2].time - after[0].time).toBe(beforeGeometry.stopTimeWidth);
  expect(after[1].price - after[0].price).toBeCloseTo(beforeGeometry.targetOffset, 10);
  expect(after[2].price - after[0].price).toBeCloseTo(beforeGeometry.stopOffset, 10);
});

test("placing Long and Short positions keeps Chart open and explains the prepared Trade ticket", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const plans = [
    { name: "Long position", tool: "long", title: "Long ticket prepared", x: 0.32 },
    { name: "Short position", tool: "short", title: "Short ticket prepared", x: 0.62 },
  ] as const;

  for (const [index, plan] of plans.entries()) {
    await page.getByRole("button", { name: "Long position", exact: true }).first().click();
    await page.getByRole("button", { name: new RegExp(`^${plan.name}\\b`) }).last().click();
    await page.mouse.click(
      pane.x + pane.width * plan.x,
      pane.y + pane.height * 0.5,
    );

    await expect.poll(async () => (await drawingSnapshot(page)).drawings[index]?.tool)
      .toBe(plan.tool);
    await expect(page.getByRole("button", { name: "Chart", exact: true }))
      .toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Trade", exact: true }))
      .not.toHaveAttribute("aria-current", "page");

    const toast = page.locator("[data-toast]").filter({ hasText: plan.title });
    await expect(toast).toBeVisible();
    await expect(toast).toContainText("No order was submitted.");
    await expect(toast).toContainText("open Trade when you’re ready");
  }
});

test("one-click Long position stays visible near the pane right and top edges", async ({ page }) => {
  await page.evaluate(() => window.__chartInteractionTest!.setBarSpacing(1.5));
  await expect.poll(async () =>
    (await page.evaluate(() => window.__chartInteractionTest!.snapshot())).barSpacing,
  ).toBe(1.5);
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const creationPoint = {
    x: pane.x + pane.width * 0.9,
    y: pane.y + pane.height * 0.08,
  };

  await page.getByRole("button", { name: "Long position", exact: true }).first().click();
  await page.getByRole("button", { name: /^Long position\b/ }).last().click();
  await page.mouse.click(creationPoint.x, creationPoint.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(1);

  const created = await drawingSnapshot(page);
  const drawing = created.drawings[0];
  const projected = await page.evaluate(
    (id) => window.__drawingInteractionTest!.projectDrawing(id),
    drawing.id,
  );
  expect(projected).not.toBeNull();
  const [entry, target, stop] = projected!;
  const canvasRight = created.canvas.x + created.canvas.width;
  expect(target.x - entry.x).toBeGreaterThan(12);
  expect(target.x).toBeLessThanOrEqual(canvasRight - 8);
  expect(target.y).toBeGreaterThanOrEqual(pane.y);
  expect(target.y).toBeLessThanOrEqual(pane.y + pane.height);
  expect(stop.y).toBeGreaterThanOrEqual(pane.y);
  expect(stop.y).toBeLessThanOrEqual(pane.y + pane.height);
});
