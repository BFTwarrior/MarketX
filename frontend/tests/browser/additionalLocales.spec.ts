import { gotoMarketLens } from "./marketLensFixture";
import { expect, test } from "@playwright/test";

test("language menu switches to Japanese and updates the document locale", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("app-language", JSON.stringify("en"));
  });
  await gotoMarketLens(page, "/");

  const languageButton = page.getByRole("button", { name: "Change language" });
  await expect(languageButton).toBeVisible();
  await languageButton.click();
  await page.getByText("日本語", { exact: true }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "ja-JP");
  await expect(page.getByRole("button", { name: "言語を変更" })).toBeVisible();

  await page.getByRole("button", { name: "言語を変更" }).click();
  await page.getByText("繁體中文", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await expect(page.getByRole("button", { name: "變更語言" })).toBeVisible();
});
