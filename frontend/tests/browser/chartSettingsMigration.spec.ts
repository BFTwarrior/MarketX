import { expect, test } from "@playwright/test";
import { gotoMarketLens, waitForMarketLens } from "./marketLensFixture";

const SETTINGS_KEY = "marketlens.chart-settings.v1";
const MIGRATION_KEY = "marketlens.chart-settings-migration.tradingview-defaults-v1";

test("chart defaults migrate once and leave non-chart preferences untouched", async ({ page }) => {
  await page.addInitScript(({ settingsKey, migrationKey }) => {
    if (sessionStorage.getItem("chart-migration-fixture-ready") === "yes") return;
    localStorage.setItem(settingsKey, JSON.stringify({
      scales: { barCountdownVisible: false },
      appearance: { vertGridStyle: "solid", horzGridStyle: "solid", crosshairStyle: "solid" },
    }));
    localStorage.setItem("smc-settings-v2", JSON.stringify({ structure: true, swings: false }));
    localStorage.setItem("ui", JSON.stringify({ theme: "light", rightOpen: false }));
    localStorage.removeItem(migrationKey);
    localStorage.removeItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v1");
    sessionStorage.setItem("chart-migration-fixture-ready", "yes");
  }, { settingsKey: SETTINGS_KEY, migrationKey: MIGRATION_KEY });

  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });

  const firstLoad = await page.evaluate(({ settingsKey, migrationKey }) => ({
    settings: JSON.parse(localStorage.getItem(settingsKey) ?? "{}"),
    migration: localStorage.getItem(migrationKey),
    gridCrosshairVisualMigration: localStorage.getItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v2"),
    menuVisualMigration: localStorage.getItem("marketlens.chart-settings-migration.tradingview-menu-visual-v2"),
    smc: localStorage.getItem("smc-settings-v2"),
    ui: localStorage.getItem("ui"),
  }), { settingsKey: SETTINGS_KEY, migrationKey: MIGRATION_KEY });
  expect(firstLoad.settings.appearance.vertGridStyle).toBe("dotted");
  expect(firstLoad.settings.appearance.horzGridStyle).toBe("dotted");
  expect(firstLoad.settings.appearance.crosshairStyle).toBe("dashed");
  expect(firstLoad.settings.scales.barCountdownVisible).toBe(true);
  expect(firstLoad.settings.scales.symbolCodeMode).toBe("hidden");
  expect(firstLoad.settings.scales.previousCloseLabelVisible).toBe(false);
  expect(firstLoad.migration).toBe("complete");
  expect(firstLoad.gridCrosshairVisualMigration).toBe("complete");
  expect(firstLoad.menuVisualMigration).toBe("complete");
  expect(firstLoad.smc).toBe(JSON.stringify({ structure: true, swings: false }));
  expect(firstLoad.ui).toBe(JSON.stringify({ theme: "light", rightOpen: false }));

  await page.evaluate((settingsKey) => {
    const current = JSON.parse(localStorage.getItem(settingsKey) ?? "{}");
    current.scales.barCountdownVisible = false;
    localStorage.setItem(settingsKey, JSON.stringify(current));
  }, SETTINGS_KEY);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  const secondLoad = await page.evaluate(({ settingsKey, migrationKey }) => ({
    settings: JSON.parse(localStorage.getItem(settingsKey) ?? "{}"),
    migration: localStorage.getItem(migrationKey),
    gridCrosshairVisualMigration: localStorage.getItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v2"),
    menuVisualMigration: localStorage.getItem("marketlens.chart-settings-migration.tradingview-menu-visual-v2"),
  }), { settingsKey: SETTINGS_KEY, migrationKey: MIGRATION_KEY });
  expect(secondLoad.settings.scales.barCountdownVisible).toBe(false);
  expect(secondLoad.migration).toBe("complete");
  expect(secondLoad.gridCrosshairVisualMigration).toBe("complete");
  expect(secondLoad.menuVisualMigration).toBe("complete");
});

test("v2 grid and crosshair migration repairs a completed v1 profile once", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("grid-v2-fixture-ready") === "yes") return;
    sessionStorage.setItem("grid-v2-fixture-ready", "yes");
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify({
      appearance: { vertGridStyle: "solid", horzGridStyle: "solid", crosshairStyle: "solid" },
      scales: { barCountdownVisible: false },
    }));
    localStorage.setItem("marketlens.chart-settings-migration.tradingview-defaults-v1", "complete");
    localStorage.setItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v1", "complete");
    localStorage.setItem("marketlens.chart-settings-migration.tradingview-menu-visual-v2", "complete");
    localStorage.removeItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v2");
  });

  await gotoMarketLens(page, "/?chartFixture=300&chartFixtureTail=120", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });

  const repaired = await page.evaluate(() => ({
    settings: JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}"),
    migration: localStorage.getItem("marketlens.chart-settings-migration.grid-crosshair-dotted-v2"),
  }));
  expect(repaired.settings.appearance.vertGridStyle).toBe("dotted");
  expect(repaired.settings.appearance.horzGridStyle).toBe("dotted");
  expect(repaired.settings.appearance.crosshairStyle).toBe("dashed");
  expect(repaired.settings.scales.barCountdownVisible).toBe(false);
  expect(repaired.migration).toBe("complete");

  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}");
    settings.appearance.vertGridStyle = "solid";
    localStorage.setItem("marketlens.chart-settings.v1", JSON.stringify(settings));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMarketLens(page, "chart", { state: "ready", timeoutMs: 30_000 });
  const onceOnly = await page.evaluate(() => JSON.parse(localStorage.getItem("marketlens.chart-settings.v1") ?? "{}"));
  expect(onceOnly.appearance.vertGridStyle).toBe("solid");
});
