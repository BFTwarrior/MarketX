"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { addDrawingAtom, drawingChartIdAtom, drawingLayoutIdAtom } from "@/store/chartStore";
import { chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { chartAlertTargetAtom, indicatorBrowserOpenAtom } from "@/store/chartContextUiStore";
import { createAlertDialogOpenAtom, showRightPanelTabAtom } from "@/store/uiStore";
import { addWatchlistSymbolAtom, removeWatchlistSymbolAtom, watchlistSymbolsAtom } from "@/store/watchlistStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { useFloatingSurface } from "@/hooks/useFloatingSurface";
import { useI18n } from "@/hooks/useI18n";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { fmtPrice } from "@/utils/format";
import type { Candle } from "@/types";
import { ChartContextSeriesIcon } from "./ChartContextSeriesIcon";
import { ChartPopupSurface } from "./ChartPopupSurface";
import { ReferenceChartIcon } from "./ReferenceChartIcon";
import { resetChartView } from "./chartRegistry";
import { CHART_MENU_METRICS, chartTemplateSubmenuPosition } from "./chartContextMenuModel";
import { getViewportRect } from "@/utils/viewport";
import { useDrawingBulkActions } from "./drawing/bulk/useDrawingBulkActions";
import { drawingClipboard, preparePastedDrawings } from "./drawing/history/ClipboardManager";

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  price: number;
  time: number;
  lockTime?: number;
  target?: "plot" | "series";
}

type Item = { id: string; label: string; icon?: React.ReactNode; shortcut?: string; disabled?: boolean; submenu?: boolean; checked?: boolean; action?: () => void };
type Props = {
  state: ContextMenuState;
  symbol: string;
  precision?: number;
  candles: readonly Candle[];
  onClose: () => void;
  onLockTime: (time: number | null) => void;
  timeLockActive: boolean;
  canManageDrawings: boolean;
  onTable: () => void;
  onHide: () => void;
  onAxis: () => void;
  axisSide: "left" | "right";
};

function useContextMenuGroups({ state, symbol, candles, precision, onLockTime, timeLockActive, canManageDrawings, onTable, onHide, onAxis, axisSide }: Props): Item[][] {
  const { t } = useI18n();
  const bulk = useDrawingBulkActions();
  const addDrawing = useSetAtom(addDrawingAtom);
  const chartId = useAtomValue(drawingChartIdAtom);
  const layoutId = useAtomValue(drawingLayoutIdAtom);
  const openSettings = useSetAtom(chartSettingsDialogOpenAtom);
  const setAlertTarget = useSetAtom(chartAlertTargetAtom);
  const openAlert = useSetAtom(createAlertDialogOpenAtom);
  const openIndicators = useSetAtom(indicatorBrowserOpenAtom);
  const showRightPanel = useSetAtom(showRightPanelTabAtom);
  const addWatchlist = useSetAtom(addWatchlistSymbolAtom);
  const removeWatchlist = useSetAtom(removeWatchlistSymbolAtom);
  const inWatchlist = useAtomValue(watchlistSymbolsAtom).includes(symbol);
  const replay = Boolean(useReplayClientProjection().snapshot);
  const ticker = symbol.split(":").at(-1) ?? symbol;
  const price = fmtPrice(state.price, precision ?? getMarketSymbol(symbol)?.pricePrecision ?? 2);
  const validPrice = Number.isFinite(state.price) && state.price > 0;
  const below = state.price <= (candles.at(-1)?.close ?? state.price);
  const fail = (error: unknown, title: string) => reportFrontendError(error, { title, logPrefix: "Chart context menu" });
  const clipboard: Item[] = [
    { id: "copy", label: t("chartMenu.copyPrice", { price }), action: () => {
      void drawingClipboard.copyText(price).catch((error) => fail(error, t("chartParity.copyFailed")));
    } },
    { id: "paste", label: t("chartParity.paste"), shortcut: "Ctrl + V", action: () => {
      void drawingClipboard.readOriginals().then((drawings) => {
        if (drawings.length === 0) throw new Error("No supported drawing on the clipboard");
        for (const drawing of preparePastedDrawings(drawings, { symbol, layoutId, chartId })) {
          addDrawing(drawing);
        }
      }).catch((error) => fail(error, t("chartParity.pasteFailed")));
    } },
  ];
  const alert: Item = { id: "alert", label: t("chartParity.alert", { ticker, price }), icon: <ReferenceChartIcon name="alert" />, shortcut: "Alt + A", disabled: replay || !validPrice, action: () => {
    setAlertTarget({ symbol, price: state.price });
    openAlert(true);
  } };
  const orderTicket: Item = { id: "order", label: t("chartParity.order", { ticker, price }), icon: <ReferenceChartIcon name="order" />, shortcut: "Shift + T", disabled: true };
  const table: Item = { id: "table", label: t("chartParity.table"), disabled: candles.length === 0, action: onTable };
  const settings: Item = { id: "settings", label: t("chartMenu.settings"), icon: <ReferenceChartIcon name="settings" />, action: () => openSettings(true) };
  const indicator: Item = { id: "indicators", label: t("chartParity.indicators", { ticker }), icon: <ChartContextSeriesIcon name="addIndicator" />, action: () => openIndicators(true) };
  if (state.target === "series") return [
    [alert, orderTicket, indicator],
    [{ id: "info", label: t("chartParity.info"), icon: <ChartContextSeriesIcon name="info" />, disabled: true },
     { id: "indicatorTypes", label: t("chartParity.indicatorTypes"), icon: <ChartContextSeriesIcon name="indicatorTypes" />, submenu: true, disabled: true }],
    clipboard, [table],
    [{ id: "orderLayers", label: t("chartParity.orderLayers"), icon: <ChartContextSeriesIcon name="layers" />, submenu: true, disabled: true },
     { id: "scale", label: t(axisSide === "left" ? "chartParity.scaleLeft" : "chartParity.scaleRight"), icon: <ChartContextSeriesIcon name="scale" />, action: onAxis },
     { id: "hide", label: t("chartParity.hide"), icon: <ChartContextSeriesIcon name="hide" />, action: onHide }],
    [{ id: "watchlist", label: t(inWatchlist ? "chartMenu.watchlist.remove" : "chartMenu.watchlist.add", { symbol: ticker }), icon: <ChartContextSeriesIcon name="watchlist" />, action: () => inWatchlist ? removeWatchlist(symbol) : addWatchlist(symbol) },
     { id: "note", label: t("chartParity.note", { ticker }), icon: <ChartContextSeriesIcon name="note" />, shortcut: "Alt + N", disabled: true }],
    [settings],
  ];
  return [
    [{ id: "reset", label: t("chartMenu.resetView"), icon: <ReferenceChartIcon name="reset" />, shortcut: "Alt + R", action: () => resetChartView() }],
    clipboard,
    [alert,
     { id: "sell", label: t(below ? "chartParity.sellStop" : "chartParity.sellLimit", { ticker, price }), icon: <ReferenceChartIcon name="sell" />, shortcut: "Alt + Shift + S", disabled: true },
     { id: "buy", label: t(below ? "chartParity.buyLimit" : "chartParity.buyStop", { ticker, price }), icon: <ReferenceChartIcon name="buy" />, disabled: true },
     orderTicket],
    [{ id: "lock", label: t("chartParity.lock"), checked: timeLockActive, disabled: !timeLockActive && state.lockTime == null, action: () => {
      if (timeLockActive) onLockTime(null);
      else if (state.lockTime != null) onLockTime(state.lockTime);
    } }],
    [table, { id: "objects", label: t("chartParity.objects"), action: () => showRightPanel("objects") }, { id: "template", label: t("chartParity.template"), submenu: true }],
    ...(canManageDrawings && bulk.drawings.length ? [[{ id: "removeDrawings", label: t("chartMenu.removeDrawingsCount", { count: bulk.drawings.length }), action: () => bulk.remove({ kind: "all" }) }]] : []),
    [settings],
  ];
}

export function ChartContextMenu(props: Props) {
  const { state, onClose } = props;
  const groups = useContextMenuGroups(props);
  const { surfaceRef, layout } = useFloatingSurface({ x: state.x, y: state.y });
  const { t } = useI18n();
  const [templatePosition, setTemplatePosition] = useState<{ left: number; top: number } | null>(null);
  const openTemplate = (button: HTMLButtonElement) => {
    const surface = surfaceRef.current;
    if (!surface) return;
    setTemplatePosition(chartTemplateSubmenuPosition(surface.getBoundingClientRect(), button.getBoundingClientRect(), getViewportRect()));
  };
  useEffect(() => {
    const closeSubmenu = () => setTemplatePosition(null);
    window.addEventListener("resize", closeSubmenu);
    window.visualViewport?.addEventListener("scroll", closeSubmenu);
    window.visualViewport?.addEventListener("resize", closeSubmenu);
    return () => {
      window.removeEventListener("resize", closeSubmenu);
      window.visualViewport?.removeEventListener("scroll", closeSubmenu);
      window.visualViewport?.removeEventListener("resize", closeSubmenu);
    };
  }, []);
  useEffect(() => {
    const raf = requestAnimationFrame(() => surfaceRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [state.x, state.y, surfaceRef]);

  function onMenuKeyDown(event: React.KeyboardEvent) {
    if (templatePosition && (event.key === "ArrowLeft" || event.key === "Escape")) {
      event.preventDefault();
      event.stopPropagation();
      setTemplatePosition(null);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = Array.from(surfaceRef.current?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]:not(:disabled)') ?? []);
    if (!buttons.length) return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === "ArrowDown" ? (at + 1) % buttons.length : (at <= 0 ? buttons.length - 1 : at - 1);
    buttons[index]?.focus();
  }
  if (typeof document === "undefined") return null;
  return createPortal(
    <ChartPopupSurface ref={surfaceRef} clampToBounds={false} dragLabel="Move chart actions menu" showDragHandle={false} onDismiss={onClose}
      role="menu" tabIndex={-1} data-plot-context-menu data-context-target={state.target ?? "plot"} aria-label="Chart actions" onKeyDown={onMenuKeyDown} onMouseLeave={() => setTemplatePosition(null)}
      style={{ left: layout.x, top: layout.y, width: state.target === "series" ? 334 : CHART_MENU_METRICS.width, maxWidth: layout.maxWidth || undefined, maxHeight: layout.maxHeight || undefined, fontFamily: "var(--font-sans)", borderRadius: CHART_MENU_METRICS.radius, boxShadow: "0 0 2px var(--border-strong), 0 3px 9px rgb(0 0 0 / 8%)" }}
      className="fixed z-1000 overflow-visible bg-terminal-raised outline-hidden">
      <div className="context-menu-pop overflow-x-hidden overflow-y-auto rounded-[inherit] p-[6px]" style={{ maxHeight: layout.maxHeight || undefined }} onScroll={() => setTemplatePosition(null)}>
      {groups.map((group, index) => <div key={group[0].id} role="presentation">
        {index > 0 && <div role="separator" className="flex h-[13px] items-center"><div className="h-px w-full bg-terminal-border" /></div>}
        {group.map((item) => <button key={item.id} data-chart-menu-action={item.id} role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.checked} type="button" tabIndex={-1} disabled={item.disabled}
          aria-haspopup={item.id === "template" ? "menu" : undefined} aria-expanded={item.id === "template" ? Boolean(templatePosition) : undefined}
          onMouseEnter={(event) => item.id === "template" ? openTemplate(event.currentTarget) : setTemplatePosition(null)}
          onFocus={() => { if (item.id !== "template") setTemplatePosition(null); }}
          onKeyDown={(event) => { if (item.id === "template" && event.key === "ArrowRight") { event.preventDefault(); openTemplate(event.currentTarget); } }}
          onClick={(event) => { if (item.id === "template") { openTemplate(event.currentTarget); return; } item.action?.(); onClose(); }}
          className={`group flex h-8 w-full items-center rounded-[6px] pr-2.5 text-left text-sm font-normal leading-5 text-ink outline-hidden hover:bg-terminal-hover focus-visible:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent ${item.id === "template" && templatePosition ? "bg-terminal-hover" : ""}`}>
          <span className="flex w-9 shrink-0 items-center justify-center">{item.checked ? <Check size={18} aria-hidden="true" /> : item.icon}</span>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.shortcut && <span className="ml-6 shrink-0 text-xs text-ink-muted group-disabled:text-ink-faint">{item.shortcut}</span>}
          {item.submenu && <ChevronRight size={14} strokeWidth={1.25} className="ml-2 shrink-0 text-ink-muted" />}
        </button>)}
      </div>)}
      </div>
      {templatePosition && <div role="menu" aria-label={t("chartParity.template")} data-chart-template-submenu
        className="absolute z-10 rounded-[10px] bg-terminal-raised py-[6px] shadow-floating"
        style={{ left: templatePosition.left, top: templatePosition.top, width: 84, maxWidth: layout.maxWidth || undefined }}>
        <button type="button" role="menuitem" disabled className="h-8 w-full px-3 text-left text-sm text-ink-faint cursor-default">{t("chartParity.templateSaveAs")}</button>
      </div>}
    </ChartPopupSurface>, document.body,
  );
}
