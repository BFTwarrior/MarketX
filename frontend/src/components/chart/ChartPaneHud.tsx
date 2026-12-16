"use client";
import { useLayoutEffect, useRef, useState, useMemo, type CSSProperties } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { activateChartPaneAtom } from "@/store/chartPaneCommands";
import { activeChartSlotAtom, candleVisibilityAtom } from "@/store/replayLayoutStore";
import { setEditingDrawingAtom, setEditingIndicatorAtom } from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { translate } from "@/i18n/localization";
import { heikinAshi } from "./runtime/chartStyleTransforms";
import { ChartStatusTitle } from "./ChartStatusTitle";
import { barIndex, chartStatusPreviewAtom, dayChange, dayChangeAvailableAtom, formatDelta, hudVolume, STATUS_MENU_EVENT } from "./chartStatus";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { marketSessionAtom } from "@/store/marketDataStore";
import { contrastRatio, resolveChartPaneHudTone } from "./chartPaneHudColors";
import { resolveChartBackgroundColor } from "./settings/chartSettingsOptions";
import { fmtPrice } from "@/utils/format";
import { chartSettingsCopy } from "./settings/chartSettingsCopy";
import type { Candle, MarketSessionState } from "@/types";

export type StatusLineContext = {
  session?: MarketSessionState;
  restoreSeries?: () => void;
  replay?: boolean;
  menuOpen?: boolean;
  openMenu?: (anchor: DOMRect) => void;
};

type HudProps = {
  symbol: string;
  exchange: string;
  provider?: string;
  providerSymbol?: string;
  timeframe: string;
  precision: number;
  description?: string;
  candles: readonly Candle[];
  last?: Candle;
  quote?: { symbol?: string; bid?: number; ask?: number; last?: number; prevClose?: number };
  buySellButtonsVisible: boolean;
  onTrade: (side: "long" | "short", price: number) => void;
};

const fields = ["open", "high", "low", "close"] as const;

function usePaneStatus({ candles, timeframe, provider, symbol, quote }: HudProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<number>();
  const [menuOpen, setMenuOpen] = useState(false);
  const session = useAtomValue(marketSessionAtom(symbol))?.state;
  const projection = useReplayClientProjection();
  const replay = !!projection.snapshot?.tracks.some(track => track.slot === slot);
  const publish = useSetAtom(dayChangeAvailableAtom);
  useLayoutEffect(() => {
    const pane = ref.current?.closest<HTMLElement>("[data-chart-slot]");
    setSlot(Number(pane?.dataset.chartSlot ?? 0));
  }, []);
  const daily = slot == null ? undefined : dayChange(candles, timeframe, provider,
    quote?.symbol === symbol ? quote : undefined, replay);
  const available = !!daily;
  useLayoutEffect(() => {
    if (slot == null) return;
    publish(current => ({ ...current, [slot]: available }));
    return () => { publish(current => ({ ...current, [slot]: false })); };
  }, [slot, available, publish]);

  const active = useAtomValue(activeChartSlotAtom);
  const activate = useSetAtom(activateChartPaneAtom);
  const editDrawing = useSetAtom(setEditingDrawingAtom);
  const editIndicator = useSetAtom(setEditingIndicatorAtom);
  function activateOnFocus() {
    if (slot == null || slot === active) return;
    editDrawing(null);
    editIndicator(null);
    activate(slot);
  }

  function openMenu(anchor: DOMRect) {
    ref.current?.closest(".chart-workspace")?.dispatchEvent(
      new CustomEvent(STATUS_MENU_EVENT, { detail: { anchor, setMenuOpen } }),
    );
  }
  const visibility = useAtomValue(candleVisibilityAtom);
  const setVisibility = useSetAtom(candleVisibilityAtom);
  const restoreSeries = slot != null && visibility[slot] === false
    ? () => setVisibility(state => ({ ...state, [slot]: true })) : undefined;
  return { ref, daily, activateOnFocus, context: { session, replay, menuOpen, openMenu, restoreSeries } };
}

export function ChartPaneHud(props: HudProps) {
  const { candles, last } = props;
  const { ref, daily, activateOnFocus, context } = usePaneStatus(props);
  const language = useAtomValue(appLanguageAtom);
  const theme = useAtomValue(themeAtom);
  const saved = useAtomValue(chartSettingsAtom);
  const settings = useAtomValue(chartStatusPreviewAtom) ?? saved;
  const { status, scales, symbol } = settings;
  const precision = typeof scales.precision === "number" ? scales.precision : props.precision;
  const index = barIndex(candles, last?.time);
  const bars = useMemo(() => symbol.style === "heikinAshi" ? heikinAshi([...candles]) : candles,
    [candles, symbol.style]);
  const legend = context.restoreSeries ? undefined : bars[index];
  const volume = candles[index]?.volume;
  const previous = bars[index - 1]?.close;
  const line = ["line", "lineWithMarkers", "stepLine", "area", "baseline", "columns"].includes(symbol.style);
  const surface = resolveChartBackgroundColor(settings, theme);
  const tone = resolveChartPaneHudTone(surface);
  function color(up: boolean) {
    const body = up ? symbol.body.up : symbol.body.down;
    return contrastRatio(body, surface) >= 1.8 ? body : up ? tone.bull : tone.bear;
  }
  const barColor = line ? settings.appearance.lineColor : legend && color(legend.close >= legend.open);
  const compact = language === "zh" ? ["开", "高", "低", "收"] : undefined;

  return (
    <div ref={ref} data-chart-pane-hud onFocusCapture={activateOnFocus}
      className="chart-hud pointer-events-none absolute left-1 top-1 z-40 flex max-w-[calc(100%-5rem)] flex-wrap items-center gap-x-1.5 whitespace-nowrap tabular-nums text-[13px] font-normal leading-[18px]"
      style={{
        "--hud-surface": surface,
        color: tone.ink,
        backgroundColor: status.backgroundVisible
          ? `color-mix(in srgb, ${surface} ${status.backgroundOpacity * 100}%, transparent)`
          : "transparent",
      } as CSSProperties}
    >
      {(status.titleVisible || status.logoVisible || context.restoreSeries) && (
        <ChartStatusTitle {...props} {...context} status={status} language={language} openMenu={legend && context.openMenu} />
      )}
      {legend && status.valuesVisible && (line ? (
        <span data-hud-field="close" style={{ color: barColor }}>{fmtPrice(legend.close, precision)}</span>
      ) : fields.map((field, i) => (
        <span key={field} data-hud-field={field}>
          {compact?.[i] ?? translate(language, `chart.ohlc.${field}`)}=
          <span style={{ color: barColor }}>{fmtPrice(legend[field], precision)}</span>
        </span>
      )))}
      {legend && status.changeValuesVisible && previous != null && Number.isFinite(previous) && (
        <span data-hud-field="change" style={{ color: color(legend.close >= previous) }}>
          {formatDelta(legend.close, previous, precision)}
        </span>
      )}
      {status.volumeVisible && legend && Number.isFinite(volume) && (
        <span data-hud-field="volume">{chartSettingsCopy(language, "成交量")}{" "}
          <span style={{ color: barColor }}>{hudVolume(volume)}</span>
        </span>
      )}
      {!context.restoreSeries && status.lastDayChangeVisible && daily && (
        <span data-hud-field="day" style={{ color: color(daily.price >= daily.previous) }}>
          {formatDelta(daily.price, daily.previous, precision)}
        </span>
      )}
      {props.buySellButtonsVisible && <TradeButtons {...props} precision={precision} />}
    </div>
  );
}

function TradeButtons({ quote, precision, onTrade }: HudProps) {
  const language = useAtomValue(appLanguageAtom);
  return (
    <div
      data-testid="chart-trade-buttons"
      className="pointer-events-none flex basis-full items-start gap-1 pt-0.5"
    >
      <button
        type="button"
        aria-label={`${translate(language, "chart.pane.sell")} ${quote?.bid != null ? fmtPrice(quote.bid, precision) : "—"}`}
        onClick={() => quote?.bid != null && onTrade("short", quote.bid)}
        className="pointer-events-auto flex h-[34px] min-w-[74px] flex-col items-center justify-center rounded-[6px] border border-bear bg-transparent px-2 text-[12px] leading-[14px] text-bear hover:bg-bear/10"
      >
        <span className="font-medium tabular-nums">{quote?.bid != null ? fmtPrice(quote.bid, precision) : "—"}</span>
        <span className="text-xs leading-[14px]">{translate(language, "chart.pane.sell")}</span>
      </button>
      <button
        type="button"
        aria-label={`${translate(language, "chart.pane.buy")} ${quote?.ask != null ? fmtPrice(quote.ask, precision) : "—"}`}
        onClick={() => quote?.ask != null && onTrade("long", quote.ask)}
        className="pointer-events-auto flex h-[34px] min-w-[74px] flex-col items-center justify-center rounded-[6px] border border-blue-500 bg-transparent px-2 text-[12px] leading-[14px] text-blue-500 hover:bg-blue-500/10"
      >
        <span className="font-medium tabular-nums">{quote?.ask != null ? fmtPrice(quote.ask, precision) : "—"}</span>
        <span className="text-xs leading-[14px]">{translate(language, "chart.pane.buy")}</span>
      </button>
    </div>
  );
}
