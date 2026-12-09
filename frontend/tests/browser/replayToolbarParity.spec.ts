import { expect, test } from "@playwright/test";
import { gotoMarketLens } from "./marketLensFixture";

declare global {
  interface Window {
    __replaySelectionTest?: {
      begin: (mode?: "selecting" | "reselecting") => void;
      cancel: () => void;
      dropSession: () => void;
      setConnection: (connection: "idle" | "connecting") => void;
      snapshot: () => {
        active: boolean;
        candidateCount: number;
        previewIndex: number | null;
        selection: string;
        lineX: number | null;
        scissorsX: number | null;
        scissorsY: number | null;
      };
    };
    __replayStrokeStyles?: Array<{
      lineWidth: number;
      dash: number[];
      strokeStyle: string | CanvasGradient | CanvasPattern;
    }>;
  }
}

const TRADINGVIEW_FONT =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

test("desktop replay controls match TradingView geometry, typography, menus, and selection tools", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 889 });
  const commandRequests: Array<{ type?: string; payload?: Record<string, unknown> }> = [];
  const forkRequests: string[] = [];
  let availableRangeForTest: { first: string; last: string } | null = null;
  const expectNavigation = async (
    fromTime: string,
    targetTime: string,
    previousForkCount: number,
    previousSeekCount: number,
  ) => {
    const from = Date.parse(fromTime);
    const target = Date.parse(targetTime);
    if (target < from) {
      await expect.poll(() => forkRequests.length).toBe(previousForkCount + 1);
      expect(forkRequests.at(-1)).toBe(targetTime);
    } else if (target > from) {
      await expect.poll(() => commandRequests.filter((command) => command.type === "seek").length)
        .toBe(previousSeekCount + 1);
      expect(commandRequests.filter((command) => command.type === "seek").at(-1)?.payload?.time)
        .toBe(targetTime);
    } else {
      expect(forkRequests).toHaveLength(previousForkCount);
      expect(commandRequests.filter((command) => command.type === "seek")).toHaveLength(previousSeekCount);
    }
  };
  const currentSnapshotTime = () =>
    (sessionSnapshot as Record<string, unknown> | null)?.simulatedTime;
  const availableRange = () =>
    availableRangeForTest as { first: string; last: string } | null;
  let sessionSequence = 0;
  const startTime = "2026-07-13T18:05:00.000Z";
  const initialBars = Array.from({ length: 60 }, (_, index) => {
    const open = 1.1 + index * 0.0001;
    return {
      time: new Date(Date.parse(startTime) + index * 15 * 60_000).toISOString(),
      open,
      high: open + 0.0004,
      low: open - 0.0003,
      close: open + 0.0001,
      volume: 100 + index,
      complete: true,
    };
  });
  let sessionSnapshot: Record<string, unknown> | null = null;
  await page.routeWebSocket(/\/api\/v1\/replay\/sessions\/[^/]+\/stream/, () => {});
  await page.route("**/api/v1/replay/sessions**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    if (request.method() === "POST" && path.endsWith("/replay/sessions")) {
      const input = request.postDataJSON() as {
        mode: string;
        speed: number;
        replayInterval?: string;
        start: { kind: string; time?: string };
        tracks: Array<{ slot: number; symbol: string; chartTimeframe: string }>;
      };
      sessionSequence += 1;
      const requestedStart = input.start.kind === "time" && input.start.time
        ? input.start.time
        : startTime;
      const firstAvailableTime = new Date(Date.parse(requestedStart) - 2 * 86400_000).toISOString();
      const lastAvailableTime = new Date(Date.parse(requestedStart) + 365 * 86400_000).toISOString();
      availableRangeForTest = { first: firstAvailableTime, last: lastAvailableTime };
      sessionSnapshot = {
        id: `replay-ui-parity-${sessionSequence}`,
        status: "paused",
        mode: input.mode,
        generation: sessionSequence,
        version: 1,
        lastEventSeq: 0,
        speed: input.speed,
        replayIntervalSeconds: input.replayInterval === "auto"
          ? input.tracks[0]?.chartTimeframe === "1m" ? 60 : 900
          : 60,
        startTime: requestedStart,
        simulatedTime: requestedStart,
        tracks: input.tracks.map((track) => ({
          id: `replay-ui-track-${track.slot}`,
          slot: track.slot,
          symbol: track.symbol,
          provider: "binance",
          marketCalendar: "crypto",
          chartTimeframe: track.chartTimeframe,
          cursorSeq: initialBars.length,
          visibleThrough: requestedStart,
          dataset: {
            id: `replay-ui-dataset-${track.slot}`,
            dataKind: "bars",
            sourceTimeframe: "1m",
            baseIntervalSeconds: 60,
            firstAvailableTime,
            lastAvailableTime,
            snapshotAt: "2026-07-14T00:00:00.000Z",
            rowCount: initialBars.length,
            checksumSha256: "a".repeat(64),
            status: "ready",
          },
          initialBars,
        })),
        createdAt: "2026-07-14T00:00:00.000Z",
        updatedAt: "2026-07-14T00:00:00.000Z",
      };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionSnapshot) });
      return;
    }
    if (request.method() === "POST" && path.endsWith("/fork")) {
      if (!sessionSnapshot) {
        await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "missing_test_session" } }) });
        return;
      }
      const forkInput = request.postDataJSON() as { time: string };
      forkRequests.push(forkInput.time);
      sessionSequence += 1;
      const tracks = sessionSnapshot.tracks as Array<Record<string, unknown>>;
      sessionSnapshot = {
        ...sessionSnapshot,
        id: `replay-ui-parity-${sessionSequence}`,
        generation: sessionSequence,
        version: 1,
        status: "paused",
        startTime: forkInput.time,
        simulatedTime: forkInput.time,
        tracks: tracks.map((track) => ({ ...track, visibleThrough: forkInput.time })),
      };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionSnapshot) });
      return;
    }
    if (request.method() === "POST" && path.endsWith("/commands")) {
      const command = request.postDataJSON() as { type?: string; payload?: Record<string, unknown> };
      commandRequests.push(command);
      const version = Number(sessionSnapshot?.version ?? 1) + 1;
      sessionSnapshot = {
        ...sessionSnapshot,
        version,
        ...(command.type === "set_speed" ? { speed: command.payload?.speed } : {}),
        ...(command.type === "set_replay_interval" ? {
          replayIntervalSeconds: command.payload?.replayInterval === "1m"
            ? 60
            : command.payload?.replayInterval === "auto"
              ? (sessionSnapshot?.tracks as Array<Record<string, unknown>> | undefined)?.[0]?.chartTimeframe === "1m" ? 60 : 900
              : 1,
        } : {}),
        ...(command.type === "seek" && typeof command.payload?.time === "string"
          ? {
            simulatedTime: command.payload.time,
            tracks: (sessionSnapshot?.tracks as Array<Record<string, unknown>> | undefined)
              ?.map((track) => ({ ...track, visibleThrough: command.payload?.time })),
          }
          : {}),
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ commandId: `command-${version}`, status: "applied", duplicate: false, snapshot: sessionSnapshot }),
      });
      return;
    }
    if (request.method() === "DELETE") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...sessionSnapshot, status: "closed" }) });
      return;
    }
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "unexpected_test_request", message: path } }) });
  });
  await page.addInitScript(() => {
    const originalStroke = CanvasRenderingContext2D.prototype.stroke as (
      this: CanvasRenderingContext2D,
      path?: Path2D,
    ) => void;
    CanvasRenderingContext2D.prototype.stroke = function (path?: Path2D): void {
      if (this.canvas.matches("[data-replay-selection-canvas]")) {
        window.__replayStrokeStyles ??= [];
        window.__replayStrokeStyles.push({
          lineWidth: this.lineWidth,
          dash: this.getLineDash(),
          strokeStyle: this.strokeStyle,
        });
      }
      Reflect.apply(originalStroke, this, path ? [path] : []);
    };
  });

  await gotoMarketLens(page, "/?chartFixture=900&chartFixtureTail=49&chartBenchmarkProfile=phase2", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.waitForFunction(() => Boolean(window.__replaySelectionTest && window.__chartInteractionTest));
  await expect.poll(() => page.evaluate(() =>
    window.__replaySelectionTest!.snapshot().candidateCount,
  )).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() =>
    window.__replaySelectionTest!.snapshot().candidateCount,
  )).toBeLessThan(50);

  const replayEntry = page.getByRole("button", { name: /^(Replay|回放|リプレイ|Phát lại)$/ });
  const toolbar = page.locator("[data-replay-toolbar]");
  await replayEntry.click();
  await expect(toolbar).toBeVisible();
  await replayEntry.click();
  await expect(toolbar).toBeHidden();

  await gotoMarketLens(page, "/?chartFixture=900&chartFixtureTail=500&chartBenchmarkProfile=phase2", {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  await page.waitForFunction(() => Boolean(window.__replaySelectionTest && window.__chartInteractionTest));
  await expect.poll(() => page.evaluate(() =>
    window.__replaySelectionTest!.snapshot().candidateCount,
  )).toBeGreaterThan(50);
  await page.getByRole("button", { name: "1m", exact: true }).click();

  const selectionCanvas = page.locator("[data-replay-selection-canvas]");
  await expect(selectionCanvas).toHaveAttribute("aria-hidden", "true");
  expect(await selectionCanvas.evaluate((element) => getComputedStyle(element).cursor)).toBe("default");
  await page.evaluate(() => window.__replaySelectionTest!.begin());
  await expect(toolbar).toBeVisible();
  await expect(selectionCanvas).toHaveAttribute("aria-hidden", "false");
  // TradingView hides the native cursor over the chart pane and paints the
  // scissors itself, in the same pass and from the same x as the Replay line.
  // The pair translates sideways together; relative to the line the scissors
  // may only ever move vertically.
  expect(await selectionCanvas.evaluate((element) => getComputedStyle(element).cursor)).toBe("none");
  await expect.poll(() => page.evaluate(() => window.__replaySelectionTest!.snapshot().lineX)).not.toBeNull();
  const beforeHover = await page.evaluate(() => window.__replaySelectionTest!.snapshot());
  await page.mouse.move(beforeHover.lineX! + 160, beforeHover.scissorsY! - 120);
  await expect
    .poll(() => page.evaluate(() => window.__replaySelectionTest!.snapshot().lineX))
    .not.toBe(beforeHover.lineX);
  const afterHover = await page.evaluate(() => window.__replaySelectionTest!.snapshot());
  expect(afterHover.scissorsY).not.toBe(beforeHover.scissorsY);
  expect(afterHover.scissorsX).toBe(afterHover.lineX);
  const controls = toolbar.locator(":scope > div.pointer-events-auto");
  const start = controls.locator("button").first();
  const play = controls.getByRole("button", { name: /播放|暂停/ });
  const next = controls.getByRole("button", { name: /下一根K线/ });
  const speed = controls.locator('button[title="回放速度"]');
  const interval = controls.locator('button[title="更新周期"]');
  const jump = controls.getByRole("button", { name: "跳转到实时图表" });
  const close = toolbar.getByRole("button", { name: "退出回放" });

  const toolbarGeometry = await page.evaluate(() => {
    const getRect = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    const row = document.querySelector<HTMLElement>("[data-replay-toolbar]")!;
    const group = row.querySelector<HTMLElement>(":scope > div.pointer-events-auto")!;
    return {
      row: getRect(row),
      rowFont: getComputedStyle(row).fontFamily,
      group: getRect(group),
    };
  });
  expect(toolbarGeometry.row.height).toBe(48);
  expect(toolbarGeometry.group.width).toBe(343);
  expect(toolbarGeometry.group.height).toBe(38);
  expect(toolbarGeometry.rowFont).toBe(TRADINGVIEW_FONT);

  const boxes = await Promise.all([start, play, next, speed, interval, jump, close]
    .map(async (locator) => {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      return { x: box!.x, y: box!.y, width: box!.width, height: box!.height,
        font: await locator.evaluate((element) => getComputedStyle(element).fontSize) };
    }));
  expect(boxes.map(({ width, height }) => [width, height])).toEqual([
    [119, 38], [38, 38], [38, 38], [38, 38], [38, 38], [38, 38], [38, 38],
  ]);
  expect(boxes.slice(0, 6).every(({ font }) => font === "14px")).toBe(true);
  expect(boxes[0]!.x + 119 + 17).toBe(boxes[1]!.x);
  expect(boxes[1]!.x + 38).toBe(boxes[2]!.x);
  expect(boxes[2]!.x + 38).toBe(boxes[3]!.x);
  expect(boxes[3]!.x + 38).toBe(boxes[4]!.x);
  expect(boxes[4]!.x + 38 + 17).toBe(boxes[5]!.x);
  await expect(play).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(speed).toBeDisabled();
  await expect(interval).toBeDisabled();
  await expect(jump).toBeDisabled();

  await start.click();
  const menu = page.locator('[data-dropdown-portal="true"]');
  await expect(menu).toBeVisible();
  const menuBox = await menu.boundingBox();
  const startBox = await start.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(startBox).not.toBeNull();
  expect(menuBox!.width).toBe(140);
  expect(menuBox!.height).toBe(172);
  expect(menuBox!.y + menuBox!.height + 8).toBe(startBox!.y);
  expect(menuBox!.x).toBe(startBox!.x + 97);
  expect(await menu.evaluate((element) => getComputedStyle(element).fontFamily))
    .toBe(TRADINGVIEW_FONT);
  expect(await menu.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(30, 30, 30)");
  expect(await menu.evaluate((element) => getComputedStyle(element).borderTopColor))
    .toBe("rgb(48, 48, 48)");
  const menuHeading = menu.getByText("选择起点", { exact: true });
  expect((await menuHeading.boundingBox())?.height).toBe(24);
  expect(await menuHeading.evaluate((element) => getComputedStyle(element).fontSize)).toBe("11px");
  const menuItems = menu.getByRole("button");
  await expect(menuItems).toHaveCount(4);
  for (const item of await menuItems.all()) {
    expect((await item.boundingBox())?.height).toBe(34);
    expect(await item.evaluate((element) => getComputedStyle(element).fontSize)).toBe("14px");
  }

  await start.click();
  await page.getByRole("button", { name: /Light theme|浅色主题/ }).click();
  await expect.poll(() => page.locator("html").getAttribute("data-theme")).toBe("light");
  await start.click();
  const lightStartMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(lightStartMenu).toBeVisible();
  expect(await lightStartMenu.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(255, 255, 255)");
  expect(await lightStartMenu.evaluate((element) => getComputedStyle(element).boxShadow))
    .toBe("rgba(0, 0, 0, 0.2) 0px 2px 4px 0px");
  const lightStartItem = lightStartMenu.getByRole("button").first();
  await lightStartItem.hover();
  await expect.poll(() => lightStartItem.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(46, 46, 46)");
  await expect.poll(() => lightStartItem.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(255, 255, 255)");

  await lightStartItem.click();
  await expect(lightStartMenu).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__replaySelectionTest!.snapshot().active))
    .toBe(true);

  await start.click();
  const dateStartMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(dateStartMenu.getByRole("button")).toHaveCount(4);
  await dateStartMenu.getByRole("button").nth(1).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect([dialogBox!.width, dialogBox!.height]).toEqual([304, 584]);
  expect(await dialog.locator("h2").evaluate((element) => getComputedStyle(element).fontSize))
    .toBe("18px");
  expect(await dialog.getByRole("textbox", { name: "日期" }).evaluate((element) => getComputedStyle(element).fontSize))
    .toBe("14px");
  expect(await dialog.getByLabel(/时间|Time/).evaluate((element) => getComputedStyle(element).fontSize))
    .toBe("14px");
  await dialog.getByRole("button", { name: /取消|Cancel/ }).nth(1).click();
  await expect(dialog).toHaveCount(0);

  await expect(page.getByRole("slider", { name: "Replay start bar" })).toBeVisible();
  await expect(page.locator("[data-replay-selection-controls]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() =>
    window.__replayStrokeStyles?.at(-1)?.lineWidth ?? 0,
  )).toBe(1);
  expect(await page.evaluate(() => window.__replayStrokeStyles?.at(-1)?.dash)).toEqual([]);

  const selector = page.getByRole("slider", { name: "Replay start bar" });
  const initialPreview = await page.evaluate(() => window.__replaySelectionTest!.snapshot().previewIndex);
  expect(initialPreview).not.toBeNull();
  const logicalSpan = () => page.evaluate(() => {
    const harness = (window as unknown as {
      __chartInteractionTest: { snapshot: () => { viewport: { logicalRange: { from: number; to: number } | null } } };
    }).__chartInteractionTest;
    const range = harness.snapshot().viewport.logicalRange;
    return range ? Number(range.to) - Number(range.from) : null;
  });
  await expect.poll(logicalSpan).not.toBeNull();
  const originalSpan = (await logicalSpan())!;
  await expect.poll(logicalSpan).toBeCloseTo(originalSpan, 0);
  await selector.press("Enter");
  await expect(speed).toBeEnabled();
  await expect(interval).toBeEnabled();

  await speed.click();
  const speedMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(speedMenu).toBeVisible();
  expect(await speedMenu.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(255, 255, 255)");
  expect(await speedMenu.evaluate((element) => getComputedStyle(element).fontFamily))
    .toBe(TRADINGVIEW_FONT);
  const halfSpeed = speedMenu.getByRole("button").filter({ hasText: "0.5x" });
  expect(await halfSpeed.evaluate((element) => getComputedStyle(element).fontSize)).toBe("14px");
  const selectedSpeed = speedMenu.getByRole("button").filter({ hasText: "1x" }).first();
  expect(await selectedSpeed.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(46, 46, 46)");
  expect(await selectedSpeed.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(255, 255, 255)");
  await halfSpeed.click();
  await expect.poll(() => commandRequests.some((command) => command.type === "set_speed")).toBe(true);
  expect(commandRequests.find((command) => command.type === "set_speed")?.payload?.speed).toBe(0.5);

  await interval.click();
  const intervalMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(intervalMenu).toBeVisible();
  const intervalMenuBox = await intervalMenu.boundingBox();
  expect(intervalMenuBox).not.toBeNull();
  expect([intervalMenuBox!.width, intervalMenuBox!.height]).toEqual([196, 183]);
  expect(await intervalMenu.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(255, 255, 255)");
  const oneMinuteInterval = intervalMenu.getByRole("button", { name: /1 分钟|1分/ });
  expect(await oneMinuteInterval.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(46, 46, 46)");
  expect(await oneMinuteInterval.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(255, 255, 255)");
  const autoInterval = intervalMenu.getByRole("button", { name: "自动选择周期" });
  expect(await autoInterval.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgba(0, 0, 0, 0)");
  const autoTrack = autoInterval.locator("span[aria-hidden='true']", {});
  expect(await autoTrack.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(46, 46, 46)");
  await intervalMenu.getByRole("button", { name: /1 秒/ }).click();
  await expect.poll(() => commandRequests.some((command) => command.type === "set_replay_interval" && command.payload?.replayInterval === "1s")).toBe(true);

  await start.click();
  const earliestMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(earliestMenu.getByRole("button")).toHaveCount(4);
  const beforeEarliest = String(currentSnapshotTime());
  const forkCountBeforeEarliest = forkRequests.length;
  const seekCountBeforeEarliest = commandRequests.filter((command) => command.type === "seek").length;
  await earliestMenu.getByRole("button").nth(2).click();
  await expectNavigation(
    beforeEarliest,
    availableRange()!.first,
    forkCountBeforeEarliest,
    seekCountBeforeEarliest,
  );

  const firstAvailableSeconds = Date.parse(availableRange()!.first) / 1000;
  const lastAvailableSeconds = Date.parse(availableRange()!.last) / 1000;
  const expectedRandomTime = new Date(Math.floor(
    firstAvailableSeconds + 0.5 * Math.max(1, lastAvailableSeconds - firstAvailableSeconds),
  ) * 1000).toISOString();
  const beforeRandom = String(currentSnapshotTime());
  const forkCountBeforeRandom = forkRequests.length;
  const seekCountBeforeRandom = commandRequests.filter((command) => command.type === "seek").length;
  await page.evaluate(() => {
    const target = window as unknown as { __replayOriginalRandom?: () => number };
    target.__replayOriginalRandom = Math.random;
    Math.random = () => 0.5;
  });
  await start.click();
  const randomMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(randomMenu.getByRole("button")).toHaveCount(4);
  await randomMenu.getByRole("button").nth(3).click();
  await page.evaluate(() => {
    const target = window as unknown as { __replayOriginalRandom?: () => number };
    if (target.__replayOriginalRandom) Math.random = target.__replayOriginalRandom;
    delete target.__replayOriginalRandom;
  });
  await expectNavigation(beforeRandom, expectedRandomTime, forkCountBeforeRandom, seekCountBeforeRandom);

  await start.click();
  const dateMenu = page.locator('[data-dropdown-portal="true"]');
  await expect(dateMenu.getByRole("button")).toHaveCount(4);
  await dateMenu.getByRole("button").nth(1).click();
  const validDateDialog = page.getByRole("dialog");
  await expect(validDateDialog).toBeVisible();
  const dateFields = await page.evaluate((baseTime) => {
    const date = new Date(Date.parse(baseTime) + 86400_000);
    const pad = (value: number) => String(value).padStart(2, "0");
    return {
      date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    };
  }, String(currentSnapshotTime()));
  await validDateDialog.getByRole("textbox", { name: "日期" }).fill(dateFields.date);
  await validDateDialog.getByLabel("时间").fill(dateFields.time);
  const expectedDateTime = await page.evaluate((value) => new Date(value).toISOString(), `${dateFields.date}T${dateFields.time}`);
  const beforeDate = String(currentSnapshotTime());
  const forkCountBeforeDate = forkRequests.length;
  const seekCountBeforeDate = commandRequests.filter((command) => command.type === "seek").length;
  await validDateDialog.getByRole("button").last().click();
  await expectNavigation(beforeDate, expectedDateTime, forkCountBeforeDate, seekCountBeforeDate);

  await close.click();
  await expect(toolbar).toHaveCount(0);
  await expect(selectionCanvas).toHaveAttribute("aria-hidden", "true");
  expect(await selectionCanvas.evaluate((element) => getComputedStyle(element).cursor)).toBe("default");
});
