"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi } from "lightweight-charts";
import { Check } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { chartSettingsActiveTabAtom, chartSettingsAtom, chartSettingsDialogOpenAtom, saveChartSettingsAtom } from "@/store/chartSettingsStore";
import type { ChartScaleMode } from "@/store/chartSettingsModel";
import type { MarketQuote } from "@/types/marketData";
import { appLanguageAtom } from "@/store/localeStore";
import { chartTimeZoneAtom, setChartTimeZoneAtom } from "@/store/chartStore";
import { CHART_TIME_ZONE_OPTIONS } from "./chartTimeNavigation";
import { useFloatingSurface } from "@/hooks/useFloatingSurface";
import { ChartPopupSurface } from "./ChartPopupSurface";
import { currentPriceToBarRatio } from "./chartPriceRatioLock";
import { cn } from "@/utils/cn";

/** Grace period before leaving the menu closes an open submenu. */
const SUBMENU_CLOSE_DELAY_MS = 240;

export type ChartAxisMenuState = {
  axis: "price" | "time";
  x: number;
  y: number;
  priceScale: "left" | "right";
};

function TvResetIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="19" height="19" fill="none">
      <path d="M4.25 8.1A6.25 6.25 0 1 1 5.8 14.7" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M4.25 4.75v3.6h3.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TvSettingsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
      <path d="m7.1 2.7 5.8 0 3.0 5-3 5H7.1l-3-5 3-5Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
      <circle cx="10" cy="7.7" r="1.8" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

export function ChartAxisContextMenu({
  chart,
  state,
  quote,
  onClose,
}: {
  chart: IChartApi;
  state: ChartAxisMenuState;
  quote?: MarketQuote | null;
  onClose: () => void;
}) {
  const settings = useAtomValue(chartSettingsAtom);
  const language = useAtomValue(appLanguageAtom);
  const currentTimeZone = useAtomValue(chartTimeZoneAtom);
  const saveSettings = useSetAtom(saveChartSettingsAtom);
  const setTimeZone = useSetAtom(setChartTimeZoneAtom);
  const setActiveTab = useSetAtom(chartSettingsActiveTabAtom);
  const setSettingsOpen = useSetAtom(chartSettingsDialogOpenAtom);
  const [activeSubmenu, setActiveSubmenu] = useState<"labels" | "lines" | "timeZones" | null>(null);
  const [submenuTop, setSubmenuTop] = useState(0);
  const [timeZoneSubmenuMaxHeight, setTimeZoneSubmenuMaxHeight] = useState(320);
  const [submenuSide, setSubmenuSide] = useState<"left" | "right">("right");
  const submenuCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const { surfaceRef, layout } = useFloatingSurface({ x: state.x, y: state.y });
  const chinese = language === "zh";
  const label = (zh: string, en: string) => chinese ? zh : en;
  const closeAnd = (action: () => void) => () => {
    action();
    onClose();
  };
  const openSettings = (tab: "scales" | "symbol") => closeAnd(() => {
    setActiveTab(tab);
    setSettingsOpen(true);
  });
  const updateSettings = (scales: Partial<typeof settings.scales>) => {
    saveSettings({ ...settings, scales: { ...settings.scales, ...scales } });
  };
  // Resolved before the item list so menu actions never depend on declaration
  // order inside the render body.
  const scaleApi = chart.priceScale(state.priceScale);
  const scaleOptions = scaleApi.options();
  const openSubmenu = (name: "labels" | "lines" | "timeZones", trigger: HTMLElement) => {
    if (submenuCloseTimer.current) clearTimeout(submenuCloseTimer.current);
    submenuCloseTimer.current = null;
    const root = surfaceRef.current;
    if (root) {
      const rootRect = root.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const submenuWidth = name === "timeZones" ? 192 : 244;
      const rightSpace = viewportWidth - rootRect.right - 8;
      const leftSpace = rootRect.left - 8;
      setSubmenuSide(rightSpace >= submenuWidth || rightSpace >= leftSpace ? "right" : "left");
      const requestedTop = triggerRect.top - rootRect.top;
      if (name === "timeZones") {
        setTimeZoneSubmenuMaxHeight(Math.max(96, Math.min(320, viewportHeight - 20)));
      }
      setSubmenuTop(requestedTop);
    }
    setActiveSubmenu(name);
  };
  useLayoutEffect(() => {
    if (!activeSubmenu) return;
    const root = surfaceRef.current;
    const submenu = submenuRef.current;
    if (!root || !submenu) return;

    const constrainToViewport = () => {
      const rootRect = root.getBoundingClientRect();
      const submenuRect = submenu.getBoundingClientRect();
      const viewportTop = window.visualViewport?.offsetTop ?? 0;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const minTop = viewportTop + 10 - rootRect.top;
      const maxTop = viewportTop + viewportHeight - 10 - submenuRect.height - rootRect.top;
      const currentTop = submenuRect.top - rootRect.top;
      const nextTop = Math.max(minTop, Math.min(currentTop, maxTop));
      setSubmenuTop((previous) => Math.abs(previous - nextTop) < 0.5 ? previous : nextTop);
    };

    constrainToViewport();
    const observer = new ResizeObserver(constrainToViewport);
    observer.observe(root);
    observer.observe(submenu);
    window.addEventListener("resize", constrainToViewport);
    window.visualViewport?.addEventListener("resize", constrainToViewport);
    window.visualViewport?.addEventListener("scroll", constrainToViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", constrainToViewport);
      window.visualViewport?.removeEventListener("resize", constrainToViewport);
      window.visualViewport?.removeEventListener("scroll", constrainToViewport);
    };
  }, [activeSubmenu, surfaceRef]);

  const keepSubmenuOpen = () => {
    if (submenuCloseTimer.current) clearTimeout(submenuCloseTimer.current);
    submenuCloseTimer.current = null;
  };
  // Leaving the menu closes an open submenu, but only after a short grace
  // period so a pointer that briefly crosses the gap does not lose it.
  const scheduleSubmenuClose = () => {
    keepSubmenuOpen();
    submenuCloseTimer.current = setTimeout(() => {
      submenuCloseTimer.current = null;
      setActiveSubmenu(null);
    }, SUBMENU_CLOSE_DELAY_MS);
  };
  useEffect(() => () => {
    if (submenuCloseTimer.current) clearTimeout(submenuCloseTimer.current);
  }, []);
  const modeItem = (mode: ChartScaleMode, zh: string, en: string) => ({
    name: label(zh, en),
    radio: true as const,
    selected: settings.scales.mode === mode,
    action: closeAnd(() => updateSettings({ mode })),
  });
  const togglePriceRatioLock = () => closeAnd(() => {
    const lock = !settings.scales.lockPriceToBarRatio;
    scaleApi.setAutoScale(!lock);
    // Capture the live price-per-bar ratio so the row shows the value the lock
    // actually enforces instead of a stale stored number.
    const ratio = lock ? currentPriceToBarRatio(chart, state.priceScale) : null;
    updateSettings({
      lockPriceToBarRatio: lock,
      ...(ratio == null ? {} : { lockedPriceToBarRatio: Number(ratio.toFixed(4)) }),
    });
  })();

  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      surfaceRef.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [surfaceRef]);

  const items = state.axis === "price"
    ? [
        { name: label("重置价格坐标", "Reset price scale"), icon: TvResetIcon, hotkey: "Alt + R", action: closeAnd(() => { scaleApi.setAutoScale(true); updateSettings({ mode: "normal", scaleInverted: false, lockPriceToBarRatio: false }); }) },
        { divider: true as const },
        { name: label("自动（调整数据适于屏幕）", "Auto (fit data to screen)"), selected: Boolean(scaleOptions.autoScale), action: closeAnd(() => scaleApi.setAutoScale(true)) },
        { name: label("锁定价格对K线比例", "Lock price to bar ratio"), selected: settings.scales.lockPriceToBarRatio, detail: settings.scales.lockedPriceToBarRatio.toFixed(4), action: togglePriceRatioLock },
        { name: label("仅缩放价格图表", "Scale price chart only"), selected: settings.scales.scalePriceOnly, action: closeAnd(() => updateSettings({ scalePriceOnly: !settings.scales.scalePriceOnly })) },
        { name: label(settings.scales.scaleInverted ? "恢复价格坐标方向" : "反转价格坐标", settings.scales.scaleInverted ? "Restore price scale direction" : "Invert price scale"), selected: settings.scales.scaleInverted, hotkey: "Alt + I", action: closeAnd(() => updateSettings({ scaleInverted: !settings.scales.scaleInverted })) },
        { divider: true as const },
        modeItem("normal", "常规", "Normal"),
        modeItem("percent", "百分比", "Percentage"),
        modeItem("base100", "基准 100", "Indexed to 100"),
        { ...modeItem("log", "对数", "Logarithmic"), hotkey: "Alt + L" },
        { divider: true as const },
        { name: label(state.priceScale === "left" ? "移至右侧" : "移至左侧", state.priceScale === "left" ? "Move scale to right" : "Move scale to left"), action: closeAnd(() => updateSettings({ axisPosition: state.priceScale === "left" ? "right" : "left" })) },
        { divider: true as const },
        { name: label("标签", "Labels"), submenu: "labels" as const },
        { name: label("线条", "Lines"), submenu: "lines" as const },
        { name: label("加号按钮", "Plus button"), selected: settings.scales.plusButtonVisible, action: closeAnd(() => updateSettings({ plusButtonVisible: !settings.scales.plusButtonVisible })) },
        { divider: true as const },
        { name: label("更多设置…", "More settings"), icon: TvSettingsIcon, action: openSettings("scales") },
      ]
    : [
        { name: label("重置时间坐标", "Reset time scale"), action: closeAnd(() => { chart.timeScale().resetTimeScale(); chart.timeScale().scrollToRealTime(); }) },
        { name: label("时区", "Time zone"), submenu: "timeZones" as const },
        { name: label("交易时段", "Trading session"), action: openSettings("symbol") },
        { divider: true as const },
        { name: label("图表设置", "Chart settings"), action: openSettings("scales") },
      ];

  if (typeof document === "undefined") return null;
  const menuName = state.axis === "price" ? label("价格坐标操作", "Price axis actions") : label("时间坐标操作", "Time axis actions");

  return createPortal(
    <>
      <ChartPopupSurface
        ref={surfaceRef}
        dragLabel={menuName}
        showDragHandle={false}
        clampToBounds={false}
        resetKey={`${state.axis}:${state.x}:${state.y}`}
        onDismiss={onClose}
        role="menu"
        aria-label={menuName}
        onPointerEnter={keepSubmenuOpen}
        onPointerLeave={(event) => {
          const related = event.relatedTarget;
          if (related instanceof Node && surfaceRef.current?.contains(related)) return;
          scheduleSubmenuClose();
        }}
        style={{
          left: layout.x,
          top: layout.y,
          maxWidth: layout.maxWidth || undefined,
          maxHeight: layout.maxHeight || undefined,
        }}
        className="tv-chart-menu fixed z-1000 box-border w-[236px] min-w-[236px] overflow-visible rounded-[8px] border border-terminal-border-strong bg-terminal-raised p-1 shadow-[0_8px_28px_rgba(15,23,42,.18)]"
      >
        {items.map((item, index) => "divider" in item ? (
          <div key={`divider-${index}`} className="my-1 h-px bg-terminal-border" />
        ) : (
          <button
            key={item.name}
            type="button"
            role={"radio" in item ? "menuitemradio" : "selected" in item ? "menuitemcheckbox" : "menuitem"}
            aria-checked={"selected" in item ? Boolean(item.selected) : undefined}
            aria-haspopup={"submenu" in item ? "menu" : undefined}
            aria-expanded={"submenu" in item ? activeSubmenu === item.submenu : undefined}
            onMouseEnter={(event) => {
              if ("submenu" in item && item.submenu) openSubmenu(item.submenu, event.currentTarget);
              else setActiveSubmenu(null);
            }}
            onFocus={(event) => {
              if ("submenu" in item && item.submenu) openSubmenu(item.submenu, event.currentTarget);
            }}
            onClick={(event) => {
              if ("submenu" in item && item.submenu) openSubmenu(item.submenu, event.currentTarget);
              else item.action();
            }}
            disabled={"disabled" in item ? Boolean(item.disabled) : undefined}
            className={cn(
              "flex h-[34px] w-full items-center rounded-[4px] px-2 text-left text-[13px] text-ink outline-hidden hover:bg-terminal-hover focus-visible:bg-terminal-hover disabled:cursor-default disabled:opacity-50",
            )}
          >
            <span aria-hidden="true" className="tv-menu-leading inline-flex w-[18px] shrink-0 items-center justify-center text-ink">
              {"icon" in item && item.icon ? <item.icon /> : "selected" in item && item.selected ? <Check size={16} strokeWidth={1.8} /> : null}
            </span>
            <span className="tv-menu-label min-w-0 flex-1">{item.name}</span>
            {"submenu" in item ? <span aria-hidden="true" className="tv-menu-trailing ml-2 inline-flex w-4 shrink-0 justify-end text-[16px] leading-none text-ink">›</span> : "hotkey" in item && item.hotkey ? <span aria-hidden="true" className="tv-menu-trailing ml-2 min-w-[38px] shrink-0 text-right text-xs text-ink-muted">{item.hotkey}</span> : "detail" in item && item.detail ? <span aria-hidden="true" className="tv-menu-trailing ml-2 min-w-[38px] shrink-0 text-right text-xs text-ink-muted">{item.detail}</span> : <span aria-hidden="true" className="tv-menu-trailing ml-2 min-w-[38px] shrink-0" />}
          </button>
        ))}
        {state.axis === "price" && (activeSubmenu === "labels" || activeSubmenu === "lines") && (
          <div
            ref={submenuRef}
            data-axis-submenu={activeSubmenu}
            role="menu"
            aria-label={activeSubmenu === "labels" ? label("标签选项", "Label options") : label("线条选项", "Line options")}
            onPointerEnter={keepSubmenuOpen}
            className={cn("tv-chart-menu absolute box-border w-[248px] min-w-[248px] rounded-[6px] border border-terminal-border bg-terminal-raised p-1 shadow-[0_8px_24px_rgba(15,23,42,.16)]", submenuSide === "right" ? "left-full" : "right-full")}
            style={{ top: submenuTop }}
          >
            {activeSubmenu === "labels" ? (
              <>
                {[
                  { name: label("商品名称标签", "Symbol name label"), checked: settings.scales.symbolCodeMode !== "hidden", action: () => updateSettings({ symbolCodeMode: settings.scales.symbolCodeMode === "hidden" ? "name" : "hidden" }) },
                  { name: label("商品最新价格标签", "Symbol latest price label"), checked: settings.scales.currentPriceMarkerVisible, action: () => updateSettings({ currentPriceMarkerVisible: !settings.scales.currentPriceMarkerVisible }) },
                  { name: label("商品前一日收盘价标签", "Symbol previous close label"), checked: settings.scales.previousCloseLabelVisible, disabled: quote?.prevClose == null, action: () => updateSettings({ previousCloseLabelVisible: !settings.scales.previousCloseLabelVisible }) },
                  { name: label("盘前/盘后/夜间市场价格标签", "Pre/post-market price labels"), checked: false, disabled: true, title: label("当前商品没有时段行情", "Session prices are not available for this symbol") },
                  { name: label("高低价标签", "High/low labels"), checked: settings.scales.highLowMode !== "hidden", disabled: quote?.high == null || quote?.low == null, action: () => updateSettings({ highLowMode: settings.scales.highLowMode === "hidden" ? "valueLine" : "hidden" }) },
                  { name: label("Bid和Ask标签", "Bid and Ask labels"), checked: settings.scales.bidAskMode !== "hidden", disabled: quote?.bid == null || quote?.ask == null, action: () => updateSettings({ bidAskMode: settings.scales.bidAskMode === "hidden" ? "valueLine" : "hidden" }) },
                  { name: label("指标和财务名称标签", "Indicator and financial name labels"), checked: settings.scales.indicatorNamesVisible, action: () => updateSettings({ indicatorNamesVisible: !settings.scales.indicatorNamesVisible }) },
                  { name: label("指标和财务值标签", "Indicator and financial value labels"), checked: settings.scales.indicatorValuesVisible, action: () => updateSettings({ indicatorValuesVisible: !settings.scales.indicatorValuesVisible }) },
                  { name: label("当前K线结束倒计时", "Countdown to bar close"), checked: settings.scales.barCountdownVisible, action: () => updateSettings({ barCountdownVisible: !settings.scales.barCountdownVisible }) },
                  { name: label("无重叠标签", "Avoid overlapping labels"), checked: settings.scales.noOverlapLabels, action: () => updateSettings({ noOverlapLabels: !settings.scales.noOverlapLabels }) },
                ].map((option) => (
                  <button key={option.name} role="menuitemcheckbox" aria-checked={option.checked} type="button" disabled={"disabled" in option ? option.disabled : false} title={"title" in option ? option.title : undefined} onClick={option.action ? closeAnd(option.action) : undefined} className="flex h-[34px] w-full items-center rounded-[3px] px-2 text-left text-[13px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:opacity-50">
                    <span aria-hidden="true" className="mr-2 inline-flex w-4 shrink-0 items-center justify-center">{option.checked ? <Check size={16} strokeWidth={1.8} /> : null}</span>
                    <span>{option.name}</span>
                  </button>
                ))}
              </>
            ) : (
              <>
                {[
                  { name: label("价格线", "Price line"), checked: settings.scales.currentPriceLineVisible, action: () => updateSettings({ currentPriceLineVisible: !settings.scales.currentPriceLineVisible }) },
                  { name: label("前一日收盘价线", "Previous close line"), checked: settings.scales.previousCloseLineVisible, disabled: quote?.prevClose == null, action: () => updateSettings({ previousCloseLineVisible: !settings.scales.previousCloseLineVisible }) },
                  { name: label("盘前/盘后/夜间市场价格线", "Pre/post-market price lines"), checked: false, disabled: true, title: label("当前商品没有时段行情", "Session prices are not available for this symbol") },
                  { name: label("高低价线", "High/low lines"), checked: settings.scales.highLowLineVisible, disabled: quote?.high == null || quote?.low == null, action: () => updateSettings({ highLowLineVisible: !settings.scales.highLowLineVisible }) },
                  { name: label("Bid和Ask线", "Bid and Ask lines"), checked: settings.scales.bidAskLineVisible, disabled: quote?.bid == null || quote?.ask == null, action: () => updateSettings({ bidAskLineVisible: !settings.scales.bidAskLineVisible }) },
                ].map((option) => (
                  <button key={option.name} role="menuitemcheckbox" aria-checked={option.checked} type="button" disabled={"disabled" in option ? option.disabled : false} onClick={option.action ? closeAnd(option.action) : undefined} className="flex h-[34px] w-full items-center rounded-[3px] px-2 text-left text-[13px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:opacity-50">
                    <span aria-hidden="true" className="mr-2 inline-flex w-4 shrink-0 items-center justify-center">{option.checked ? <Check size={16} strokeWidth={1.8} /> : null}</span>
                    <span>{option.name}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        {state.axis === "time" && activeSubmenu === "timeZones" && (
          <div
            ref={submenuRef}
            data-axis-submenu="timeZones"
            role="menu"
            aria-label={label("时区选项", "Time zone options")}
            onPointerEnter={keepSubmenuOpen}
            className={cn("absolute min-w-48 overflow-auto rounded-lg border border-terminal-border-strong bg-terminal-raised p-1 shadow-floating", submenuSide === "right" ? "left-full" : "right-full")}
            style={{ top: submenuTop, maxHeight: timeZoneSubmenuMaxHeight }}
          >
            {CHART_TIME_ZONE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={currentTimeZone === option.id}
                onClick={() => { setTimeZone(option.id); onClose(); }}
                className="flex h-[31px] w-full items-center rounded-[5px] px-3 text-left text-[12px] text-ink hover:bg-terminal-hover"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </ChartPopupSurface>
    </>,
    document.body,
  );
}

