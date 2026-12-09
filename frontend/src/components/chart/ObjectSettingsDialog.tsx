"use client";
/**
 * ObjectSettingsDialog — TradingView-style settings dialog for every drawing
 * EXCEPT the Long/Short position tool (that keeps its own richer
 * `PositionSettingsDialog`). Both read `editingDrawingIdAtom`; this one bails
 * out for position tools so the two never render at once.
 *
 * Layout mirrors TradingView's object dialog:
 *   • Tabs: Style · Text · Coordinates · Visibility (Text hidden for plain lines)
 *   • Style (shape): Extend · Border · Middle line · Background
 *   • Style (line):  Line color + width/style
 *   • Text: colour + font size + Bold/Italic, a text area, and alignment
 *   • Footer: Template ▼ (save/apply/delete) · Cancel · Ok
 * Edits apply live for preview; Cancel reverts to the snapshot taken on open.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Bold, Italic, Pencil, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  editingDrawingIdAtom,
  candlesAtom,
  timeframeAtom,
  drawingsAtom,
  setEditingDrawingAtom,
  updateDrawingAtom,
  drawingTemplatesAtom,
  saveTemplateAtom,
  applyTemplateAtom,
  deleteTemplateAtom,
  saveDrawingToolDefaultsAtom,
} from "@/store/chartStore";
import { themeAtom } from "@/store/uiStore";
import {
  DEFAULT_GANN_BOX_CONFIG,
  DEFAULT_GANN_FAN_CONFIG,
  DEFAULT_GANN_SQUARE_CONFIG,
  LINE_STATS,
  TF_SECONDS,
  resolveRegressionTrendConfig,
  type ChannelLevelConfig,
  type Drawing,
  type FibLevelConfig,
  type GannConfig,
  type GannLevelConfig,
  type GannRatioConfig,
  type LineStat,
} from "@/types";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { NumberField, Row, SectionTitle } from "./drawingSettingsControls";
import { SaveDrawingTemplateDialog } from "./SaveDrawingTemplateDialog";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import {
  getDrawingSettingsSchema,
  type DrawingSettingsSchema,
} from "./drawing/settings/drawingSettingsSchema";
import {
  drawingCommandManager,
  PreviewedPropertyChangeCommand,
} from "./drawing/history/CommandManager";
import {
  buildDrawingSettingsCommit,
  buildDrawingSettingsRevert,
} from "./drawing/settings/drawingSettingsTransaction";
import { LineWidget } from "./drawing/settings/DrawingSettingsFields";
import { DrawingIntervalVisibilityFields } from "./drawing/settings/DrawingIntervalVisibilityFields";
import { DrawingCoordinatesFields } from "./drawing/settings/DrawingCoordinatesFields";
import { resolveCandleBarIntervalSeconds } from "./drawing/coordinates/drawingCoordinates";
import { setGannScaleLock } from "./drawing/tools/plugins/gannGeometry";
import {
  EXTEND_OPTS,
  FIB_H_ALIGN,
  FIB_V_ALIGN,
  GannGridLevelEditor,
  LINE_STATS_POSITION_OPTIONS,
  normalizedChannelLevels,
  normalizedFibLevels,
  normalizedGannConfig,
  type Tab,
} from "./objectSettingsModel";
import {
  useObjectSettingsModel,
  type ObjectSettingsModel,
} from "./useObjectSettingsModel";
import { ObjectSettingsPlainTextBody } from "./ObjectSettingsPlainTextBody";
import { ObjectSettingsStylePanel } from "./ObjectSettingsStylePanel";
import { ObjectSettingsTemplateMenu } from "./ObjectSettingsTemplateMenu";
import { ObjectSettingsRegressionInputs } from "./ObjectSettingsRegressionInputs";
import { ObjectSettingsAnchoredVwapInputs } from "./ObjectSettingsAnchoredVwapInputs";
import { ObjectSettingsTextPanel } from "./ObjectSettingsTextPanel";
import { ObjectSettingsVolumeProfileInputs } from "./ObjectSettingsVolumeProfileInputs";
import { normalizeDrawingObjectName } from "./drawing/objectTree/drawingObjectTree";


// ---- dialog -------------------------------------------------------------

export function ObjectSettingsDialog() {
  const editingId = useAtomValue(editingDrawingIdAtom);
  const theme = useAtomValue(themeAtom);
  const candles = useAtomValue(candlesAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const drawings = useAtomValue(drawingsAtom);
  const setEditing = useSetAtom(setEditingDrawingAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const templates = useAtomValue(drawingTemplatesAtom);
  const saveTemplate = useSetAtom(saveTemplateAtom);
  const applyTemplate = useSetAtom(applyTemplateAtom);
  const deleteTemplate = useSetAtom(deleteTemplateAtom);
  const saveToolDefaults = useSetAtom(saveDrawingToolDefaultsAtom);
  // Every hook must run before the early return below. `useI18n` used to sit
  // far down the body — after `if (!drawing) return null` — so closing the last
  // drawing while the dialog was open changed the hook count between renders and
  // tripped React's rules-of-hooks invariant.
  const { t, drawingToolName } = useI18n();

  const [tab, setTab] = useState<Tab>("style");
  // TradingView slides a 2px black underline between tabs instead of hard
  // swapping per-tab borders. Track the active tab's box and animate one
  // indicator with a CSS transition.
  const [tabIndicator, setTabIndicator] = useState<{ left: number; width: number } | null>(null);
  const tabRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({});
  useEffect(() => {
    const measure = () => {
      const el = tabRefs.current[tab];
      if (el) setTabIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    // Tab labels grow/shrink with the interface language and the dialog is
    // fixed-width, so re-measure whenever the viewport resizes — and observe the
    // buttons themselves, because switching language changes their width without
    // a resize event.
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const el of Object.values(tabRefs.current)) if (el) observer?.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
    // `editingId` re-runs the measurement on open: the tab buttons mount with
    // the dialog, so the first paint after opening has no refs yet.
  }, [tab, editingId]);
  const [pop, setPop] = useState<string | null>(null);
  const [tplOpen, setTplOpen] = useState(false);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  // Inline title rename, mirroring the object-tree pencil.
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  // Snapshot of the object as it was when the dialog opened (for Cancel).
  const snapshot = useRef<Drawing | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  // Latest cancel handler, so the keydown effect can call it without TDZ.
  const cancelRef = useRef<() => void>(() => {});
  const templateDialogOpenRef = useRef(false);
  templateDialogOpenRef.current = templateDialogOpen;
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } =
    useDraggableDialog();

  const drawing = drawings.find((d) => d.id === editingId) ?? null;
  const settings = drawing ? getDrawingSettingsSchema(drawing.tool) : null;
  const isPosition = settings?.profile === "position";

  // Capture the original style once per opened object.
  useEffect(() => {
    if (editingId && drawing && snapshot.current?.id !== editingId) {
      snapshot.current = JSON.parse(JSON.stringify(drawing));
      returnFocus.current = document.activeElement as HTMLElement | null;
    }
    if (!editingId) snapshot.current = null;
    setTab((settings?.tabs[0] ?? "style") as Tab);
    setPop(null);
    setTplOpen(false);
    setTemplateDialogOpen(false);
    setRenaming(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  useEffect(() => {
    if (!editingId) returnFocus.current?.focus();
  }, [editingId]);

  useEffect(() => {
    if (editingId && !isPosition) dialogRef.current?.focus();
  }, [dialogRef, editingId, isPosition]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && editingId && !templateDialogOpenRef.current) {
        cancelRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingId]);


  const model = useObjectSettingsModel({
    drawing: drawing as Drawing,
    settings: settings as DrawingSettingsSchema,
    updateDrawing,
    setEditing,
    saveToolDefaults,
    templates,
    applyTemplate,
    deleteTemplate,
    snapshot,
    setPop,
    setTplOpen,
    setTemplateDialogOpen,
    cancelRef,
    pop,
    tab,
    setTab,
    candles,
    timeframe,
  });
  const {
    family, isFib, isPlainText, isRect, isTrendline,
    hasPriceLabel, hasTimeLabel, isChannel, isGann, isRegression,
    isVolumeProfile, hasTextTab, regression, volumeProfile, gann,
    patch, patchGann, enabledLineStats, toggleLineStat, cancel, ok,
    fibLevels, channelLevels, gannRatios, gannPriceLevels, gannTimeLevels,
    patchFibLevel, patchChannelLevel, patchGannRatio, patchGannLevels,
    onSaveTemplate, title, tabLabel, localizedExtendOpts,
    localizedFibLevelModes, familyTemplates,
  } = model;

  if (typeof document === "undefined" || !drawing || !settings || isPosition) return null;

  const dialogTitle = drawing.name?.trim() || title;
  const startRename = () => {
    setRenameValue(drawing.name ?? "");
    setRenaming(true);
  };
  const commitRename = () => {
    const nextName = normalizeDrawingObjectName(renameValue);
    // Live patch for preview only. Ok() folds the name diff into the dialog's
    // single PreviewedPropertyChangeCommand (one undo entry), while Cancel()
    // restores the snapshot; renaming never pushes its own command mid-dialog.
    if (nextName !== drawing.name) patch({ name: nextName });
    setRenaming(false);
  };

  if (isPlainText) {
    const textTabBtn = (id: Tab) => (
      <button
        key={id}
        role="tab"
        aria-selected={tab === id}
        onClick={() => {
          setTab(id);
          setPop(null);
        }}
        className={cn(
          "border-b-[3px] px-0 pb-[9px] text-[16px] font-semibold capitalize transition-colors",
          tab === id
            ? "border-terminal-border-strong text-ink"
            : "border-transparent text-ink-muted hover:text-ink",
        )}
      >
        {tabLabel(id)}
      </button>
    );

    return createPortal(
      <>
        <div
          data-chart-ui
          className="platform-dialog-overlay fixed inset-0 z-110 flex items-center justify-center bg-(--scrim) backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) cancel();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("drawingSettings.dialogAria", { title })}
            tabIndex={-1}
            style={dialogStyle}
            className="platform-dialog flex max-h-[calc(100dvh-32px)] w-[min(calc(100vw-32px),380px)] flex-col overflow-hidden rounded-[20px] border-0 bg-terminal-raised/90 tv-dialog-shadow backdrop-blur-[15px] backdrop-saturate-[0.75]"
            onClick={() => {
              setPop(null);
              setTplOpen(false);
            }}
          >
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
                    aria-label={t("drawingSettings.renameDrawing")}
                    placeholder={title}
                    className="min-w-0 rounded-sm border border-brand bg-terminal-bg px-1.5 py-0.5 text-[20px] font-semibold leading-7 text-ink outline-hidden"
                  />
                ) : (
                  <span className="truncate text-[20px] font-semibold leading-7 text-ink">
                    {dialogTitle}
                  </span>
                )}
                <button
                  type="button"
                  onClick={startRename}
                  aria-label={t("drawingSettings.renameDrawing")}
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

            <div data-dialog-tabs role="tablist" aria-label="Drawing settings sections" className="mx-5 flex items-center gap-3 border-b border-terminal-border pt-3">
              {(settings.tabs as readonly Tab[]).map(textTabBtn)}
            </div>

            <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              {tab === "text" && <ObjectSettingsPlainTextBody model={model} />}

              {tab === "coordinates" && (
                <DrawingCoordinatesFields
                  points={drawing.points}
                  candles={candles}
                  labels={settings.coordinateLabels}
                  showPrice={settings.coordinatePriceEditable}
                  onChange={(points) => patch({ points })}
                />
              )}

              {tab === "visibility" && (
                (getDrawingToolManifestEntry(drawing.tool).group === "lines" ||
                  getDrawingToolManifestEntry(drawing.tool).group === "fibonacci") &&
                drawing.tool !== "anchoredVWAP" ? (
                  <DrawingIntervalVisibilityFields
                    value={drawing.intervalVisibility}
                    currentTimeframe={timeframe}
                    onChange={(intervalVisibility) => patch({ intervalVisibility })}
                    variant="trendline"
                  />
                ) : (
                  <>
                    <Row label="On chart">
                      <button
                        onClick={() => patch({ visible: drawing.visible === false })}
                        className={cn(
                          "rounded-sm border px-2.5 py-1 text-xs transition-colors",
                          drawing.visible !== false
                            ? "border-terminal-border-strong bg-brand text-(--accent-contrast)"
                            : "border-terminal-border-strong text-ink-muted hover:bg-terminal-hover hover:text-ink",
                        )}
                      >
                        {drawing.visible !== false ? t("drawingSettings.shown") : t("drawingSettings.hidden")}
                      </button>
                    </Row>
                    <DrawingIntervalVisibilityFields
                      value={drawing.intervalVisibility}
                      currentTimeframe={timeframe}
                      onChange={(intervalVisibility) => patch({ intervalVisibility })}
                    />
                  </>
                )
              )}
            </div>

            <div data-dialog-footer className="flex shrink-0 items-center justify-between px-5 pb-[17px]">
              <ObjectSettingsTemplateMenu
                model={model}
                open={tplOpen}
                onOpenChange={setTplOpen}
                variant="plaintext"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={cancel}
                  className="h-[34px] w-[56px] rounded-[8px] border border-black bg-transparent px-0 text-center text-[14px] font-normal text-ink hover:bg-terminal-hover"
                >
                  {t("common.cancel")}
                </button>
                <button
                  onClick={ok}
                  className="h-[34px] w-[56px] rounded-[8px] border border-[rgb(34,34,34)] bg-[rgb(34,34,34)] px-0 text-center text-[14px] font-normal text-white hover:bg-black"
                >
                  {t("common.ok")}
                </button>
              </div>
            </div>
          </div>
        </div>
        <SaveDrawingTemplateDialog
          open={templateDialogOpen}
          templates={familyTemplates}
          onCloseAction={() => setTemplateDialogOpen(false)}
          onSaveAction={(name) => saveTemplate({ id: drawing.id, name })}
        />
      </>,
      document.body,
    );
  }

  const tabs = settings.tabs as readonly Tab[];
  const slidingUnderline = drawing.tool === "trendline";

  const tabBtn = (id: Tab) => (
    <button
      key={id}
      role="tab"
      aria-selected={tab === id}
      ref={slidingUnderline ? (el) => { tabRefs.current[id] = el; } : undefined}
      onClick={() => {
        setTab(id);
        setPop(null);
      }}
      className={cn(
        "border-b-2 px-0 pb-2 text-[16px] font-semibold capitalize leading-[22px] transition-colors",
        // TV slides one black 2px underline between tabs (see the indicator
        // below); per-tab borders stay transparent so only the indicator paints.
        slidingUnderline
          ? tab === id
            ? "border-transparent text-ink"
            : "border-transparent text-ink hover:text-ink-muted"
          : tab === id
            ? "border-ink text-ink"
            : "border-transparent text-ink hover:text-ink-muted",
      )}
    >
      {tabLabel(id)}
    </button>
  );

  return createPortal(
    <>
      <div
      data-chart-ui
      className={cn(
        "platform-dialog-overlay fixed inset-0 z-110 flex justify-center p-4",
        // TradingView's trendline dialog floats directly over an undimmed,
        // unblurred chart — it has no scrim and no backdrop filter. Its top
        // edge is anchored (see the dialog's margin-top below) so switching
        // tabs grows/shrinks the dialog downward instead of re-centring.
        drawing.tool === "trendline"
          // TV anchors the dialog's LEFT edge: widening for the visibility tab
          // (378 → 431) grows it to the right instead of re-centring. The
          // 189px half-width of the default 378px box is the anchor.
          ? "items-start justify-start bg-transparent backdrop-blur-0"
          : "items-center bg-(--scrim) backdrop-blur-xs",
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("drawingSettings.dialogAria", { title: dialogTitle })}
        tabIndex={-1}
        style={{
          ...dialogStyle,
          ...(drawing.tool === "trendline" && theme === "light" ? {
            "--surface-raised-rgb": "255 255 255",
            "--panel-rgb": "255 255 255",
            "--panel-2-rgb": "248 249 253",
            "--border-strong-rgb": "209 212 220",
            // TradingView's light dialog text measures as pure black; the default
            // theme ink (#131722) is visibly lighter at 14px.
            "--text-rgb": "0 0 0",
            "--text-muted-rgb": "0 0 0",
            "--text-faint-rgb": "0 0 0",
            outline: "none",
          } as CSSProperties : {}),
        }}
        data-trendline-settings={drawing.tool === "trendline" ? "true" : undefined}

          className={cn(
            "platform-dialog flex max-h-full flex-col overflow-hidden bg-terminal-raised shadow-[0_8px_40px_rgba(0,0,0,0.22)]",
            isFib
              ? "w-[min(calc(100vw-32px),480px)] rounded-[20px] tv-dialog-shadow"
              : getDrawingToolManifestEntry(drawing.tool).group === "fibonacci"
                ? "w-[min(calc(100vw-32px),452px)] rounded-[20px] tv-dialog-shadow"
                : "w-[min(calc(100vw-32px),452px)] rounded-[6px]",
            drawing.tool === "trendline" &&
              // TV: initial top edge is centred for the Style tab, then stays
              // put when the tab content gets taller or shorter. Overlay
              // padding is 16px, dialog is ~588px tall — 540 - 294 = 246.
              // The visibility tab is the only one that widens (378 → 431):
              // its slider rows need three 100-wide fields.
              cn(
                "mt-[max(16px,calc(50dvh-310px))] ml-[max(16px,calc(50%-189px))] rounded-[20px] tv-dialog-shadow backdrop-blur-[15px] backdrop-saturate-[0.75] outline-none focus:outline-none",
                theme === "light"
                  ? "border-0 bg-white/90 [&_.text-ink]:text-black [&_.text-ink-muted]:text-black [&_.text-ink-faint]:text-black"
                  : "border border-terminal-border-strong bg-terminal-raised/95 text-ink",
                tab === "visibility"
                  ? "w-[min(calc(100vw-32px),431px)]"
                  : "w-[min(calc(100vw-32px),378px)]",
              ),
          )}

        onClick={() => {
          setPop(null);
          setTplOpen(false);
        }}
      >
        <div
          data-dialog-header
          {...dragHandleProps}
          className={cn(
            "flex items-center justify-between px-5 pb-2 pt-4",
            dragHandleClassName,
            // TV measures 21px above the title and 21px to its left; the
            // header block itself is exactly 57px tall.
            drawing.tool === "trendline" && "h-[56px] items-start px-[21px] pb-0 pt-[21px]",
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
                    // Keep Escape local to the title editor; the dialog's
                    // window listener still closes it from anywhere else.
                    event.stopPropagation();
                    setRenaming(false);
                  }
                }}
                aria-label={t("drawingSettings.renameDrawing")}
                placeholder={title}
                className="min-w-0 rounded-sm border border-brand bg-terminal-bg px-1.5 py-0.5 text-[20px] font-semibold leading-7 text-ink outline-hidden"
              />
            ) : (
              <span className="truncate text-[20px] font-semibold leading-7 text-ink">
                {dialogTitle}
              </span>
            )}
            <button
              type="button"
              onClick={startRename}
              aria-label={t("drawingSettings.renameDrawing")}
              className={cn(
                "rounded-xs p-1 text-ink-muted hover:bg-terminal-hover hover:text-ink",
                drawing.tool === "trendline" && "-mt-[2px]",
              )}
            >
              <Pencil size={16} />
            </button>
          </div>
          <button
            onClick={cancel}
            aria-label="Close settings"
            className={cn(
              "rounded-xs p-1 text-ink-muted hover:bg-terminal-hover hover:text-ink",
              // TV: 34x34 hit area with an 18px glyph, centred on the title line.
              drawing.tool === "trendline" && "-mt-[3px] p-2",
            )}
          >
            <X size={drawing.tool === "trendline" ? 18 : 24} strokeWidth={1.5} />
          </button>
        </div>
        {/* Tabs */}
        <div
          data-dialog-tabs
          role="tablist"
          aria-label="Drawing settings sections"
          className={cn(
            "mx-5 flex items-center gap-6 border-b border-terminal-border pt-3",
            // TV: tab row starts 20px under the title, tabs are 24px apart.
            drawing.tool === "trendline" && "relative mx-[20px] gap-6 pt-3",
          )}
        >
          {tabs.map(tabBtn)}
          {/* One sliding underline instead of four per-tab borders: TV animates
              the black 2px line between tabs rather than hard-swapping it. It
              sits 1px low so it covers the row's grey hairline exactly. */}
          {slidingUnderline && tabIndicator && (
            <span
              aria-hidden
              data-tab-indicator
              className="pointer-events-none absolute bottom-[-1px] h-[2px] bg-black transition-[left,width] duration-250 ease-out"
              style={{ left: tabIndicator.left, width: tabIndicator.width }}
            />
          )}
        </div>

        <div
          data-dialog-body
          className={cn(
            isFib
              ? "min-h-0 flex-1 overflow-y-auto px-5 py-4"
              : "min-h-[180px] flex-1 overflow-y-auto px-5 py-5",
            // TV: first row controls start 24px below the tab underline.
            drawing.tool === "trendline" && "min-h-0 px-[20px] pt-[15px] pb-0",
          )}
        >
          {/* ------------------------------------------------- INPUTS */}
          {tab === "inputs" && isRegression && (
            <ObjectSettingsRegressionInputs model={model} />
          )}
          {tab === "inputs" && isVolumeProfile && (
            <ObjectSettingsVolumeProfileInputs model={model} />
          )}
          {tab === "inputs" && drawing.tool === "anchoredVWAP" && (
            <ObjectSettingsAnchoredVwapInputs model={model} />
          )}
          {tab === "inputs" && drawing.tool === "ghostFeed" && (
            <div className="space-y-3">
              <Row label={t("drawingSettings.ghostFeedAverageHL")}>
                <NumberField
                  value={drawing.ghostFeedAverageHL ?? 20}
                  onCommit={(ghostFeedAverageHL) => patch({ ghostFeedAverageHL: Math.max(0, Math.min(100_000, ghostFeedAverageHL)) })}
                />
              </Row>
              <Row label={t("drawingSettings.ghostFeedVariance")}>
                <NumberField
                  value={drawing.ghostFeedVariance ?? 50}
                  onCommit={(ghostFeedVariance) => patch({ ghostFeedVariance: Math.max(0, Math.min(100_000, ghostFeedVariance)) })}
                />
              </Row>
            </div>
          )}

          {/* -------------------------------------------------- STYLE */}
          {tab === "style" && (
            <div className={drawing.tool === "trendline" ? "pb-[32px]" : undefined}>
              <ObjectSettingsStylePanel model={model} />
            </div>
          )}

          {/* --------------------------------------------------- TEXT */}
          {tab === "text" && hasTextTab && <ObjectSettingsTextPanel model={model} />}

          {/* -------------------------------------------- COORDINATES */}
          {tab === "coordinates" && (
            <>
              <DrawingCoordinatesFields
                points={drawing.points}
                candles={candles}
                labels={settings.coordinateLabels}
                showPrice={settings.coordinatePriceEditable}
                showBarIndex={drawing.tool !== "horizontal"}
                onChange={(points) => patch({ points })}
                variant={drawing.tool === "trendline" ? "trendline" : "default"}
              />
              {/* TV leaves 45px between the last coordinate row and the footer. */}
              {drawing.tool === "trendline" && <div className="h-[45px]" aria-hidden />}
            </>
          )}

          {/* --------------------------------------------- VISIBILITY */}
          {tab === "visibility" && (
            (getDrawingToolManifestEntry(drawing.tool).group === "lines" ||
              getDrawingToolManifestEntry(drawing.tool).group === "fibonacci") &&
            drawing.tool !== "anchoredVWAP" ? (
              <>
                {/* TV has no "On chart" row and no section heading here; the
                    first row is the disabled ticks checkbox. */}
                <DrawingIntervalVisibilityFields
                  value={drawing.intervalVisibility}
                  currentTimeframe={timeframe}
                  onChange={(intervalVisibility) => patch({ intervalVisibility })}
                  variant="trendline"
                />
                <div className="h-[32px]" aria-hidden />
              </>
            ) : (
              <>
                <Row label="On chart">
                  <button
                    onClick={() => patch({ visible: drawing.visible === false })}
                    className={cn(
                      "rounded-sm border px-2.5 py-1 text-xs transition-colors",
                      drawing.visible !== false
                        ? "border-terminal-border-strong bg-brand text-(--accent-contrast)"
                        : "border-terminal-border-strong text-ink-muted hover:bg-terminal-hover hover:text-ink",
                    )}
                  >
                    {drawing.visible !== false ? t("drawingSettings.shown") : t("drawingSettings.hidden")}
                  </button>
                </Row>
                <DrawingIntervalVisibilityFields
                  value={drawing.intervalVisibility}
                  currentTimeframe={timeframe}
                  onChange={(intervalVisibility) => patch({ intervalVisibility })}
                />
              </>
            )
          )}
        </div>

        {/* Footer: Template ▼ · Cancel · Ok */}
        <div
          data-dialog-footer
          className={cn(
            "flex justify-between",
            isFib
              ? "h-[58px] shrink-0 items-center border-t border-terminal-border px-5"
              : drawing.tool === "trendline"
                // TV: 34px buttons, 16px under them, and the gap above the
                // footer comes from the tab body's trailing spacer.
                ? "h-[50px] shrink-0 items-start px-[20px]"
                : "h-[58px] shrink-0 items-center border-t border-terminal-border px-5",
          )}
        >
          <ObjectSettingsTemplateMenu
            model={model}
            open={tplOpen}
            onOpenChange={setTplOpen}
            variant="tv"
          />
          <div className={cn("flex items-center gap-2", drawing.tool === "trendline" && "gap-3")}>
            <button
              onClick={cancel}
              className={cn(
                drawing.tool === "trendline"
                  ? "h-[34px] w-[56px] rounded-[8px] border border-black bg-transparent text-center text-[14px] font-normal text-ink hover:bg-terminal-hover"
                  : "h-[34px] border-terminal-border-strong bg-transparent px-3.5 text-[14px] font-semibold text-ink hover:bg-terminal-hover rounded-md border px-4 py-1.5",
              )}
            >
              {t("common.cancel")}
            </button>
            <button
              onClick={ok}
              className={cn(
                drawing.tool === "trendline"
                  ? "h-[34px] w-[56px] rounded-[8px] border border-[rgb(34,34,34)] bg-[rgb(34,34,34)] text-center text-[14px] font-normal text-white hover:bg-black"
                  : "rounded-[4px] border border-transparent bg-ink px-5 py-1.5 text-[14px] font-semibold text-terminal-raised hover:bg-ink/90 h-[34px] px-4",
              )}
            >
              {/* TradingView's zh UI uses a localized label meaning "Confirm" for the confirmation button. */}
              {drawing.tool === "trendline" ? t("drawingSettings.confirm") : t("common.ok")}
            </button>
          </div>
        </div>
      </div>
      </div>
      <SaveDrawingTemplateDialog
        open={templateDialogOpen}
        templates={familyTemplates}
        onCloseAction={() => setTemplateDialogOpen(false)}
        onSaveAction={(name) => saveTemplate({ id: drawing.id, name })}
      />
    </>,
    document.body,
  );
}
