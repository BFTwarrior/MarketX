"use client";
/**
 * PositionSettingsDialog — TradingView-style settings for the Long/Short
 * position tool. Tabs: Inputs (account / risk / entry / profit / stop),
 * Style (line width, zone opacity), Visibility (labels). Changes apply live.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Pencil, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useI18n } from "@/hooks/useI18n";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT } from "@/services/execution/orderRiskDefaults";
import {
  editingDrawingIdAtom,
  candlesAtom,
  drawingsAtom,
  setEditingDrawingAtom,
  symbolAtom,
  timeframeAtom,
  updateDrawingAtom,
  saveDrawingToolDefaultsAtom,
} from "@/store/chartStore";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { normalizeDrawingObjectName } from "./drawing/objectTree/drawingObjectTree";
import {
  DEFAULT_POSITION_STATS,
  POSITION_STATS,
  type Drawing,
  type LineStyle,
  type PositionStat,
} from "@/types";
import { cn } from "@/utils/cn";
import {
  formatPriceByTick,
  levelFromTicks,
  roundToTick,
  safeTickSize,
  ticksBetween,
} from "./drawing/tools/positionMetrics";
import { parseNumberDraft } from "./drawing/tools/positionInput";
import { getDrawingSettingsSchema } from "./drawing/settings/drawingSettingsSchema";
import {
  drawingCommandManager,
  PreviewedPropertyChangeCommand,
} from "./drawing/history/CommandManager";
import {
  buildDrawingSettingsCommit,
  buildDrawingSettingsRevert,
} from "./drawing/settings/drawingSettingsTransaction";
import { DrawingIntervalVisibilityFields } from "./drawing/settings/DrawingIntervalVisibilityFields";
import { DrawingCoordinatesFields } from "./drawing/settings/DrawingCoordinatesFields";
import {
  CheckBox,
  ColorButton,
  FONT_SIZES,
  LineButton,
  NumberField,
  Row,
  SectionTitle,
  Select,
  StatsSelect,
  type Tab,
} from "./drawingSettingsControls";
import {
  ColorPickerPopover,
  ColorSwatchButton,
} from "@/components/ui/ColorPicker";


export function PositionSettingsDialog() {
  const { t } = useI18n();
  const editingId = useAtomValue(editingDrawingIdAtom);
  const drawings = useAtomValue(drawingsAtom);
  const candles = useAtomValue(candlesAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const setEditing = useSetAtom(setEditingDrawingAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const saveToolDefaults = useSetAtom(saveDrawingToolDefaultsAtom);
  const [tab, setTab] = useState<Tab>("inputs");
  const [pop, setPop] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const snapshot = useRef<Drawing | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const cancelRef = useRef<() => void>(() => {});
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } =
    useDraggableDialog();

  const drawing = drawings.find((d) => d.id === editingId) ?? null;
  const settings = drawing ? getDrawingSettingsSchema(drawing.tool) : null;
  const isPosition = settings?.profile === "position";

  useEffect(() => {
    if (editingId && drawing && snapshot.current?.id !== editingId) {
      snapshot.current = structuredClone(drawing);
      returnFocus.current = document.activeElement as HTMLElement | null;
      setTab("inputs");
      setRenaming(false);
    }
    if (!editingId) {
      snapshot.current = null;
      returnFocus.current?.focus();
    }
    // The immutable snapshot is intentionally captured only when the id opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  useEffect(() => {
    if (editingId && isPosition) dialogRef.current?.focus();
  }, [dialogRef, editingId, isPosition]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && editingId) cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingId, setEditing]);

  if (typeof document === "undefined" || !drawing || !settings || !isPosition) return null;

  const cancel = () => {
    const snap = snapshot.current;
    if (snap?.id === drawing.id) {
      updateDrawing({ id: drawing.id, patch: buildDrawingSettingsRevert(drawing, snap) });
    }
    setEditing(null);
  };
  const ok = () => {
    const snap = snapshot.current;
    if (snap?.id === drawing.id) {
      const change = buildDrawingSettingsCommit(drawing, snap);
      if (change) {
        drawingCommandManager.execute(new PreviewedPropertyChangeCommand(
          updateDrawing, drawing.id,
          change.after, change.before,
        ));
      }
    }
    saveToolDefaults(drawing);
    setEditing(null);
  };
  cancelRef.current = cancel;
  const patch = (p: Partial<Drawing>) =>
    updateDrawing({ id: drawing.id, patch: p });
  const dialogTitle = drawing.name?.trim() || settings.title;
  const startRename = () => {
    setRenameValue(drawing.name ?? "");
    setRenaming(true);
  };
  const commitRename = () => {
    const nextName = normalizeDrawingObjectName(renameValue);
    // Live preview only; Ok() folds this into the same single command as the
    // other settings changes, and Cancel() restores the opening snapshot.
    if (nextName !== drawing.name) patch({ name: nextName });
    setRenaming(false);
  };

  const isLong = settings.positionSide === "long";
  const marketSymbol = getMarketSymbol(symbol);
  const tick = safeTickSize(marketSymbol?.tickSize);
  const entry = roundToTick(drawing.points[0]?.price ?? 0, tick);
  const target = roundToTick(drawing.points[1]?.price ?? entry, tick);
  const stop = roundToTick(drawing.points[2]?.price ?? entry, tick);
  const priceFieldValue = (price: number) =>
    Number(formatPriceByTick(price, tick, marketSymbol?.pricePrecision ?? 2));

  // Patch a single point's price, keeping the others intact.
  const setPointPrice = (idx: number, price: number) => {
    const pts = drawing.points.map((p) => ({ ...p }));
    if (pts[idx]) {
      pts[idx] = { ...pts[idx], price: roundToTick(price, tick) };
      patch({ points: pts });
    }
  };
  // Profit/stop sit on the correct side of entry for the position direction.
  const profitDir = isLong ? 1 : -1;
  const stopDir = isLong ? -1 : 1;
  const profitTicks = ticksBetween(entry, target, tick);
  const stopTicks = ticksBetween(entry, stop, tick);
  const priceOnSide = (price: number, dir: 1 | -1) =>
    entry + dir * Math.abs(roundToTick(price, tick) - entry);
  const setEntryPrice = (price: number) => {
    const pts = drawing.points.map((p) => ({ ...p }));
    if (!pts[0]) return;
    const nextEntry = roundToTick(price, tick);
    pts[0] = { ...pts[0], price: nextEntry };
    if (pts[1])
      pts[1] = {
        ...pts[1],
        price: levelFromTicks(nextEntry, profitTicks, profitDir, tick),
      };
    if (pts[2])
      pts[2] = {
        ...pts[2],
        price: levelFromTicks(nextEntry, stopTicks, stopDir, tick),
      };
    patch({ points: pts });
  };
  const setProfitPrice = (price: number) =>
    setPointPrice(
      1,
      levelFromTicks(
        entry,
        ticksBetween(entry, priceOnSide(price, profitDir), tick),
        profitDir,
        tick,
      ),
    );
  const setStopPrice = (price: number) =>
    setPointPrice(
      2,
      levelFromTicks(
        entry,
        ticksBetween(entry, priceOnSide(price, stopDir), tick),
        stopDir,
        tick,
      ),
    );

  const accountSize = drawing.accountSize ?? 1000;
  const riskValue =
    drawing.riskValue ?? STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT;
  const riskUnit = drawing.riskUnit ?? "%";
  const lotSize = drawing.lotSize ?? 1;
  const leverage = drawing.leverage ?? 1;
  const tabBtn = (id: Tab, label: string) => (
    <button
      key={id}
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={cn(
        "border-b-[3px] px-0 pb-[9px] text-[16px] font-semibold transition-colors",
        tab === id
          ? "border-terminal-border-strong text-ink"
          : "border-transparent text-ink-muted hover:text-ink",
      )}
    >
      {label}
    </button>
  );
  return createPortal(
    <div
      data-chart-ui
      className="platform-dialog-overlay fixed inset-0 z-110 flex items-start justify-center bg-(--scrim) backdrop-blur-xs pt-10"
      onClick={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${dialogTitle} settings`}
        tabIndex={-1}
        style={dialogStyle}
        className="platform-dialog flex max-h-[calc(100dvh-32px)] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-terminal-border-strong bg-terminal-raised shadow-floating"
      >
        {/* Header */}
        <div
          data-dialog-header
          {...dragHandleProps}
          className={cn(
            "flex items-center justify-between px-5 pb-2 pt-4",
            dragHandleClassName,
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            {renaming ? (
              <input
                autoFocus
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitRename();
                  } else if (event.key === "Escape") {
                    event.stopPropagation();
                    setRenaming(false);
                  }
                }}
                aria-label="Rename drawing"
                placeholder={settings.title}
                className="min-w-0 rounded-sm border border-brand bg-terminal-bg px-1.5 py-0.5 text-[20px] font-semibold leading-7 text-ink outline-hidden"
              />
            ) : (
              <span className="truncate text-[20px] font-semibold leading-7 text-ink">
                {dialogTitle}
              </span>
            )}
            {drawing.tradeStatus === "tp_hit" && (
              <span className="rounded-full bg-bull/20 px-2 py-0.5 text-xs font-medium text-bull">
                TP Hit
              </span>
            )}
            {drawing.tradeStatus === "sl_hit" && (
              <span className="rounded-full bg-bear/20 px-2 py-0.5 text-xs font-medium text-bear">
                SL Hit
              </span>
            )}
            <button
              type="button"
              onClick={startRename}
              aria-label="Rename drawing"
              className="rounded-xs p-1 text-ink-muted hover:bg-terminal-hover hover:text-ink"
            >
              <Pencil size={16} />
            </button>
          </div>
          <button
            onClick={cancel}
            aria-label="Close settings"
            className="rounded-xs p-1 text-ink-muted hover:bg-terminal-hover hover:text-ink"
          >
            <X size={24} strokeWidth={1.5} />
          </button>
        </div>

        {/* Tabs */}
        <div data-dialog-tabs role="tablist" aria-label="Drawing settings sections" className="mx-5 flex items-center gap-6 border-b border-terminal-border pt-3">
          {(settings.tabs as readonly Tab[]).map((id) =>
            tabBtn(id, t(`drawingSettings.tab.${id}`)),
          )}
        </div>

        <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === "inputs" && (
            <>
              <Row label="Account size">
                <NumberField
                  value={accountSize}
                  onCommit={(v) => patch({ accountSize: v })}
                  className="w-[100px]"
                />
                <Select
                  value={drawing.accountCurrency ?? "Default"}
                  onChange={(v) => patch({ accountCurrency: v })}
                  className="w-[100px]"
                  options={["Default", "USD", "EUR", "GBP", "JPY", "AUD"].map(
                    (c) => ({ value: c, label: c }),
                  )}
                />
              </Row>
              <Row label="Lot size">
                <NumberField
                  value={lotSize}
                  onCommit={(v) => patch({ lotSize: v })}
                  className="w-[100px]"
                />
              </Row>
              <Row label="Risk">
                <NumberField
                  value={riskValue}
                  onCommit={(v) =>
                    patch({ riskValue: v, riskValueDefaulted: false })
                  }
                  className="w-[100px]"
                />
                <Select
                  value={riskUnit}
                  onChange={(v) =>
                    patch({ riskUnit: v, riskValueDefaulted: false })
                  }
                  className="w-[100px]"
                  options={[
                    { value: "%", label: "%" },
                    { value: "amount", label: "Amount" },
                  ]}
                />
              </Row>
              <Row label="Entry price">
                <NumberField
                  value={priceFieldValue(entry)}
                  onCommit={setEntryPrice}
                  commitMode="blur"
                  className="w-[100px]"
                />
              </Row>
              <Row label="Leverage">
                <NumberField
                  value={leverage}
                  onCommit={(v) => patch({ leverage: v })}
                  className="w-[100px]"
                />
              </Row>

              <SectionTitle>Profit level</SectionTitle>
              <Row label="Ticks">
                <NumberField
                  value={profitTicks}
                  onCommit={(t) =>
                    setPointPrice(1, levelFromTicks(entry, t, profitDir, tick))
                  }
                  commitMode="blur"
                  className="w-[100px]"
                />
              </Row>
              <Row label="Price">
                <NumberField
                  value={priceFieldValue(target)}
                  onCommit={setProfitPrice}
                  commitMode="blur"
                  className="w-[100px]"
                />
              </Row>

              <SectionTitle>Stop level</SectionTitle>
              <Row label="Ticks">
                <NumberField
                  value={stopTicks}
                  onCommit={(t) =>
                    setPointPrice(2, levelFromTicks(entry, t, stopDir, tick))
                  }
                  commitMode="blur"
                  className="w-[100px]"
                />
              </Row>
              <Row label="Price">
                <NumberField
                  value={priceFieldValue(stop)}
                  onCommit={setStopPrice}
                  commitMode="blur"
                  className="w-[100px]"
                />
              </Row>

              <Row label="QTY precision">
                <Select
                  value={drawing.qtyPrecision ?? -1}
                  onChange={(v) =>
                    patch({ qtyPrecision: v === -1 ? undefined : Number(v) })
                  }
                  className="w-[100px]"
                  options={[
                    { value: -1, label: "Default" },
                    ...[0, 1, 2, 3, 4].map((p) => ({
                      value: p,
                      label: String(p),
                    })),
                  ]}
                />
              </Row>

            </>
          )}

          {tab === "style" && (
            <>
              <Row label="Lines">
                <LineButton
                  color={drawing.color || "#089981"}
                  width={drawing.lineWidth ?? 1}
                  style={drawing.lineStyle ?? "solid"}
                  open={pop === "line"}
                  onToggle={() => setPop(pop === "line" ? null : "line")}
                  onWidth={(v) => patch({ lineWidth: v })}
                  onStyle={(v) => patch({ lineStyle: v })}
                />
              </Row>
              <Row label="Stop color">
                <ColorButton
                  color={drawing.stopColor ?? "#f23645"}
                  open={pop === "stop"}
                  onToggle={() => setPop(pop === "stop" ? null : "stop")}
                  onPick={(c) => {
                    patch({ stopColor: c });
                    setPop(null);
                  }}
                />
              </Row>
              <Row label="Target color">
                <ColorButton
                  color={drawing.targetColor ?? "#089981"}
                  open={pop === "target"}
                  onToggle={() => setPop(pop === "target" ? null : "target")}
                  onPick={(c) => {
                    patch({ targetColor: c });
                    setPop(null);
                  }}
                />
              </Row>
              <Row label="Text">
                <ColorButton
                  color={drawing.textColor ?? "#ffffff"}
                  open={pop === "text"}
                  onToggle={() => setPop(pop === "text" ? null : "text")}
                  onPick={(c) => {
                    patch({ textColor: c });
                    setPop(null);
                  }}
                />
                <Select
                  value={drawing.fontSize ?? 12}
                  onChange={(v) => patch({ fontSize: Number(v) })}
                  className="w-[100px]"
                  options={FONT_SIZES.map((s) => ({
                    value: s,
                    label: String(s),
                  }))}
                />
              </Row>
              <Row label="Price labels">
                <CheckBox
                  checked={drawing.showPriceLabels !== false}
                  onChange={(v) => patch({ showPriceLabels: v })}
                />
              </Row>

              <SectionTitle>Info</SectionTitle>
              <Row label="Stats">
                <StatsSelect
                  value={drawing.positionStats ?? DEFAULT_POSITION_STATS}
                  onChange={(v) => patch({ positionStats: v })}
                />
              </Row>
              <Row label="Compact stats mode">
                <CheckBox
                  checked={!!drawing.compactStats}
                  onChange={(v) => patch({ compactStats: v })}
                />
              </Row>
              <Row label="Always show stats">
                <CheckBox
                  checked={drawing.alwaysShowStats !== false}
                  onChange={(v) => patch({ alwaysShowStats: v })}
                />
              </Row>
            </>
          )}

          {tab === "coordinates" && (
            <DrawingCoordinatesFields
              points={drawing.points}
              candles={candles}
              labels={settings.coordinateLabels}
              onChange={(points) => patch({ points })}
            />
          )}

          {tab === "visibility" && (
            <>
              <DrawingIntervalVisibilityFields
                value={drawing.intervalVisibility}
                currentTimeframe={timeframe}
                onChange={(intervalVisibility) => patch({ intervalVisibility })}
              />
            </>
          )}
        </div>
        <div data-dialog-footer className="flex h-[58px] shrink-0 items-center justify-between border-t border-terminal-border px-5">
          <button
            type="button"
            className="flex h-[34px] min-w-[104px] items-center justify-between rounded-[5px] border border-terminal-border-strong bg-terminal-raised px-2.5 text-[13px] font-medium text-ink hover:border-brand"
          >
            <span>Template</span>
            <ChevronDown size={15} className="text-ink-faint" />
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={cancel}
              className="h-[34px] rounded-[5px] border border-terminal-border-strong bg-transparent px-3.5 text-[14px] font-semibold text-ink hover:bg-terminal-hover"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={ok}
              className="h-[34px] rounded-[5px] border border-terminal-border-strong bg-brand px-4 text-[14px] font-semibold text-(--accent-contrast) hover:bg-brand-hover"
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
