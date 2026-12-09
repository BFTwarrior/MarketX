import { expect, test, type Page } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";
import { stubDogeMarketData, switchToDoge, waitForCandles } from "./marketDataStubs";
import { appendFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { translate } from "../../src/i18n/localization";

/**
 * Canvas + replay localization evidence job (opt-in).
 *
 * Captures the two surfaces the reviewer called out for t5:
 *   • the localized "+ Add text" hint painted on the canvas by the trendline
 *     adapter (no React context — the locale rides on the projector);
 *   • the replay start menu and its calendar in ja / vi / zh-TW, where the
 *     month heading, weekday row and every aria-label must read natively.
 *
 * Run:
 *   $env:MARKETLENS_EVIDENCE_DIR = "H:\shared\DSH\MarketLens\i18nevidence-2"
 *   npx playwright test tests/browser/i18nCanvasReplayEvidence.spec.ts
 */
const OUT_DIR = process.env.MARKETLENS_EVIDENCE_DIR
  ? resolve(process.env.MARKETLENS_EVIDENCE_DIR)
  : "";

const LANGUAGES = [
  { code: "ja", htmlLang: "ja-JP" },
  { code: "vi", htmlLang: "vi-VN" },
  { code: "zh-TW", htmlLang: "zh-TW" },
] as const;

test.skip(!OUT_DIR, "Set MARKETLENS_EVIDENCE_DIR to capture localization screenshots");
test.describe.configure({ mode: "serial", timeout: 600_000 });

test("canvas hint and replay start menu read in every target language", async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true });
  let stubbed = false;
  let first = true;

  for (const language of LANGUAGES) {
    await test.step(language.code, async () => {
      if (!stubbed) {
        await stubDogeMarketData(page);
        stubbed = true;
      }
      await page.goto("/", { waitUntil: "commit" });
      await page.evaluate(
        (code: string) => window.localStorage.setItem("app-language", JSON.stringify(code)),
        language.code,
      );
      await gotoMarketLens(page, "/", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(
        () => Boolean(window.__drawingInteractionTest && window.__chartInteractionTest),
        undefined,
        { timeout: 30_000 },
      );
      await expect(page.locator("html")).toHaveAttribute("lang", language.htmlLang);
      if (first) {
        // The session starts on an MT5 pair; the stubbed Binance route only
        // answers once the chart asks for a spot symbol.
        await switchToDoge(page);
        first = false;
      } else if (!(await page.locator("body").innerText()).match(/DOGE/i)) {
        await switchToDoge(page);
      } else {
        await waitForCandles(page);
      }
      await page.evaluate(() => window.__drawingInteractionTest?.clear());

      // ── 1. Canvas "+ Add text" hint ─────────────────────────────────────
      const midpoint = await drawEmptyTrendline(page);
      await page.screenshot({
        path: join(OUT_DIR, `${language.code}-1-canvas-add-text.png`),
        clip: {
          x: Math.max(0, Math.round(midpoint.x - 190)),
          y: Math.max(0, Math.round(midpoint.y - 70)),
          width: 380,
          height: 140,
        },
        animations: "disabled",
        caret: "hide",
      });

      // ── 2. Replay start menu + calendar ─────────────────────────────────
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.__drawingInteractionTest?.clear());
      await page.locator('[data-toolbar-control="replay"]').first().click();
      const transport = page.locator("[data-replay-toolbar]");
      await expect(transport).toBeVisible({ timeout: 20_000 });

      const startMenu = page.locator("[data-replay-start-menu]");
      // The trigger's own aria-label is localized too ("selection start" → "start position").
      await expect(startMenu).toHaveAttribute(
        "aria-label",
        translate(language.code, "replayTiming.startPoint"),
      );
      await startMenu.click();
      const dateEntry = page.getByRole("button", {
        name: translate(language.code, "replayTiming.selectDate"),
      });
      await expect(dateEntry).toBeVisible({ timeout: 15_000 });
      await page.screenshot({
        path: join(OUT_DIR, `${language.code}-2-replay-start-menu.png`),
        animations: "disabled",
        caret: "hide",
      });

      await dateEntry.click();
      const calendar = page.locator('[role="dialog"]').first();
      await expect(calendar).toBeVisible({ timeout: 15_000 });
      await calendar.screenshot({
        path: join(OUT_DIR, `${language.code}-3-replay-calendar.png`),
        animations: "disabled",
        caret: "hide",
      });

      const calendarLabels = await calendar.evaluate((element) => {
        const monthButtons = [...element.querySelectorAll("button[aria-label]")]
          .map((button) => button.getAttribute("aria-label"))
          .filter((label): label is string => Boolean(label));
        const fields = [...element.querySelectorAll("input[aria-label]")]
          .map((input) => input.getAttribute("aria-label"))
          .filter((label): label is string => Boolean(label));
        const heading = element.querySelector("#replay-date-title")?.textContent ?? "";
        const weekdays = [...element.querySelectorAll(".grid-cols-7 span")].map((span) => span.textContent);
        return { heading, weekdays, monthButtons, fields };
      });
      appendFileSync(
        join(OUT_DIR, "replay-calendar-labels.json"),
        `${JSON.stringify({ language: language.code, calendarLabels }, null, 2)}\n`,
      );

      // The next language reloads the page, so the calendar and the replay
      // transport bar can stay open here.
    });
  }
});

/** Draw an empty, selected trendline and return its projected midpoint. */
async function drawEmptyTrendline(page: Page) {
  const pane = await page.evaluate(() => {
    const box = window.__chartInteractionTest!.snapshot().paneBoxes[0];
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  });
  if (!pane || pane.width < 200) throw new Error("chart pane is not ready");

  await page.locator('[data-drawing-group="lines"] [data-rail-main]').click();
  await page.locator('[data-drawing-tool-id="trendline"]').click();
  const a = { x: pane.x + pane.width * 0.34, y: pane.y + pane.height * 0.62 };
  const b = { x: pane.x + pane.width * 0.6, y: pane.y + pane.height * 0.4 };
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);

  const projected = () =>
    page.evaluate(() => {
      const snapshot = window.__drawingInteractionTest!.snapshot();
      const drawing = snapshot.drawings.at(-1);
      if (!drawing) return null;
      const points = window.__drawingInteractionTest!.projectDrawing(drawing.id);
      if (!points || points.length < 2) return null;
      return {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      };
    });
  await expect.poll(projected, { timeout: 20_000 }).not.toBeNull();
  const midpoint = await projected();
  if (!midpoint) throw new Error("trendline projection disappeared");
  return midpoint;
}
