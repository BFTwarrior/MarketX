import { gotoMarketLens } from "./marketLensFixture";
import { expect, test, type Locator } from "@playwright/test";

async function selectSettingOption(dialog: Locator, label: string, option: string) {
  const trigger = dialog.getByRole("button", { name: label });
  await trigger.click();
  const listbox = dialog.getByRole("listbox", { name: label });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: option }).click();
  await expect(trigger).toContainText(option);
}

test("settings dialog matches the compact TV layout and applies grid and scale choices", async ({ page }) => {
  test.setTimeout(45_000);
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();

  await page.getByTestId("right-tool-settings").click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBe(750);
  expect(box!.height).toBe(562);
  expect(box!.y).toBe(61);
  await expect(page.locator(".platform-dialog-overlay")).toHaveCSS("backdrop-filter", "none");
  await expect(page.locator(".platform-dialog-overlay")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const tabs = await dialog.getByRole("tab").allTextContents();
  expect(tabs).toHaveLength(7);
  expect(tabs).toEqual([
    "Symbol", "Status line", "Scales and lines", "Canvas", "Trading", "Alerts", "Events",
  ]);
  await expect(dialog.getByRole("tab", { name: "MarketLens extensions" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Chart style" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Body up color" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Body down color" })).toBeVisible();

  await dialog.getByRole("tab", { name: "Canvas" }).click();
  const canvasBox = await dialog.boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(canvasBox!.height).toBeGreaterThan(box!.height);
  await expect(dialog.getByRole("checkbox", { name: "Vertical grid lines" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Horizontal grid lines" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();

  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("tab", { name: "Scales and lines" }).click();
  await selectSettingOption(dialog, "Scale mode", "Logarithmic");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  await selectSettingOption(dialog, "Time zone", "(UTC-5) New York");
  await dialog.getByRole("button", { name: "Apply" }).click();

  await expect.poll(async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").scales?.mode),
  ).toBe("log");
  await expect.poll(async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").appearance?.vertGridVisible),
  ).toBe(false);
  await expect.poll(async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}").appearance?.vertGridStyle),
  ).toBe("dashed");
  await expect.poll(async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("chartTimeZone") ?? "null")),
  ).toBe("America/New_York");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.getByTestId("right-tool-settings").click();
  const reopened = page.getByRole("dialog", { name: /设置|Settings/ });
  await reopened.getByRole("tab", { name: "Canvas" }).click();
  await expect(reopened.getByRole("checkbox", { name: "Vertical grid lines" })).not.toBeChecked();
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toContainText("Dashed");
  await expect(reopened.getByRole("tab", { name: "MarketLens extensions" })).toHaveCount(0);
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toBeVisible();
  await reopened.getByRole("button", { name: "Cancel" }).click();

  const styleButton = page.getByRole("button", { name: "Candles" });
  await expect(styleButton).toBeVisible();
  await styleButton.click();
  const styleMenu = page.getByRole("menu", { name: "Chart style" });
  await expect(styleMenu.getByRole("menuitemradio", { name: "Candles" })).toHaveAttribute("aria-checked", "true");
  await styleButton.click();
  await expect(styleMenu).toHaveCount(0);
});

test("cancelled chart settings edits stay in the draft", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify({
      appearance: { vertGridVisible: true, vertGridStyle: "dotted", horzGridStyle: "dotted" },
      scales: { mode: "normal", timeZone: "exchange" },
    }));
    localStorage.setItem("marketlens.chart-settings-migration.tradingview-defaults-v1", "complete");
    localStorage.setItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v1", "complete");
    localStorage.setItem("chartTimeZone", JSON.stringify("exchange"));
  });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.getByTestId("right-tool-settings").click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await dialog.getByRole("tab", { name: "Canvas" }).click();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();
  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  await selectSettingOption(dialog, "Time zone", "(UTC-5) New York");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle, settings.scales?.mode, settings.scales?.timeZone];
  })).toEqual([true, "dotted", "normal", "exchange"]);
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem("chartTimeZone") ?? "null"))).toBe("exchange");

  await page.getByTestId("right-tool-settings").click();
  const reopened = page.getByRole("dialog", { name: /设置|Settings/ });
  await reopened.getByRole("tab", { name: "Canvas" }).click();
  await expect(reopened.getByRole("checkbox", { name: "Vertical grid lines" })).toBeChecked();
  await expect(reopened.getByRole("button", { name: "Vertical grid style" })).toContainText("Dotted");
  await reopened.getByRole("button", { name: "Cancel" }).click();
});

test("saved templates update the draft and persist only after Apply", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify({
      appearance: { vertGridVisible: true, vertGridStyle: "dotted", horzGridStyle: "dotted" },
      scales: { mode: "normal", timeZone: "exchange" },
    }));
    localStorage.setItem("marketlens.chart-settings-migration.tradingview-defaults-v1", "complete");
    localStorage.setItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v1", "complete");
    localStorage.removeItem("marketlens.chart-settings.template.v1");
  });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.getByTestId("right-tool-settings").click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await dialog.getByRole("tab", { name: "Canvas" }).click();
  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).uncheck();
  await selectSettingOption(dialog, "Vertical grid style", "Dashed");
  await dialog.getByRole("button", { name: "Template" }).click();
  await dialog.getByRole("button", { name: "Save current settings as template" }).click();

  await expect.poll(async () => page.evaluate(() => {
    const template = JSON.parse(localStorage.getItem("marketlens.chart-settings.template.v1") ?? "{}");
    return [template.appearance?.vertGridVisible, template.appearance?.vertGridStyle];
  })).toEqual([false, "dashed"]);
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  })).toEqual([true, "dotted"]);

  await dialog.getByRole("checkbox", { name: "Vertical grid lines" }).check();
  await selectSettingOption(dialog, "Vertical grid style", "Solid");
  await dialog.getByRole("button", { name: "Template" }).click();
  await dialog.getByRole("button", { name: "Apply saved template" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Vertical grid lines" })).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Vertical grid style" })).toContainText("Dashed");
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  })).toEqual([true, "dotted"]);

  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridStyle];
  })).toEqual([false, "dashed"]);
});

test("chart settings reset once to TV defaults and saved template data remains intact", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify({
      appearance: {
        vertGridVisible: false,
        vertGridColor: "#123456",
        vertGridOpacity: 0.4,
        vertGridStyle: "dashed",
        horzGridStyle: "solid",
        crosshairColor: "#abcdef",
        crosshairWidth: 3,
        crosshairStyle: "solid",
      },
      scales: { mode: "log" },
    }));
    localStorage.setItem("marketlens.chart-settings.template.v1", JSON.stringify({
      appearance: { vertGridStyle: "solid", horzGridStyle: "dashed", crosshairStyle: "solid", crosshairColor: "#fedcba" },
      scales: { mode: "percent" },
    }));
  });
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.getByTestId("right-tool-settings").click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridStyle, settings.appearance?.horzGridStyle, settings.appearance?.crosshairStyle];
  })).toEqual(["dotted", "dotted", "dashed"]);
  await expect.poll(async () => page.evaluate(() => {
    const template = JSON.parse(localStorage.getItem("marketlens.chart-settings.template.v1") ?? "{}");
    return [template.appearance?.vertGridStyle, template.appearance?.horzGridStyle, template.appearance?.crosshairStyle];
  })).toEqual(["dotted", "dotted", "dashed"]);
  await expect.poll(async () => page.evaluate(() => {
    const template = JSON.parse(localStorage.getItem("marketlens.chart-settings.template.v1") ?? "{}");
    return [template.appearance?.crosshairColor, template.scales?.mode];
  })).toEqual(["#fedcba", "percent"]);
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return [settings.appearance?.vertGridVisible, settings.appearance?.vertGridColor, settings.appearance?.vertGridOpacity, settings.appearance?.crosshairColor, settings.appearance?.crosshairWidth, settings.scales?.mode];
  })).toEqual([true, "#202938", 1, "#7f8aa3", 1, "normal"]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

test("removing the extensions tab preserves values owned by standard settings", async ({ page }) => {
  test.setTimeout(45_000);
  const saved = {
    status: { lastDayChangeVisible: false, backgroundVisible: false, backgroundOpacity: 0.37 },
    scales: { mode: "log", symbolCodeMode: "valueLine" },
    symbol: { contractAdjustment: true, dividendAdjustment: true },
  };
  await page.addInitScript((settings) => {
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify(settings));
    localStorage.setItem("marketlens.chart-settings-migration.tradingview-defaults-v1", "complete");
    localStorage.setItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v1", "complete");
  }, saved);
  await page.route("**/api/push/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await expect(page.getByTestId("price-chart-root")).toBeVisible();
  await page.getByTestId("right-tool-settings").click();
  const dialog = page.getByRole("dialog", { name: /设置|Settings/ });
  await expect(dialog.getByRole("tab")).toHaveCount(7);
  await expect(dialog.getByRole("tab", { name: "MarketLens extensions" })).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Status line" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Last day change value" })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Background" })).not.toBeChecked();
  await expect(dialog.getByLabel("Background opacity")).toHaveValue("37");
  await dialog.getByRole("tab", { name: "Scales and lines" }).click();
  await expect(dialog.getByRole("button", { name: "Scale mode" })).toContainText("Logarithmic");
  await expect(dialog.getByRole("button", { name: "Symbol" })).toContainText("Line");
  await dialog.getByRole("tab", { name: "Symbol" }).click();
  // No corporate-action/continuous-contract data model exists yet. Stored
  // compatibility values survive, but unsupported actions are not advertised.
  await expect(dialog.getByRole("checkbox", { name: "Contract adjustment" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: "Stock adjustment" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect.poll(async () => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    return {
      status: [settings.status?.lastDayChangeVisible, settings.status?.backgroundVisible, settings.status?.backgroundOpacity],
      scales: [settings.scales?.mode, settings.scales?.symbolCodeMode],
      symbol: [settings.symbol?.contractAdjustment, settings.symbol?.dividendAdjustment],
    };
  })).toEqual({
    status: [false, false, 0.37],
    scales: ["log", "valueLine"],
    symbol: [true, true],
  });
});

test("drawing toolbar omits global color control and decorative help badges", async ({ page }) => {
  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  const rail = page.locator("[data-drawing-toolbar]").first();
  await expect(rail.locator('[data-rail-utility="color"]')).toHaveCount(0);
  await expect(rail.locator(".drawing-tool-help-badge")).toHaveCount(0);
  const lineGroup = rail.locator('[data-drawing-group="lines"]');
  await lineGroup.locator("[data-rail-arrow]").click();
  await expect(page.locator(".drawing-tool-help-badge")).toHaveCount(0);
  await expect(page.locator('[data-drawing-tool-id="ray"]')).toBeVisible();
});
