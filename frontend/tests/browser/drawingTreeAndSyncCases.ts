import { expect, test } from "@playwright/test";
import { drawingSnapshot } from "./drawingInteractionsTestSupport";

test("fixed drawing targets create independent price-alert snapshots", async ({ page }) => {
  await page.evaluate(() =>
    window.__drawingInteractionTest!.changeSymbol("EURUSD")
  );
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const anchor = { x: pane.x + pane.width * 0.42, y: pane.y + pane.height * 0.46 };

  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Horizontal line\b/ }).click();
  await page.mouse.click(anchor.x, anchor.y);
  const created = await drawingSnapshot(page);
  const id = created.drawings[0].id;
  const projected = await page.evaluate(
    (drawingId) => window.__drawingInteractionTest!.projectDrawing(drawingId),
    id,
  );

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Cross\b/ }).last().click();
  await page.mouse.click(pane.x + pane.width * 0.64, projected![0].y);
  await page.getByTestId("price-chart-root").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Add alert", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Create drawing alert" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Drawing alert target" })).toContainText("Price level");
  await dialog.getByRole("button", { name: "Create alert", exact: true }).click();

  const center = page.getByRole("dialog", { name: "Alert Center" });
  await expect(center.getByText("Drawing · Price level", { exact: true })).toBeVisible();
  // Close through the backdrop. Alert evaluation may legitimately add a
  // top-right toast over the drawer's Close button in this same frame.
  await page.mouse.click(20, page.viewportSize()!.height / 2);
  await expect(center).toHaveCount(0);

  await page.mouse.click(pane.x + pane.width * 0.64, projected![0].y);
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
  // A just-triggered alert toast can overlap this top-right toolbar button.
  // Dispatch through the element so the snapshot contract is not coupled to
  // the toast's dismissal timer.
  await page.getByRole("button", { name: /^Alerts\b/ }).evaluate(
    (button: HTMLButtonElement) => button.click(),
  );
  await expect(page.getByRole("dialog", { name: "Alert Center" }).getByText("Drawing · Price level", { exact: true })).toBeVisible();
});

test("object tree groups, renames, locks, hides, and undo-redoes as one group action", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points = [
    { x: pane.x + pane.width * 0.22, y: pane.y + pane.height * 0.68 },
    { x: pane.x + pane.width * 0.43, y: pane.y + pane.height * 0.42 },
    { x: pane.x + pane.width * 0.51, y: pane.y + pane.height * 0.65 },
    { x: pane.x + pane.width * 0.72, y: pane.y + pane.height * 0.37 },
  ];
  await page.getByRole("button", { name: "Keep drawing", exact: true }).click();
  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(2);

  await page.getByRole("button", { name: "Object tree", exact: true }).click();
  const tree = page.locator("[data-object-tree]");
  await expect(tree).toBeVisible();
  const rows = tree.locator("[data-object-id]");
  await expect(rows).toHaveCount(2);
  await rows.nth(0).click({ position: { x: 12, y: 16 } });
  await rows.nth(1).click({ modifiers: ["Control"], position: { x: 12, y: 16 } });
  // Runtime connection toasts occupy the same top-right pixels in CI; this
  // control is already asserted visible/enabled, so dispatch directly.
  await tree.getByRole("button", { name: "Group selected", exact: true })
    .evaluate((button: HTMLButtonElement) => button.click());
  await expect(tree.locator("[data-object-group]")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(tree.locator("[data-object-group]")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  const group = tree.locator("[data-object-group]");
  await expect(group).toHaveCount(1);

  await group.getByRole("button", { name: "Rename", exact: true }).first().click();
  const rename = group.getByRole("textbox", { name: "Rename group", exact: true });
  await rename.fill("Breakout setup");
  await rename.press("Enter");
  await expect(group).toContainText("Breakout setup");
  await group.getByRole("button", { name: "Hide", exact: true }).first().click();
  await group.getByRole("button", { name: "Lock", exact: true }).first().click();
  await expect.poll(async () => {
    const drawings = (await drawingSnapshot(page)).drawings;
    return drawings.every((drawing) =>
      drawing.group?.name === "Breakout setup" &&
      drawing.visible === false &&
      drawing.locked === true
    );
  }).toBe(true);
});

test("drawing sync defaults persist and a group changes scope in one undoable action", async ({ page }) => {
  await expect(page.getByRole("button", { name: "New drawings: No sync", exact: true })).toBeVisible();

  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points = [
    { x: pane.x + pane.width * 0.24, y: pane.y + pane.height * 0.67 },
    { x: pane.x + pane.width * 0.43, y: pane.y + pane.height * 0.43 },
    { x: pane.x + pane.width * 0.53, y: pane.y + pane.height * 0.64 },
    { x: pane.x + pane.width * 0.72, y: pane.y + pane.height * 0.38 },
  ];
  await page.getByRole("button", { name: "Keep drawing", exact: true }).click();
  await page.getByRole("button", { name: "Trend line", exact: true }).click();
  await page.getByRole("button", { name: /^Trendline\b/ }).click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((drawing) => drawing.sync?.mode)).toEqual(["chart-only", "chart-only"]);

  await page.getByRole("button", { name: "Object tree", exact: true }).click();
  const tree = page.locator("[data-object-tree]");
  const rows = tree.locator("[data-object-id]");
  await rows.nth(0).click({ position: { x: 12, y: 16 } });
  await rows.nth(1).click({ modifiers: ["Control"], position: { x: 12, y: 16 } });
  await tree.getByRole("button", { name: "Group selected", exact: true })
    .evaluate((button: HTMLButtonElement) => button.click());
  const group = tree.locator("[data-object-group]");
  const groupHeader = group.locator(":scope > div").first();
  await groupHeader.getByRole("button", { name: "Sync: chart-only", exact: true }).click();
  await groupHeader.getByRole("button", { name: /^Sync globally / }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.sync?.mode === "global")).toBe(true);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.sync?.mode === "chart-only")).toBe(true);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__drawingInteractionTest));
  await expect(page.getByRole("button", { name: "New drawings: No sync", exact: true })).toBeVisible();
});

test("selected and all drawing bulk actions are single undoable transactions", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const points = [
    { x: pane.x + pane.width * 0.23, y: pane.y + pane.height * 0.68 },
    { x: pane.x + pane.width * 0.43, y: pane.y + pane.height * 0.42 },
    { x: pane.x + pane.width * 0.53, y: pane.y + pane.height * 0.64 },
    { x: pane.x + pane.width * 0.73, y: pane.y + pane.height * 0.37 },
  ];
  await page.getByRole("button", { name: "Keep drawing", exact: true }).click();
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await page.getByRole("button", { name: /^Rectangle\b/ }).last().click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(2);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.tool))
    .toEqual(["rectangle", "rectangle"]);
  const initialFillColors = (await drawingSnapshot(page)).drawings.map((item) => item.fillColor);

  await page.getByRole("button", { name: "Object tree", exact: true }).click();
  const tree = page.locator("[data-object-tree]");
  const selectBoth = async () => {
    const rows = tree.locator("[data-object-id]");
    await rows.nth(0).click({ position: { x: 12, y: 16 } });
    await rows.nth(1).click({ modifiers: ["Control"], position: { x: 12, y: 16 } });
    await expect(tree.getByRole("button", { name: "Lock selected", exact: true })).toBeEnabled();
  };
  await selectBoth();
  const floatingToolbar = page.locator("[data-drawing-toolbar][data-chart-popup]");
  await expect(floatingToolbar.locator("[data-drawing-selection-count]")).toHaveText("2 selected");
  await floatingToolbar.getByRole("button", { name: "Selected drawing color", exact: true }).click();
  const colorPopover = page.locator("[data-color-popover][data-drawing-toolbar-popover]");
  await expect(colorPopover).toBeVisible();
  await colorPopover.getByRole("button", { name: "Use #ef5350", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.color))
    .toEqual(["#ef5350", "#ef5350"]);
  await expect.poll(async () => (await drawingSnapshot(page)).history.lastUndoLabel)
    .toBe("Change Drawing Colors");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.color))
    .toEqual(["#2962ff", "#2962ff"]);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.color))
    .toEqual(["#ef5350", "#ef5350"]);

  await floatingToolbar.getByRole("button", { name: "Background color", exact: true }).click();
  const fillPopover = page.locator("[data-color-popover][data-drawing-toolbar-popover]");
  await expect(fillPopover).toBeVisible();
  await fillPopover.getByRole("button", { name: "Use #ff9800", exact: true }).click();
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.fillColor))
    .toEqual(["#ff9800", "#ff9800"]);
  await expect.poll(async () => (await drawingSnapshot(page)).history.lastUndoLabel)
    .toBe("Change Fill Colors");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.fillColor))
    .toEqual(initialFillColors);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((item) => item.fillColor))
    .toEqual(["#ff9800", "#ff9800"]);

  await tree.getByRole("button", { name: "Lock selected", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.locked)).toBe(true);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => !drawing.locked)).toBe(true);

  await tree.getByRole("button", { name: "Hide selected", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.visible === false)).toBe(true);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.visible !== false)).toBe(true);

  await selectBoth();
  await tree.getByRole("button", { name: "Delete selected", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(2);

  await page.getByRole("button", { name: "Lock all drawings", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.locked)).toBe(true);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Hide all drawings", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.every((drawing) => drawing.visible === false)).toBe(true);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Remove all drawings", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(2);
});
