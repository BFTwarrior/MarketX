import type { Page, Response } from "@playwright/test";
import { resolve } from "node:path";
import type {
  MarketLensBrowserTestApi,
  MarketLensReadinessComponent,
  MarketLensReadinessSnapshot,
  MarketLensReadinessState,
} from "../../src/testing/marketLensTestApi";
import { isCompatibleMarketLensTestService } from "../../src/testing/marketLensTestService";

const expectedProjectRoot = resolve(process.env.MARKETLENS_TEST_PROJECT_ROOT ?? process.cwd());
type MarketLensWindow = Window & { __marketLensTest?: MarketLensBrowserTestApi };

function browserTestApi(pageWindow: Window): MarketLensBrowserTestApi | undefined {
  return (pageWindow as Window & { __marketLensTest?: MarketLensBrowserTestApi }).__marketLensTest;
}

async function pageDiagnostics(page: Page): Promise<string> {
  try {
    const details = await page.evaluate(() => {
      const chart = document.querySelector<HTMLElement>('[data-chart-id="main"]');
      let snapshot: unknown = null;
      try {
        snapshot = (window as MarketLensWindow).__marketLensTest?.snapshot() ?? null;
      } catch (error) {
        snapshot = { snapshotError: String(error) };
      }
      return {
        url: location.href,
        title: document.title,
        readyState: document.readyState,
        appShell: document.body?.dataset.marketlensAppShell ?? null,
        testApi: Boolean((window as MarketLensWindow).__marketLensTest),
        snapshot,
        chartState: chart?.dataset.chartState ?? null,
        historyState: chart?.dataset.chartHistoryState ?? null,
        historyError: chart?.dataset.chartHistoryError ?? null,
      };
    });
    return JSON.stringify(details);
  } catch (error) {
    return JSON.stringify({ pageInspectionError: String(error), url: page.url() });
  }
}

export async function waitForMarketLens(
  page: Page,
  component: MarketLensReadinessComponent,
  options: {
    state?: MarketLensReadinessState | readonly MarketLensReadinessState[];
    timeoutMs?: number;
  } = {},
): Promise<MarketLensReadinessSnapshot> {
  try {
    await page.waitForFunction(
      () => typeof (window as MarketLensWindow).__marketLensTest?.waitFor === "function",
      undefined,
      { timeout: options.timeoutMs ?? 15_000 },
    );
    return await page.evaluate(async ({ componentName, waitOptions }) => {
      const api = (window as MarketLensWindow).__marketLensTest;
      if (!api) throw new Error("MarketLens browser test API disappeared before readiness completed");
      return api.waitFor(componentName, waitOptions);
    }, { componentName: component, waitOptions: options });
  } catch (error) {
    throw new Error(
      `Could not wait for MarketLens ${component} readiness: ${String(error)}. ` +
        `Page diagnostics: ${await pageDiagnostics(page)}`,
    );
  }
}

export async function gotoMarketLens(
  page: Page,
  url: string = "/",
  options?: Parameters<Page["goto"]>[1],
): Promise<Response | null> {
  let response: Response | null;
  try {
    response = await page.goto(url, options);
  } catch (error) {
    throw new Error(
      `Navigation to ${url} failed: ${String(error)}. Page diagnostics: ${await pageDiagnostics(page)}`,
    );
  }
  if (!response) {
    throw new Error(`Navigation to ${url} did not produce an HTTP response. Page diagnostics: ${await pageDiagnostics(page)}`);
  }
  if (!response.ok()) {
    throw new Error(`Navigation to ${url} returned HTTP ${response.status()}. Page diagnostics: ${await pageDiagnostics(page)}`);
  }

  const service = await page.evaluate(async () => {
    const response = await fetch("/api/test/ready", { cache: "no-store" });
    let body: unknown;
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: response.status, body };
  });
  if (
    service.status !== 200 ||
    !isCompatibleMarketLensTestService(service.body, expectedProjectRoot)
  ) {
    throw new Error(
      `Refusing to test an unexpected service at ${page.url()}; expected MarketLens v1 from ` +
        `${expectedProjectRoot}, received ${JSON.stringify(service)}. Page diagnostics: ${await pageDiagnostics(page)}`,
    );
  }
  await waitForMarketLens(page, "appShell", { state: "ready" });
  return response;
}
