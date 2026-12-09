"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/utils/cn";
import {
  Star,
  GripVertical,
  Globe2,
} from "lucide-react";
import { DrawingRailButton, DrawingRailArrow, DrawingRailIcon, DrawingRailSeparator } from "./DrawingRailControl";
import { DrawingRailScrollIndicators } from "./DrawingRailScrollIndicators";
import { DrawingZoomControls } from "./DrawingZoomControls";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  activeToolAtom,
  setActiveToolAtom,
  keepDrawingModeAtom,
  setKeepDrawingModeAtom,
  drawingToolPreferencesAtom,
  selectEmojiPickerItemAtom,
  setDrawingMagnetEnabledAtom,
  setDrawingMagnetModeAtom,
  setDrawingSnapToIndicatorsAtom,
  newDrawingSyncModeAtom,
  setNewDrawingSyncModeAtom,
} from "@/store/chartStore";
import type { DrawingTool } from "@/types";
import { DRAWING_SYNC_MODE_OPTIONS } from "@/components/chart/drawing/persistence/drawingSyncScope";
import { useDrawingBulkActions } from "@/components/chart/drawing/bulk/useDrawingBulkActions";
import { DrawingToolGlyph } from "@/components/chart/drawing/DrawingToolGlyph";
import { useChartCtx } from "@/components/chart/ChartContext";
import { useDrawingToolFavorites } from "@/hooks/useDrawingToolFavorites";
import {
  DRAWING_TOOLBAR_GROUPS,
  DRAWING_TOOLBAR_UTILITIES,
  formatVisibleDrawingToolShortcut,
  getDrawingToolManifestEntry,
  isDrawingToolCreationEnabled,
} from "@/types/drawingToolManifest";
import { chartValueTooltipEnabledAtom } from "@/store/chartValueTooltipStore";
import { useI18n } from "@/hooks/useI18n";
import { EmojiPickerPopover } from "@/components/toolbar/EmojiPickerPopover";

// ---- Tool groups (TradingView pattern) ----

interface ToolItem {
  tool: DrawingTool;
  groupId: string;
  icon: React.ReactNode;
  label: string;
  hotkey?: string;
  /** Optional section header shown above this item in the flyout. */
  section?: string;
}

interface ToolGroup {
  id: string;
  icon: React.ReactNode;
  label: string;
  defaultTool: DrawingTool;
  tools: ToolItem[];
}

const GROUPS: ToolGroup[] = DRAWING_TOOLBAR_GROUPS.map((group) => ({
  ...group,
  icon: <DrawingToolGlyph groupId={group.id} toolId={group.defaultTool} iconKey={group.iconKey} size={28} />,
  tools: group.toolIds
    .map((toolId) => getDrawingToolManifestEntry(toolId))
    .filter((entry) =>
      // Cursor variants and Eraser are intentionally non-persistent
      // but still belong in the toolbar so users can leave a drawing mode.
      (entry.preferredForCreation || group.id === "cursor") &&
      isDrawingToolCreationEnabled(entry.id),
    )
    .map(
    (entry) => ({
      tool: entry.id,
      groupId: group.id,
      icon: <DrawingToolGlyph groupId={group.id} toolId={entry.id} iconKey={entry.iconKey} size={28} />,
      label: entry.displayName,
      // TradingView prints a shortcut only where it actually binds one, so the
      // slot has to be able to render empty even though the manifest keeps
      // extra `Shift`-based bindings for keyboard users.
      hotkey: formatVisibleDrawingToolShortcut(entry.id) || undefined,
      section: entry.section,
    }),
    ),
})).filter((group) => group.tools.length > 0);

/** Flat tool lookup (first occurrence wins) for the floating favorites toolbar. */
const TOOL_BY_ID = new Map<DrawingTool, ToolItem>();
for (const g of GROUPS) {
  for (const t of g.tools) {
    const manifestGroup = getDrawingToolManifestEntry(t.tool).group;
    if (!TOOL_BY_ID.has(t.tool) || manifestGroup === g.id) TOOL_BY_ID.set(t.tool, t);
  }
}

/** Track which tool is "last used" per group for the visible icon. */
function useLastUsed(): Record<string, DrawingTool> {
  const activeTool = useAtomValue(activeToolAtom);
  const [lastUsed, setLastUsed] = useState<Record<string, DrawingTool>>({});

  // When activeTool changes, update the last-used record for its group.
  // useEffect runs after render, avoiding render-loop or cross-component warnings.
  useEffect(() => {
    for (const g of GROUPS) {
      const inGroup =
        g.tools.some((t) => t.tool === activeTool) ||
        g.defaultTool === activeTool;
      if (inGroup && lastUsed[g.id] !== activeTool) {
        setLastUsed((prev) => ({ ...prev, [g.id]: activeTool }));
        break;
      }
    }
    // We intentionally only depend on activeTool. The group lookup is
    // stable and lastUsed is a stale-closure-safe functional updater.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool]);

  return lastUsed;
}

export function DrawingToolbar() {
  const {
    language,
    t: tr,
    drawingToolName,
    drawingGroupName,
    drawingSectionName,
    drawingSyncModeText,
  } = useI18n();
  const chartCtx = useChartCtx();
  const [valueTooltip, setValueTooltip] = useAtom(chartValueTooltipEnabledAtom);
  const activeTool = useAtomValue(activeToolAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const bulk = useDrawingBulkActions();
  const keepDrawing = useAtomValue(keepDrawingModeAtom);
  const setKeepDrawing = useSetAtom(setKeepDrawingModeAtom);
  const drawingPreferences = useAtomValue(drawingToolPreferencesAtom);
  const selectEmojiItem = useSetAtom(selectEmojiPickerItemAtom);
  const setMagnetEnabled = useSetAtom(setDrawingMagnetEnabledAtom);
  const setMagnetMode = useSetAtom(setDrawingMagnetModeAtom);
  const setSnapToIndicators = useSetAtom(setDrawingSnapToIndicatorsAtom);
  const newDrawingSyncMode = useAtomValue(newDrawingSyncModeAtom);
  const setNewDrawingSyncMode = useSetAtom(setNewDrawingSyncModeAtom);
  const hasIndicatorMagnets = (chartCtx?.indicatorPoints?.length ?? 0) > 0;
  const lastUsed = useLastUsed();
  const [favorites, toggleFavorite] = useDrawingToolFavorites();

  const railRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [magnetMenuOpen, setMagnetMenuOpen] = useState(false);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);

  useEffect(() => {
    if (!openGroup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpenGroup(null);
    };
    // Dismiss on an outside press. This replaces the old full-viewport scrim's
    // onClick: that scrim had to receive clicks to work, which made it swallow
    // every chart interaction while a flyout was open. TradingView keeps the
    // chart live and closes its flyouts from a document listener instead.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const el = target instanceof Element ? target : target.parentElement;
      if (!el) return;
      if (el.closest("[data-drawing-flyout]")) return;
      if (el.closest("[data-rail-group-trigger]")) return;
      setOpenGroup(null);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [openGroup]);
  const magnetRef = useRef<HTMLDivElement>(null);
  const syncRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const localizedGroups = GROUPS.map((group) => ({
    ...group,
    label: drawingGroupName(group.id as Parameters<typeof drawingGroupName>[0], group.label),
    tools: group.tools.map((item) => ({
      ...item,
      label: drawingToolName(item.tool, item.label),
      section: drawingSectionName(item.section),
    })),
  }));
  const localizedToolById = new Map<DrawingTool, ToolItem>();
  for (const group of localizedGroups) {
    for (const tool of group.tools) localizedToolById.set(tool.tool, tool);
  }
  const localizedSyncOptions = DRAWING_SYNC_MODE_OPTIONS.map((option) => ({
    ...option,
    ...drawingSyncModeText(option.id, option),
  }));

  // Favorited tools (in the order they were starred) for the floating chart
  // toolbar. TradingView does not insert favorited tools into the left rail.
  const favList = [...favorites].filter((t) =>
    TOOL_BY_ID.has(t as DrawingTool),
  ) as DrawingTool[];

  const isActive = (group: ToolGroup) => {
    if (group.tools.length === 0) return activeTool === group.defaultTool;
    return (
      group.tools.some((t) => t.tool === activeTool) ||
      activeTool === group.defaultTool
    );
  };

  return (
    <div
      ref={railRef}
      data-drawing-toolbar
      data-drawing-rail
      role="toolbar"
      aria-orientation="vertical"
      aria-label={tr("drawing.tools")}
      className="group/scroll-rail relative flex h-full w-[52px] flex-col overflow-hidden bg-terminal-panel"
    >
      <div
        ref={scrollRef}
        data-drawing-rail-scroll
        className="flex min-h-0 flex-1 flex-col items-start overflow-x-hidden overflow-y-auto pb-5 pt-[6px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
      <FavoriteToolsPopup
        tools={favList.map((tool) => localizedToolById.get(tool)!)}
        activeTool={activeTool}
        onSelect={(tool) => {
          setActiveTool(tool);
          setOpenGroup(null);
        }}
        onRemove={toggleFavorite}
      />
      {localizedGroups.map((group) => {
        const visibleTool = lastUsed[group.id] ?? group.defaultTool;
        const visibleName = visibleTool === "emoji" ? group.label
          : group.tools.find((t) => t.tool === visibleTool)?.label ?? group.label;
        const isGroupActive = isActive(group);
        const hasFlyout = group.tools.length > 0;
        const isOpen = openGroup === group.id;

        return (
          <div key={group.id} data-drawing-group={group.id} className="group group/rail relative h-[38px] w-[52px] shrink-0">

            {/* Group button */}
            <div
              ref={(el) => {
                btnRefs.current[group.id] = el;
              }}
              data-rail-group-trigger
            >
              <DrawingRailButton
                label={visibleName}
                shortcut={localizedToolById.get(visibleTool)?.hotkey}
                active={isGroupActive || isOpen}
                tooltipSuppressed={isOpen}
                aria-pressed={isGroupActive}
                aria-haspopup={hasFlyout ? "menu" : undefined}
                aria-expanded={hasFlyout ? isOpen : undefined}
                onClick={() => {
                  // TradingView parity: clicking a group icon opens its tool
                  // panel. The rail keeps showing the group's last used glyph.
                  if (hasFlyout) {
                    setOpenGroup(isOpen ? null : group.id);
                    return;
                  }
                  setActiveTool(visibleTool);
                  setOpenGroup(null);
                }}
              >
                <DrawingRailIcon tool={visibleTool} groupId={group.id} />
              </DrawingRailButton>
            </div>
            {hasFlyout && <DrawingRailArrow open={isOpen} label={`${group.label} ▾`}
              onClick={() => setOpenGroup(isOpen ? null : group.id)} />}

            {/* Flyout menu: portal to body to escape overflow:hidden */}
            {hasFlyout &&
              isOpen &&
              typeof document !== "undefined" &&
              (() => {
                const btn = btnRefs.current[group.id];
                if (!btn) return null;
                const rect = btn.getBoundingClientRect();
                const top = Math.max(
                  8,
                  Math.min(rect.top, window.innerHeight - 248),
                );
                const maxHeight = Math.max(240, window.innerHeight - top - 8);
                const isIconPicker = group.id === "icons";
                const pickerWidth = Math.max(
                  300,
                  Math.min(360, window.innerWidth - rect.right - 12),
                );
                return createPortal(
                  <>
                    {/*
                     * Outside-click catcher. It must NOT swallow pointer events:
                     * TradingView keeps the chart hit-testable while a drawing
                     * flyout is open (its full-viewport layer is
                     * `pointer-events: none`, measured 2026-11-23), so users can
                     * keep working on the chart with the menu showing. Dismissal
                     * is handled by the document-level listeners in the effect
                     * below, not by this element.
                     */}
                    <div
                      data-chart-ui
                      data-drawing-flyout-scrim
                      className="pointer-events-none fixed inset-0 z-40"
                    />
                    <div
                      data-chart-ui
                      data-drawing-flyout
                      className={cn(
                        "drawing-tool-menu fixed",
                        isIconPicker
                          ? "overflow-hidden"
                          // TV's drawing flyout measures 244px wide.
                          : "w-[244px] overflow-y-auto p-1.5",
                      )}
                      style={{
                        left: rect.right,
                        top,
                        maxHeight,
                        ...(isIconPicker
                          ? {
                              width: pickerWidth,
                              height: Math.min(680, maxHeight),
                            }
                          : {}),
                      }}
                    >
                      {isIconPicker ? (
                        <EmojiPickerPopover
                          language={language}
                          selection={drawingPreferences.emojiSelection}
                          recents={drawingPreferences.emojiRecents}
                          onSelect={(selection) => {
                            selectEmojiItem(selection);
                            setActiveTool("emoji");
                            setOpenGroup(null);
                          }}
                        />
                      ) : group.tools.map((t, ti) => {
                        const showHeader =
                          t.section &&
                          t.section !== group.tools[ti - 1]?.section;
                        const fav = favorites.has(t.tool);
                        return (
                          <div key={t.tool}>
                            {showHeader && (
                              <div className={cn(
                                "px-3.5 pb-1 pt-2 text-xs font-normal text-ink-muted",
                                ti > 0 && "mt-1 border-t border-terminal-border",
                              )}>
                                {t.section}
                              </div>
                            )}
                            <button
                              type="button"
                              data-drawing-tool-id={t.tool}
                              aria-pressed={activeTool === t.tool}
                              onClick={() => {
                                setActiveTool(t.tool);
                                setOpenGroup(null);
                              }}
                              className={cn(
                                  "group/item relative flex min-h-10 w-full items-center gap-1.5 px-3 text-left text-sm font-normal transition-colors hover:bg-terminal-hover",
                                  "text-ink",
                                  group.id === "cursor" && t.tool === "eraser" && "mt-1 border-t border-terminal-border pt-1",
                              )}
                            >
                              <span className="flex size-7 shrink-0 items-center justify-center [&_svg]:size-7">
                                {t.icon}
                              </span>
                              <span className="flex-1">{t.label}</span>
                              {t.hotkey && (
                                <span className="shrink-0 text-xs text-ink-muted">
                                  {t.hotkey}
                                </span>
                              )}
                              <span
                                role="button"
                                aria-label={
                                  fav
                                    ? tr("drawing.removeFavorite", { tool: t.label })
                                    : tr("drawing.addFavorite", { tool: t.label })
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleFavorite(t.tool);
                                }}
                                className={cn(
                                  "shrink-0 transition-opacity",
                                  fav
                                    ? "text-yellow-400"
                                    : activeTool === t.tool ? "text-current" : "text-ink-faint hover:text-ink",
                                )}
                              >
                                  <Star
                                  size={15}
                                  strokeWidth={1.5}
                                  fill={fav ? "currentColor" : "none"}
                                />
                              </span>
                            </button>
                          </div>
                        );
                      })}
                      {group.id === "cursor" && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={valueTooltip}
                          onClick={() => setValueTooltip((enabled) => !enabled)}
                          className="mt-1 flex min-h-8 w-full items-center justify-between gap-2 border-t border-terminal-border px-2 pt-1 text-left text-sm text-ink"
                        >
                          {tr("drawing.longPressValueTooltip")}
                          <span aria-hidden="true" className={cn("relative h-5 w-[38px] shrink-0 rounded-full", valueTooltip ? "bg-ink" : "bg-terminal-pressed")}>
                            <span className={cn("absolute top-[3px] size-3.5 rounded-full", valueTooltip ? "right-[3px] bg-terminal-panel" : "left-[3px] bg-white")} />
                          </span>
                        </button>
                      )}
                    </div>
                  </>,
                  document.body,
                );
              })()}
          </div>
        );
      })}

      <DrawingRailSeparator />
      {DRAWING_TOOLBAR_UTILITIES.map((tool) => {
        const label = drawingToolName(tool, "Measure");
        return (
          <div key={tool} data-rail-utility={tool}>
          <DrawingRailButton
            label={label}
            active={activeTool === tool}
            onClick={() => {
              setActiveTool(tool);
              setOpenGroup(null);
            }}
          >
            <DrawingRailIcon tool={tool} />
          </DrawingRailButton>
          </div>
        );
      })}
      <DrawingZoomControls />

      <DrawingRailSeparator />

      <div ref={magnetRef} data-rail-utility="magnet" className="group/rail relative">
        <DrawingRailButton
          label={`${tr("drawing.magnet")}: ${drawingPreferences.magnetEnabled ? `${tr(`drawing.magnet.${drawingPreferences.magnetMode}`)}${drawingPreferences.snapToIndicators ? ` + ${tr("drawing.indicators").toLowerCase()}` : ""}` : tr("drawing.magnet.off")}`}
          active={drawingPreferences.magnetEnabled}
          onClick={() => setMagnetEnabled(!drawingPreferences.magnetEnabled)}
        >
          <DrawingRailIcon tool="magnet" />
        </DrawingRailButton>
        <DrawingRailArrow open={magnetMenuOpen} label={tr("drawing.magnetMode")}
          onClick={() => setMagnetMenuOpen((open) => !open)} />
        {magnetMenuOpen && (
          <RailPopover id="magnet" anchor={magnetRef.current} onClose={() => setMagnetMenuOpen(false)} className="w-40">
            {(["weak", "strong"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setMagnetMode(mode);
                  setMagnetMenuOpen(false);
                }}
                className={cn(
                  "flex w-full items-center rounded-sm px-2 py-1.5 text-left text-xs capitalize hover:bg-terminal-hover",
                  drawingPreferences.magnetEnabled && drawingPreferences.magnetMode === mode
                    ? "text-brand"
                    : "text-ink",
                )}
              >
                {tr(`drawing.magnet.${mode}`)} {tr("drawing.magnet").toLowerCase()}
              </button>
            ))}
            <div className="my-1 h-px bg-terminal-border" />
            <button
              type="button"
              disabled={!hasIndicatorMagnets}
              aria-pressed={drawingPreferences.snapToIndicators}
              onClick={() => setSnapToIndicators(!drawingPreferences.snapToIndicators)}
              className={cn(
                "flex w-full items-center rounded-sm px-2 py-1.5 text-left text-xs hover:bg-terminal-hover",
                drawingPreferences.snapToIndicators ? "text-brand" : "text-ink",
                !hasIndicatorMagnets && "cursor-default opacity-40",
              )}
            >
              {tr("drawing.snapIndicators")}
            </button>
            <div className="px-2 pb-1 pt-1.5 text-xs text-ink-faint">
              {tr("drawing.ctrlToggle")}
            </div>
          </RailPopover>
        )}
      </div>
      <div data-rail-utility="keepDrawing">
        <DrawingRailButton label={tr("drawing.keepDrawing")} active={keepDrawing} onClick={() => setKeepDrawing(!keepDrawing)}>
          <DrawingRailIcon tool="keepDrawing" />
        </DrawingRailButton>
      </div>

      <div data-rail-utility="lock"><DrawingRailButton
        label={tr("drawing.lockAllFull")}
        active={bulk.drawings.length > 0 && bulk.drawings.every((drawing) => drawing.locked)}
        disabled={bulk.drawings.length === 0}
        onClick={() => bulk.toggleLock({ kind: "all" })}
      >
        <DrawingRailIcon tool="lock" />
      </DrawingRailButton></div>

      <div data-rail-utility="hide"><DrawingRailButton
        label={tr("drawing.hideAllFull")}
        active={bulk.drawings.length > 0 && bulk.drawings.every((drawing) => drawing.visible === false)}
        disabled={bulk.drawings.length === 0}
        onClick={() => bulk.toggleVisibility({ kind: "all" })}
      >
        <DrawingRailIcon tool="hide" />
      </DrawingRailButton></div>

      <DrawingRailSeparator />
      <div data-rail-utility="remove"><DrawingRailButton label={tr("drawing.removeAllFull")} disabled={bulk.drawings.length === 0} onClick={() => bulk.remove({ kind: "all" })}>
        <DrawingRailIcon tool="remove" />
      </DrawingRailButton></div>
      <DrawingRailSeparator />
      <div ref={syncRef} data-rail-utility="sync" className="relative">
        <DrawingRailButton
          label={`${tr("drawing.newDrawings")}: ${localizedSyncOptions.find((option) => option.id === newDrawingSyncMode)?.label}`}
          active={newDrawingSyncMode !== "chart-only"}
          onClick={() => setSyncMenuOpen((open) => !open)}
        >
          <Globe2 size={28} strokeWidth={1} />
        </DrawingRailButton>
        {syncMenuOpen && (
          <RailPopover id="sync" anchor={syncRef.current} onClose={() => setSyncMenuOpen(false)} className="w-52">
            <div className="px-2 pb-1 pt-1 text-xs font-medium text-ink-muted">{tr("drawing.newDrawings")}</div>
            {localizedSyncOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-label={option.label}
                aria-pressed={newDrawingSyncMode === option.id}
                onClick={() => {
                  setNewDrawingSyncMode(option.id);
                  setSyncMenuOpen(false);
                }}
                className={cn("flex w-full flex-col rounded-md px-2 py-1.5 text-left text-ink hover:bg-terminal-hover", newDrawingSyncMode === option.id && "bg-toolbar-active")}
              >
                <span className="text-sm font-medium">{option.label}</span>
                <span className="text-xs text-ink-muted">{option.description}</span>
              </button>
            ))}
          </RailPopover>
        )}
      </div>
      </div>
      <DrawingRailScrollIndicators railRef={railRef} scrollRef={scrollRef} />
    </div>
  );
}


function RailPopover({ id, anchor, onClose, className, children }: { id: string; anchor: HTMLElement | null; onClose: () => void; className: string; children: React.ReactNode }) {
  if (!anchor || typeof document === "undefined") return null;
  const rect = anchor.getBoundingClientRect();
  return createPortal(<>
    <div data-chart-ui className="fixed inset-0 z-40" onClick={onClose} />
    <div data-chart-ui data-rail-popover={id} className={cn("tv-toolbar-menu fixed z-50 p-1.5", className)}
      style={{ left: rect.right, top: Math.max(8, Math.min(rect.top, window.innerHeight - 260)), maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}>{children}</div>
  </>, document.body);
}

function FavoriteToolsPopup({
  tools,
  activeTool,
  onSelect,
  onRemove,
}: {
  tools: ToolItem[];
  activeTool: DrawingTool;
  onSelect: (tool: DrawingTool) => void;
  onRemove: (tool: DrawingTool) => void;
}) {
  const { t } = useI18n();
  // Keep this callback stable. `useDraggableDialog` remeasures when
  // `initialPosition` changes; an inline function here causes a render/effect
  // loop as soon as the first favorite makes the portal mount.
  const initialPosition = useCallback(() => ({ left: 64, top: 76 }), []);
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } =
    useDraggableDialog({
      initialPosition,
      boundsMargin: 8,
    });

  if (tools.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={dialogRef}
      data-chart-ui
      data-drawing-toolbar
      style={{ left: 64, top: 76, ...dialogStyle }}
      className="fixed z-45 flex max-w-[calc(100vw-80px)] items-center gap-1 rounded-xl border border-terminal-border-strong bg-terminal-raised px-1.5 py-1 shadow-floating"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        {...dragHandleProps}
        className={cn(
          "flex h-7 w-4 shrink-0 items-center justify-center rounded-xs text-ink-faint hover:bg-terminal-hover hover:text-ink",
          dragHandleClassName,
        )}
        title={t("drawing.moveFavorites")}
        aria-label={t("drawing.moveFavorites")}
      >
        <GripVertical size={14} />
      </div>
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
        {tools.map((tool) => (
          <button
            key={`floating-fav-${tool.tool}`}
            type="button"
            title={`${tool.label} (${t("drawing.rightClickRemove")})`}
            aria-label={tool.label}
            onClick={() => onSelect(tool.tool)}
            onContextMenu={(event) => {
              event.preventDefault();
              onRemove(tool.tool);
            }}
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-xs text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink",
              activeTool === tool.tool && "bg-toolbar-active text-ink",
            )}
          >
            <span className="[&_svg]:h-[17px] [&_svg]:w-[17px]">
              {tool.icon}
            </span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
