import type { IChartApi, IRange, Time } from "lightweight-charts";
import { chartPriceScale, visiblePriceScaleSide } from "./chartPriceScaleSide";
import type { ChartViewportController } from "./chartViewportController";
import { drawingCommandManager } from "./drawing/history/CommandManager";

const SETTLE_MS = 140;
const inputOptions = { capture: true, passive: true } as const;

function rangesMatch(a: IRange<number> | null, b: IRange<number> | null) {
  if (!a || !b) return a === b;
  return Math.abs(a.from - b.from) < 0.0001 && Math.abs(a.to - b.to) < 0.0001;
}

function viewportSnapshot(chart: IChartApi, anchor?: Time) {
  const timeScale = chart.timeScale();
  const index = anchor === undefined ? null : timeScale.timeToIndex(anchor);
  const range = timeScale.getVisibleLogicalRange();
  const offset = Number(index ?? 0);
  const time = range && { from: range.from - offset, to: range.to - offset };
  const prices = chart.panes().flatMap((pane, i) => {
    const side = visiblePriceScaleSide(chart, i);
    const scale = chartPriceScale(chart, side, i);
    if (!scale) return [];
    const auto = scale.options().autoScale;
    return [{ pane, side, auto, range: auto ? null : scale.getVisibleRange() }];
  });
  return { time, prices };
}

export function installChartViewportHistory(
  chart: IChartApi,
  container: HTMLElement,
  controller: ChartViewportController,
  marketKey: () => string,
  latestTime: () => Time | undefined,
  invalidate: () => void,
) {
  const timeScale = chart.timeScale();
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pointers = new Set<number>();

  type View = ReturnType<typeof viewportSnapshot>;
  const scopeKey = () => container.dataset?.historyScope ?? drawingCommandManager.scope;
  let unregister: (() => void) | undefined;
  let pending: { scope: string; market: string; anchor?: Time; before: View } | undefined;

  function commit() {
    if (pointers.size || !pending) return;
    clearTimeout(timer);
    const { scope, market, anchor, before } = pending;
    unregister?.();
    unregister = undefined;
    pending = undefined;
    if (scope !== scopeKey() || market !== marketKey()) return;
    const after = viewportSnapshot(chart, anchor);
    const timeChanged = Boolean(before.time && after.time && !rangesMatch(before.time, after.time));
    const changedPanes = new Set(before.prices.filter((previous) => {
      const next = after.prices.find(({ pane, side }) => pane === previous.pane && side === previous.side);
      return next && (previous.auto !== next.auto || !rangesMatch(previous.range, next.range));
    }).map(({ pane }) => pane));
    if (!timeChanged && !changedPanes.size) return;

    function restore(view: View) {
      if (disposed || scope !== scopeKey() || market !== marketKey()) return;
      const index = anchor === undefined ? 0 : timeScale.timeToIndex(anchor);
      if (timeChanged && view.time && index !== null) {
        controller.setLogicalRange({
          from: view.time.from + index,
          to: view.time.to + index,
        }, "history-restore");
      }
      const panes = chart.panes();
      for (const { pane, side, auto, range } of view.prices) {
        const paneIndex = panes.indexOf(pane);
        if (!changedPanes.has(pane) || paneIndex < 0) continue;
        const scale = chartPriceScale(chart, side, paneIndex);
        if (auto) scale?.setAutoScale(true);
        else if (range) scale?.setVisibleRange(range);
      }
      invalidate();
    }

    drawingCommandManager.recordApplied({
      label: "Change Chart View",
      execute: () => restore(after),
      undo: () => restore(before),
    }, scope);
  }

  function scheduleCommit() {
    if (!pending || pointers.size) return;
    clearTimeout(timer);
    timer = setTimeout(commit, SETTLE_MS);
  }

  function start() {
    const scope = scopeKey();
    if (pending?.market === marketKey() && pending.scope === scope) return;
    unregister?.();
    const candidate = latestTime();
    const anchor = candidate !== undefined && timeScale.timeToIndex(candidate) !== null
      ? candidate
      : undefined;
    const before = viewportSnapshot(chart, anchor);
    pending = before.time ? { scope, market: marketKey(), anchor, before } : undefined;
    unregister = pending && drawingCommandManager.registerPendingRecorder(commit, scope);
  }

  const unsubscribe = controller.subscribe(({ cause }) => {
    if (cause === "user") scheduleCommit();
  });
  const detach = listenForViewportInput(container, pointers, start, commit, scheduleCommit);
  return () => {
    disposed = true;
    clearTimeout(timer);
    unregister?.();
    unsubscribe();
    detach();
  };
}

function listenForViewportInput(
  container: HTMLElement,
  pointers: Set<number>,
  start: () => void,
  commit: () => void,
  scheduleCommit: () => void,
) {
  function pointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    commit();
    start();
    pointers.add(event.pointerId);
  }

  function pointerEnd(event: PointerEvent) {
    if (pointers.delete(event.pointerId)) scheduleCommit();
  }

  function onDiscreteInput() {
    start();
    scheduleCommit();
  }

  function onBlur() {
    pointers.clear();
    scheduleCommit();
  }

  container.addEventListener("pointerdown", pointerDown, inputOptions);
  container.addEventListener("wheel", onDiscreteInput, inputOptions);
  container.addEventListener("dblclick", onDiscreteInput, inputOptions);
  window.addEventListener("pointerup", pointerEnd, inputOptions);
  window.addEventListener("pointercancel", pointerEnd, inputOptions);
  window.addEventListener("blur", onBlur);

  return () => {
    container.removeEventListener("pointerdown", pointerDown, true);
    container.removeEventListener("wheel", onDiscreteInput, true);
    container.removeEventListener("dblclick", onDiscreteInput, true);
    window.removeEventListener("pointerup", pointerEnd, true);
    window.removeEventListener("pointercancel", pointerEnd, true);
    window.removeEventListener("blur", onBlur);
  };
}
