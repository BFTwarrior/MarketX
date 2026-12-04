import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.locator("[data-drawing-toolbar]").first().waitFor({ state: "visible", timeout: 45_000 });
});

const desktopWidths = [1440, 1920] as const;

for (const width of desktopWidths) {
  test(`top toolbar keeps TradingView geometry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("[data-top-toolbar]").waitFor({ state: "visible", timeout: 45_000 });
    const geometry = await page.locator("[data-top-toolbar]").evaluate((toolbar) => {
      const box = (selector: string) => {
        const element = toolbar.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`missing ${selector}`);
        const rect = element.getBoundingClientRect();
        return { x: rect.x, right: rect.right, width: rect.width, height: rect.height };
      };
      return {
        brand: box('[aria-label="Market X"] svg'),
        symbol: box('[data-toolbar-control="symbol"]'),
        compare: box('[data-toolbar-control="compare"]'),
        timeframes: box('[data-toolbar-control="timeframes"]'),
        alert: box('[data-toolbar-control="alerts"]'),
        alertIcon: box('[data-toolbar-control="alerts"] svg'),
        replay: box('[data-toolbar-control="replay"]'),
        replayIcon: box('[data-toolbar-control="replay"] svg'),
      };
    });

    expect(geometry.brand).toMatchObject({ x: 12, width: 28, height: 28 });
    expect(geometry.symbol).toMatchObject({ x: 56, right: 184, width: 128, height: 28 });
    expect(geometry.compare).toMatchObject({ x: 188, right: 226, width: 38, height: 38 });
    expect(geometry.timeframes).toMatchObject({ x: 235, height: 38 });
    expect(geometry.alert.x - geometry.timeframes.right).toBeCloseTo(164, 2);
    expect(geometry.alert.width).toBeCloseTo(75, 2);
    expect(geometry.replay.x).toBeCloseTo(geometry.alert.right, 2);
    expect(geometry.alertIcon.x - geometry.alert.x).toBeCloseTo(5, 2);
    expect(geometry.replayIcon.x - geometry.replay.x).toBeCloseTo(5, 2);
  });
}

test("style menu anchors under its trigger and toggles closed from a pointer click", async ({ page }) => {
  const trigger = page.locator('[data-toolbar-control="chart-style"]');
  const menu = page.locator("[data-chart-style-menu]");
  const panel = page.locator("[data-dropdown-portal]");

  await trigger.click();
  await expect(menu).toBeVisible();
  const position = await panel.evaluate((node) => {
    const triggerNode = document.querySelector<HTMLElement>('[data-toolbar-control="chart-style"]')!;
    const panelRect = node.getBoundingClientRect();
    const triggerRect = triggerNode.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      triggerBottom: triggerRect.bottom,
      top: panelRect.top,
      left: panelRect.left,
      triggerLeft: triggerRect.left,
      position: style.position,
    };
  });
  expect(position.position).toBe("fixed");
  expect(position.left).toBeCloseTo(position.triggerLeft, 2);
  expect(position.top).toBeCloseTo(position.triggerBottom, 2);

  await trigger.click();
  await expect(menu).toBeHidden();
});

test("style menu keeps the TradingView surface in dark theme", async ({ page }) => {
  await page.locator('button[aria-label="深色主题"]').click();
  await page.locator('[data-toolbar-control="chart-style"]').click();
  const menu = page.locator("[data-dropdown-portal]");
  await expect(menu).toHaveCSS("background-color", "rgb(19, 19, 19)");
});

test("toolbar scroll hints keep their animation under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-drawing-toolbar]").first().waitFor({ state: "visible", timeout: 45_000 });
  const transition = await page.locator(".drawing-rail-scroll-button").first().evaluate(
    (node) => getComputedStyle(node).transitionDuration,
  );
  expect(transition.split(",").map((value) => Number.parseFloat(value))).toEqual([
    0.35,
    0.116667,
  ]);
});

test("rail uses contiguous 38px category rows and section-only separators", async ({ page }) => {
  const rail = page.locator("[data-drawing-toolbar]").first();
  await expect(rail).toBeVisible();
  const rows = rail.locator("div.group");
  await expect(rows).toHaveCount(8);
  const boxes = await rows.evaluateAll(elements => elements.map(e => {
    const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
  }));
  const headerBottom = await page.locator("[data-terminal-header]").evaluate(element => element.getBoundingClientRect().bottom);
  expect(boxes[0]).toEqual({ x: 0, y: headerBottom + 6, width: 52, height: 38 });
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]).toEqual({ ...boxes[0], y: headerBottom + 6 + i * 38 });
  await expect(rows.locator("[role=separator]")).toHaveCount(0);
  await expect(rail.locator("[role=separator]")).toHaveCount(4);
  for (const svg of await rows.locator("button[data-rail-main] svg").all()) {
    await expect(svg).toHaveAttribute("width", "28");
    await expect(svg).toHaveAttribute("height", "28");
  }
  const ids = await rail.locator("[data-rail-utility]").evaluateAll(es => es.map(e => e.getAttribute("data-rail-utility")));
  expect(ids).toEqual(["measure", "magnet", "keepDrawing", "lock", "hide", "remove", "sync"]);
  await expect(rail.locator("[data-drawing-zoom-controls] [data-rail-main]")).toHaveCount(1);
  await expect(rail.locator(".drawing-tool-help-badge")).toHaveCount(0);
});

test("arrow sits outside inset highlight and opens sections without activating drawing", async ({ page }) => {
  const row = page.locator('[data-drawing-group="lines"]');
  const main = row.locator("[data-rail-main]");
  const arrow = row.locator("[data-rail-arrow]");
  const before = await main.getAttribute("aria-pressed");
  await expect(arrow).toHaveCSS("opacity", "0");
  await main.hover();
  await expect(arrow).toHaveCSS("opacity", "1");
  const r = (await row.boundingBox())!;
  expect(await arrow.boundingBox()).toEqual({ x: 41, y: r.y + 2, width: 11, height: 34 });
  await expect(arrow).toHaveCSS("border-width", "0px");
  await expect(arrow).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(await main.locator("[data-rail-highlight]").boundingBox()).toEqual({ x: 9, y: r.y + 2, width: 34, height: 34 });
  await expect(main).toHaveCSS("border-width", "0px");
  await arrow.click();
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('[data-drawing-tool-id="trendline"]')).toBeVisible();
  await expect(main).toHaveAttribute("aria-pressed", before ?? "false");
  const ray = page.locator('[data-drawing-tool-id="ray"]');
  const rayName = await ray.locator("span.flex-1").innerText();
  await ray.click();
  await expect(main).toHaveAttribute("aria-pressed", "true");
  await expect(main).toHaveAttribute("title", rayName);
  await expect(arrow).toHaveAttribute("aria-expanded", "false");
});

test("keyboard access and auxiliary popovers escape rail clipping", async ({ page }) => {
  const rail = page.locator("[data-drawing-toolbar]").first();
  const arrow = rail.locator('[data-drawing-group="fibonacci"] [data-rail-arrow]');
  await arrow.focus();
  await expect(arrow).toHaveCSS("opacity", "1");
  expect(await rail.evaluate(e => e.parentElement!.scrollLeft)).toBe(0);
  expect((await arrow.boundingBox())!.x).toBe(41);
  await arrow.press("Enter");
  await expect(page.locator('[data-drawing-tool-id="gannBox"]')).toBeVisible();
  await page.locator('[data-drawing-tool-id="fibRetracement"]').click();
  await rail.locator('[data-rail-utility="magnet"] [data-rail-arrow]').click();
  const menu = page.locator('[data-rail-popover="magnet"]');
  await expect(menu).toBeVisible();
  expect((await menu.boundingBox())!.x).toBeGreaterThanOrEqual(52);
  await menu.getByRole("button").first().click();
  await expect(menu).not.toBeVisible();
  await rail.locator('[data-rail-utility="sync"] button').click();
  await expect(page.locator('[data-rail-popover="sync"]')).toBeVisible();
});

