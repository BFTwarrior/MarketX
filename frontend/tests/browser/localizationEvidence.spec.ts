import { expect, test, type Page } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";
import { stubDogeMarketData, switchToDoge, waitForCandles } from "./marketDataStubs";
import { appendFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Localization evidence job (opt-in).
 *
 * Captures, for every shipped language, the floating drawing toolbar, its
 * "more" menu (with the visual-order submenu open), and the object settings
 * dialog. This is the review artifact for "the toolbar must not fall back to
 * English for ja / vi / zh-TW".
 *
 * Run:
 *   $env:MARKETLENS_EVIDENCE_DIR = "H:\shared\DSH\MarketLens\i18n-evidence"
 *   npx playwright test tests/browser/localizationEvidence.spec.ts
 */
const OUT_DIR = process.env.MARKETLENS_EVIDENCE_DIR
  ? resolve(process.env.MARKETLENS_EVIDENCE_DIR)
  : "";

const LANGUAGES = [
  { code: "en", htmlLang: "en-US" },
  { code: "zh", htmlLang: "zh-CN" },
  { code: "zh-TW", htmlLang: "zh-TW" },
  { code: "ja", htmlLang: "ja-JP" },
  { code: "vi", htmlLang: "vi-VN" },
] as const;

test.skip(!OUT_DIR, "Set MARKETLENS_EVIDENCE_DIR to capture localization screenshots");
test.describe.configure({ mode: "serial", timeout: 600_000 });

test("drawing toolbar, more menu and settings dialog read in every language", async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true });
  let stubbed = false;

  for (const language of LANGUAGES) {
    await test.step(language.code, async () => {
      if (!stubbed) {
        await stubDogeMarketData(page);
        stubbed = true;
      }
      // A persistent addInitScript would overwrite the language on every
      // navigation; write the stored preference before each load instead.
      await page.goto("/", { waitUntil: "commit" });
      await page.evaluate((code: string) => {
        window.localStorage.setItem("app-language", JSON.stringify(code));
      }, language.code);
      await gotoMarketLens(page, "/", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(
        () => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest),
        undefined,
        { timeout: 30_000 },
      );
      await expect(page.locator("html")).toHaveAttribute("lang", language.htmlLang);
      if (language.code === "en") {
        // The session starts on an MT5 pair; the stubbed Binance route only
        // answers once the chart asks for a spot symbol.
        await switchToDoge(page);
      } else {
        await waitForCandles(page);
      }
      await page.evaluate(() => window.__drawingInteractionTest?.clear());

      await drawTrendline(page);
      const floating = page.locator("[data-drawing-toolbar-for]").first();
      await expect(floating).toBeVisible({ timeout: 20_000 });
      const chart = page.getByTestId("price-chart-root");
      // Toolbar buttons are icon-only, so the localized copy lives in
      // title/aria-label. Record it next to the screenshot as machine-checkable
      // evidence that no language falls back to English.
      const toolbarLabels = await floating
        .locator("[data-drawing-toolbar-action]")
        .evaluateAll((elements) =>
          elements.map((element) => ({
            action: element.getAttribute("data-drawing-toolbar-action"),
            title: element.getAttribute("title"),
            ariaLabel: element.getAttribute("aria-label"),
          })),
        );
      appendFileSync(
        join(OUT_DIR, "toolbar-labels.json"),
        `${JSON.stringify({ language: language.code, toolbarLabels }, null, 2)}\n`,
      );
      await chart.screenshot({
        path: join(OUT_DIR, `${language.code}-1-toolbar.png`),
        animations: "disabled",
        caret: "hide",
      });

      await floating.locator('[data-drawing-toolbar-action="more"]').click();
      const moreMenu = page.locator("[data-drawing-toolbar-popover]").last();
      await expect(moreMenu).toBeVisible();
      // Open the "Visual order" submenu so the layer commands are visible too.
      await moreMenu.locator("[data-more-row]").first().hover();
      await expect(page.locator("[data-drawing-toolbar-submenu]")).toBeVisible();
      await chart.screenshot({
        path: join(OUT_DIR, `${language.code}-2-more-menu.png`),
        animations: "disabled",
        caret: "hide",
      });

      // Toggle the menu shut instead of pressing Escape: Escape clears the
      // selection and takes the floating toolbar with it.
      await floating.locator('[data-drawing-toolbar-action="more"]').click();
      await expect(moreMenu).toHaveCount(0);

      await floating.locator('[data-drawing-toolbar-action="settings"]').click();
      const dialog = page.getByRole("dialog").first();
      await expect(dialog).toBeVisible({ timeout: 20_000 });
      await dialog.screenshot({
        path: join(OUT_DIR, `${language.code}-3-settings-dialog.png`),
        animations: "disabled",
        caret: "hide",
      });
      // The next language reloads the page, so only close the dialog here.
      await page.keyboard.press("Escape");
    });
  }
});

async function drawTrendline(page: Page) {
  const pane = await page.evaluate(() => {
    const box = window.__chartInteractionTest!.snapshot().paneBoxes[0];
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  });
  if (!pane || pane.width < 200) throw new Error("chart pane is not ready");

  await page.locator('[data-drawing-group="lines"] [data-rail-main]').click();
  await page.locator('[data-drawing-tool-id="trendline"]').click();
  await page.mouse.click(pane.x + pane.width * 0.34, pane.y + pane.height * 0.66);
  await page.mouse.click(pane.x + pane.width * 0.64, pane.y + pane.height * 0.36);

  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__drawingInteractionTest?.snapshot().drawings.length ?? 0),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0);
}
