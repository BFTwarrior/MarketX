import { expect, test } from "@playwright/test";
import { drawingSnapshot } from "./drawingInteractionsTestSupport";

test("all persistent tools register and satisfy the executable adapter contract", async ({ page }) => {
  for (let iteration = 0; iteration < 3; iteration++) {
    const audit = await page.evaluate(() =>
      window.__drawingInteractionTest!.auditAdapters(),
    );
    expect(audit.expectedToolIds).toHaveLength(91);
    expect(audit.registeredToolIds).toEqual(audit.expectedToolIds);
    expect(audit.fixtureToolIds).toEqual(audit.expectedToolIds);
    expect(audit.errors).toEqual([]);
  }
});

test("all six cursor tools activate and own their distinct chart behavior", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const point = {
    x: pane.x + pane.width * 0.48,
    y: pane.y + pane.height * 0.48,
  };
  const cursors = [
    ["Cross", "crosshair"],
    ["Dot", "dotCursor"],
    ["Arrow", "cursor"],
    ["Demonstration", "demonstrationCursor"],
    ["Magic", "magicCursor"],
    ["Eraser", "eraser"],
  ] as const;

  for (const [label, id] of cursors) {
    await page.getByRole("button", { name: "Cursor", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${label}\\b`) }).last().click();
    await expect.poll(async () => (await drawingSnapshot(page)).activeTool).toBe(id);
  }

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Dot\b/ }).last().click();
  await page.mouse.move(point.x, point.y);
  await expect(page.locator("[data-cursor-mode-overlay] circle")).toHaveCount(1);

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Magic\b/ }).last().click();
  await page.mouse.move(point.x, point.y);
  await expect(page.locator("[data-cursor-mode-overlay] text")).toHaveText("✦");

  await page.getByRole("button", { name: "Cursor", exact: true }).click();
  await page.getByRole("button", { name: /^Demonstration\b/ }).last().click();
  await page.keyboard.down("Alt");
  await page.mouse.move(point.x - 30, point.y - 20);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await expect(page.locator("[data-cursor-mode-overlay] polyline")).toHaveCount(1);
  expect((await drawingSnapshot(page)).drawings).toHaveLength(0);
});

test("Phase 8 Wave A range, cycle, and inline-note gestures commit transactionally", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const a = { x: pane.x + pane.width * 0.28, y: pane.y + pane.height * 0.66 };
  const b = { x: pane.x + pane.width * 0.58, y: pane.y + pane.height * 0.36 };

  await page.getByRole("button", { name: "Ranges", exact: true }).click();
  await page.getByRole("button", { name: /^Date and price range\b/ }).click();
  await page.mouse.click(a.x, a.y); await page.mouse.click(b.x, b.y);

  await page.getByRole("button", { name: "Patterns", exact: true }).click();
  await page.getByRole("button", { name: /^Cyclic lines\b/ }).click();
  await page.mouse.click(a.x + 40, a.y); await page.mouse.click(b.x + 40, b.y);

  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: /^Note\b/ }).click();
  await page.mouse.click(a.x, b.y);
  const editor = page.locator("[data-inline-text-editor]");
  await editor.fill("Wave A note"); await editor.press("Enter");

  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((drawing) => drawing.tool))
    .toEqual(["datePriceRange", "cyclicLines", "note"]);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((drawing) => drawing.tool))
    .toEqual(["datePriceRange", "cyclicLines"]);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings[2]?.text).toBe("Wave A note");
});

test("Phase 8 Wave B level, radial, grid, and pitchfork gestures use manifest contracts", async ({ page }) => {
  const chart = await page.evaluate(() => window.__chartInteractionTest!.snapshot());
  const pane = chart.paneBoxes[0];
  const a = { x: pane.x + pane.width * 0.24, y: pane.y + pane.height * 0.66 };
  const b = { x: pane.x + pane.width * 0.48, y: pane.y + pane.height * 0.36 };
  const c = { x: pane.x + pane.width * 0.64, y: pane.y + pane.height * 0.56 };
  const create = async (
    group: "Fib Retracement" | "Trend line",
    name: RegExp,
    points: typeof a[],
  ) => {
    await page.getByRole("button", { name: group, exact: true }).click();
    await page.getByRole("button", { name }).click();
    for (const point of points) await page.mouse.click(point.x, point.y);
  };
  await create("Fib Retracement", /^Fib Channel\b/, [a,b,c]);
  await create("Fib Retracement", /^Fib Speed Resistance Fan\b/, [a,b]);
  await create("Fib Retracement", /^Fib Circles\b/, [a,b]);
  await page.getByRole("button", { name: "Fib Retracement", exact: true }).click();
  await page.locator('[data-drawing-tool-id="gannSquare"]').click();
  await page.mouse.click(a.x, a.y); await page.mouse.click(b.x, b.y);
  await create("Trend line", /^Pitchfork\b/, [a,b,c]);
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.map((drawing) => drawing.tool))
    .toEqual(["fibChannel","fibSpeedFan","fibCircles","gannSquare","pitchfork"]);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(4);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await drawingSnapshot(page)).drawings.length).toBe(5);
});

test("Phase 8 Wave C harmonic, Elliott, and cycle gestures use fixed manifest topologies", async ({ page }) => {
  const chart=await page.evaluate(()=>window.__chartInteractionTest!.snapshot());const pane=chart.paneBoxes[0];
  const points=Array.from({length:7},(_,index)=>({x:pane.x+pane.width*(.18+index*.09),y:pane.y+pane.height*(index%2===0?.65:.35)}));
  const create=async(name:RegExp,count:number)=>{await page.getByRole("button",{name:"Patterns",exact:true}).click();await page.getByRole("button",{name}).click();for(const point of points.slice(0,count))await page.mouse.click(point.x,point.y);};
  await create(/^ABCD Pattern\b/,4);
  await create(/^Head and Shoulders\b/,7);
  await create(/^Elliott Impulse Wave\b/,6);
  await create(/^Time Cycles\b/,2);
  await expect.poll(async()=>(await drawingSnapshot(page)).drawings.map((drawing)=>drawing.tool)).toEqual(["abcdPattern","headShouldersPattern","elliottImpulse","timeCycles"]);
  await expect.poll(async()=>(await drawingSnapshot(page)).machineState).toBe("Idle");
  await expect.poll(async()=>(await drawingSnapshot(page)).activeTool).toBe("crosshair");
  await expect.poll(async()=>(await drawingSnapshot(page)).history.lastUndoLabel).toBe("Create Drawing");
  await page.keyboard.press("Control+z");
  await expect.poll(async()=>(await drawingSnapshot(page)).drawings.length).toBe(3);
  await page.keyboard.press("Control+Shift+z");await expect.poll(async()=>(await drawingSnapshot(page)).drawings.length).toBe(4);
});

test("Phase 8 Wave D data, projection, and rich-content gestures persist their contracts", async ({ page }) => {
  const chart=await page.evaluate(()=>window.__chartInteractionTest!.snapshot());const pane=chart.paneBoxes[0];
  const a={x:pane.x+pane.width*.24,y:pane.y+pane.height*.62},b={x:pane.x+pane.width*.62,y:pane.y+pane.height*.36},c={x:pane.x+pane.width*.74,y:pane.y+pane.height*.54};
  await page.getByRole("button",{name:"Magnet mode",exact:true}).click();await page.getByRole("button",{name:"Strong magnet",exact:true}).click();
  const create=async(group:"Trend line"|"Ranges"|"Text",name:RegExp,points:(typeof a)[])=>{await page.getByRole("button",{name:group,exact:true}).click();await page.getByRole("button",{name}).click();for(const point of points)await page.mouse.click(point.x,point.y);};
  await create("Trend line",/^Anchored VWAP\b/,[a]);
  await create("Trend line",/^Regression Trend\b/,[a,b]);
  await create("Ranges",/^Fixed Range Volume Profile\b/,[a,b]);
  await create("Ranges",/^Forecast\b/,[a,b,c]);
  await create("Text",/^Table\b/,[a,b]);
  await create("Text",/^X post \/ idea\b/,[c]);
  const editor=page.locator("[data-inline-text-editor]");await editor.fill("https://x.com/openai/status/1");await editor.press("Enter");
  await expect.poll(async()=>{const drawings=(await drawingSnapshot(page)).drawings;return drawings.map(d=>({tool:d.tool,samples:d.dataSnapshot?.samples.length??0,text:d.text??""}));}).toEqual([
    {tool:"anchoredVWAP",samples:expect.any(Number),text:""},{tool:"regressionTrend",samples:expect.any(Number),text:""},{tool:"fixedVolumeProfile",samples:expect.any(Number),text:""},{tool:"forecast",samples:0,text:""},{tool:"table",samples:0,text:""},{tool:"socialEmbed",samples:0,text:"https://x.com/openai/status/1"},
  ]);
  const drawings=(await drawingSnapshot(page)).drawings;expect(drawings.slice(0,3).every(d=>(d.dataSnapshot?.samples.length??0)>0)).toBe(true);
});

test("settings dialog exposes keyboard semantics and returns focus on Escape", async ({ page }) => {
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

  const settingsButton = page.getByRole("button", { name: "Settings", exact: true });
  await settingsButton.focus();
  await settingsButton.click();
  const dialog = page.getByRole("dialog", { name: "Trendline settings" });
  await expect(dialog).toBeFocused();
  await expect(dialog.getByRole("tab", { name: "Style", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("tablist", { name: "Drawing settings sections" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(settingsButton).toBeFocused();
});
