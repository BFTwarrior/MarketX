"use client";
import { type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  drawingsAtom,
  selectedDrawingIdAtom,
  updateDrawingAtom,
  timeframeAtom,
  setEditingDrawingAtom,
  drawingTemplatesAtom,
} from "@/store/chartStore";
import { setAlertCenterAtom } from "@/store/uiStore";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { SaveDrawingTemplateDialog } from "./SaveDrawingTemplateDialog";
import { useDrawingBulkActions } from "./drawing/bulk/useDrawingBulkActions";
import { ChartPopupSurface } from "./ChartPopupSurface";
import { useI18n } from "@/hooks/useI18n";
import {
  isPitchforkTool,
  PITCHFORK_VARIANT_OPTIONS,
} from "./drawing/tools/pitchforkVariants";
import { ColorPickerPopover } from "@/components/ui/ColorPicker";
import { drawingAlertTargets } from "./drawing/alerts/drawingAlertCapabilities";
import { setDrawingAlertDrawingIdAtom } from "./drawing/alerts/drawingAlertUiState";
import {
  DRAWING_INTERVAL_VISIBILITY_PRESETS,
  intervalVisibilityForPreset,
} from "./drawing/visibility/drawingIntervalVisibility";
import {
  DragHandleDots,
  IconAddAlert,
  IconClone,
  IconEyeOff,
  IconFill,
  IconLayers,
  IconLock,
  IconMore,
  IconPencil,
  IconRemove,
  IconSettings,
  IconTemplates,
  IconTextColor,
} from "./drawing/toolbar/drawingToolbarIcons";
import {
  DRAWING_TOOLBAR_FONT_SIZES as FONT_SIZES,
  DRAWING_TOOLBAR_INTERVAL_PRESET_KEYS as INTERVAL_PRESET_KEYS,
  DRAWING_TOOLBAR_LINE_STYLES as STYLES,
  DRAWING_TOOLBAR_WIDTHS as WIDTHS,
} from "./drawing/toolbar/drawingToolbarConstants";
import { TvButton } from "./drawing/toolbar/ToolbarButton";
import {
  MenuDivider,
  MenuRow,
  MoreRow,
  Popover,
  SubMenu,
} from "./drawing/toolbar/ToolbarMenuPrimitives";
import {
  drawingToolbarSelectionKey,
  resolveDrawingToolbarTarget,
} from "./drawing/toolbar/drawingToolbarSelection";
import { useDrawingToolbarMenuState } from "./drawing/toolbar/useDrawingToolbarMenuState";
import { useDrawingToolbarActions } from "./drawing/toolbar/useDrawingToolbarActions";

/**
 * TradingView-exact floating toolbar for the selected drawing.
 *
 * Button order and geometry are taken from the shipped TradingView chart
 * (measured live on tradingview.com, light theme):
 *   drag handle · templates · line colour · background colour · text colour ·
 *   line width · line style · settings · add alert · lock · remove · more
 * Icons are the upstream SVG paths, so silhouettes match TV one to one.
 * Popovers are anchored to the button that opened them (TV: left edges aligned,
 * 2px below the toolbar for menus, 8px for the palette), and the "more" menu
 * mirrors TV's five-row layout with right-hand submenus.
 */
export function DrawingSettingsToolbar({
  hoveredDrawingId,
  onEditText,
}: {
  hoveredDrawingId?: string | null;
  onEditText?: (drawingId: string) => void;
}) {
  const { t } = useI18n();
  const drawings = useAtomValue(drawingsAtom);
  const selectedId = useAtomValue(selectedDrawingIdAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const bulk = useDrawingBulkActions();
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const templates = useAtomValue(drawingTemplatesAtom);
  const setDrawingAlert = useSetAtom(setDrawingAlertDrawingIdAtom);
  const setAlertCenter = useSetAtom(setAlertCenterAtom);

  const selection = resolveDrawingToolbarTarget({
    drawings,
    selectedId,
    selectedIds: bulk.selectedIds,
    hoveredDrawingId,
    templates,
  });

  // The selection key feeds the menu state machine, which resets on change.
  const selectionKey = drawingToolbarSelectionKey(bulk.selectedIds);
  const {
    menu,
    setMenu,
    subMenu,
    setSubMenu,
    popoverLeft,
    paletteAnchor,
    barRef,
    templateDialogOpen,
    setTemplateDialogOpen,
    alertFallbackOpen,
    setAlertFallbackOpen,
    openTemplateDialog,
    toggle,
  } = useDrawingToolbarMenuState({ selectedId, selectionKey, hoveredDrawingId });
  // Write callbacks: called before the early return, they guard a null target.
  const actions = useDrawingToolbarActions({ target: selection, bulk });

  if (!selection) return null;
  const {
    drawing,
    selectedDrawings,
    multipleSelected,
    settings,
    showLine,
    isTextTool,
    showFill,
    showStyle,
    showTextColor,
    sharedColor,
    sharedTextColor,
    sharedFillColor,
    mixedFillColors,
    sharedFillOpacity,
    allLocked,
    canAlert,
    hasAlertTargets,
    family,
    familyTemplates,
    width,
    lineStyle,
    activeStyle,
    hidden,
  } = selection;

  const {
    patch,
    applyPrimaryColor,
    applyTextColor,
    applyFillColor,
    applyFillOpacity,
    applyTemplate,
    deleteTemplate,
  } = actions;
  const L = {
    drag: t("drawingToolbar.dragHandle"),
    templates: t("drawingToolbar.templates"),
    lineColor: t("drawingToolbar.lineColor"),
    fillColor: t("drawingToolbar.fillColor"),
    textColor: t("drawingToolbar.textColor"),
    width: t("drawingToolbar.width"),
    style: t("drawingToolbar.style"),
    settings: t("drawingToolbar.settings"),
    addAlert: t("drawingToolbar.addAlert"),
    lock: allLocked ? t("drawingToolbar.unlock") : t("drawingToolbar.lock"),
    remove: t("drawingToolbar.remove"),
    more: t("drawingToolbar.more"),
    fontSize: t("drawingToolbar.fontSize"),
    selected: t("drawingToolbar.selected"),
  };

  return (
    <>
      <ChartPopupSurface
        ref={barRef}
        dragLabel={L.drag}
        dragHandleIcon={<DragHandleDots />}
        handleClassName="drawing-toolbar-drag-handle"
        showDragHandle
        data-drawing-toolbar
        data-drawing-toolbar-for={drawing.id}
        data-popover-open={menu !== null || undefined}
        className="absolute z-50 flex h-[38px] items-stretch rounded-[6px] bg-terminal-raised shadow-[0_2px_4px_rgba(0,0,0,0.2)]"
        style={{
          left: "50%",
          top: 8,
          transform: "translateX(-50%)",
          pointerEvents: "auto",
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-stretch">
          {multipleSelected && (
            <span
              data-drawing-selection-count
              className="mx-1 flex items-center whitespace-nowrap px-1 text-[12px] font-semibold text-brand"
            >
              {selectedDrawings.length} {L.selected}
            </span>
          )}

          {/* Templates (present on all TradingView line/channel/pitchfork toolbars).
              Measured 2026-11-24 on the live 1920x1080 chart for a selected
              LineToolFibRetracement: the toolbar is 358.16px wide and contains a
              24px drag handle plus a leading "Templates" button, i.e. 8 widgets:
              Templates / drawing color / line width / Settings / Add alert / Lock / Remove / More.
              Fibonacci tools are therefore NOT a compact 7-widget variant. */}
          {!multipleSelected && (
            <>
              <TvButton
                action="templates"
                label={L.templates}
                active={menu === "templates"}
                onClick={() => toggle("templates", "templates")}
              >
                <IconTemplates />
              </TvButton>
              {menu === "templates" && (
                <Popover className="w-[186px] py-[6px]" style={{ left: popoverLeft, top: 40 }}>
                  <MenuRow onClick={() => openTemplateDialog()}>
                    <span>{t("drawingToolbar.saveTemplate")}</span>
                  </MenuRow>
                  <MenuDivider />
                  {familyTemplates.length === 0 ? (
                    <div className="px-3 py-1.5 text-[12px] text-ink-faint">
                      {t("drawingToolbar.noTemplates")}
                    </div>
                  ) : (
                    familyTemplates.map((tpl) => (
                      <div key={tpl.name} className="flex items-center pr-1">
                        <MenuRow
                          onClick={() => {
                            applyTemplate(tpl);
                            setMenu(null);
                          }}
                        >
                          <span className="truncate">{tpl.name}</span>
                        </MenuRow>
                        <button
                          type="button"
                          aria-label={t("drawingToolbar.deleteTemplate")}
                          onClick={() => deleteTemplate(tpl)}
                          className="rounded-xs p-1 text-ink-faint hover:bg-terminal-hover hover:text-ink"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))
                  )}
                </Popover>
              )}
            </>
          )}

          {/* 1 — Line colour (pencil + colour bar).
              Show templates & drag handle for line/channel/pitchfork tools;
              omit them only on Fib tools per #2041 Fib toolbar parity. */}
          {!isTextTool && drawing.tool !== "regressionTrend" && (
            <>
              <TvButton
                action="line-color"
                label={L.lineColor}
                active={menu === "lineColor"}
                onClick={() => toggle("lineColor", "line-color")}
              >
                <ColorGlyph swatch={sharedColor}>
                  <IconPencil />
                </ColorGlyph>
              </TvButton>
              {menu === "lineColor" && (
                <ColorPickerPopover
                  value={sharedColor}
                  onChange={applyPrimaryColor}
                  onClose={() => setMenu(null)}
                  anchorElement={paletteAnchor}
                  dataDrawingToolbarPopover
                />
              )}
            </>
          )}

          {/* 3 — Background colour (filled shapes only) */}
          {showFill && (
            <>
              <TvButton
                action="background-color"
                label={L.fillColor}
                active={menu === "fill"}
                onClick={() => toggle("fill", "background-color")}
              >
                <ColorGlyph
                  swatch={mixedFillColors
                    ? "linear-gradient(90deg, #2962ff 0 50%, #ab47bc 50%)"
                    : sharedFillColor}
                >
                  <IconFill />
                </ColorGlyph>
              </TvButton>
              {menu === "fill" && (
                <ColorPickerPopover
                  value={sharedFillColor}
                  opacity={sharedFillOpacity}
                  allowNone
                  noneLabel={t("drawingToolbar.noFill")}
                  onChange={applyFillColor}
                  onOpacityChange={applyFillOpacity}
                  onClear={() => applyFillColor(null)}
                  onClose={() => setMenu(null)}
                  anchorElement={paletteAnchor}
                  dataDrawingToolbarPopover
                />
              )}
            </>
          )}

          {/* 4 — Text colour (TV keeps it for line tools that carry a label) */}
          {(isTextTool || showTextColor) && (
            <>
              <TvButton
                action="text-color"
                label={L.textColor}
                active={menu === "textColor"}
                onClick={() => toggle("textColor", "text-color")}
              >
                <ColorGlyph swatch={isTextTool ? sharedColor : sharedTextColor}>
                  <IconTextColor />
                </ColorGlyph>
              </TvButton>
              {menu === "textColor" && (
                <ColorPickerPopover
                  value={isTextTool ? sharedColor : sharedTextColor}
                  onChange={isTextTool ? applyPrimaryColor : applyTextColor}
                  onClose={() => setMenu(null)}
                  anchorElement={paletteAnchor}
                  dataDrawingToolbarPopover
                />
              )}
            </>
          )}

          {/* 5 — Font size (text tools show the bare number, like TV) */}
          {isTextTool && !multipleSelected && (
            <>
              <TvButton
                action="font-size"
                label={L.fontSize}
                active={menu === "fontSize"}
                onClick={() => toggle("fontSize", "font-size")}
              >
                <span className="text-[14px] leading-none tabular-nums text-ink">
                  {drawing.fontSize ?? 13}
                </span>
              </TvButton>
              {menu === "fontSize" && (
                <Popover className="min-w-[134px]" style={{ left: popoverLeft, top: 40 }}>
                  {FONT_SIZES.map((size) => (
                    <MenuRow
                      key={size}
                      selected={(drawing.fontSize ?? 13) === size}
                      onClick={() => {
                        patch({ fontSize: size });
                        setMenu(null);
                      }}
                    >
                      <span className="tabular-nums">{size}px</span>
                    </MenuRow>
                  ))}
                </Popover>
              )}
            </>
          )}

          {/* 6 — Line width (68px wide, "— 2px") */}
          {showLine && (
            <>
              <TvButton
                action="line-width"
                label={L.width}
                width={68}
                active={menu === "width"}
                onClick={() => toggle("width", "line-width")}
              >
                <span className="flex items-center text-ink">
                  <svg width="18" height="2" viewBox="0 0 18 2" aria-hidden="true">
                    <rect width="18" height="2" rx="1" fill="currentColor" />
                  </svg>
                  <span className="ml-[7px] text-[14px] leading-none tabular-nums">{width}px</span>
                </span>
              </TvButton>
              {menu === "width" && (
                <Popover className="min-w-[134px]" style={{ left: popoverLeft, top: 40 }}>
                  {WIDTHS.map((w) => (
                    <MenuRow
                      key={w}
                      selected={width === w}
                      onClick={() => {
                        patch({ lineWidth: w });
                        setMenu(null);
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <svg width="40" height={w + 2} viewBox={`0 0 40 ${w + 2}`} aria-hidden="true">
                          <rect width="40" height={w} y={1} rx={w / 2} fill="currentColor" />
                        </svg>
                        <span className="tabular-nums">{w}px</span>
                      </span>
                    </MenuRow>
                  ))}
                </Popover>
              )}
            </>
          )}

          {/* 7 — Line style */}
          {showStyle && (
            <>
              <TvButton
                action="style"
                label={L.style}
                active={menu === "style"}
                onClick={() => toggle("style", "style")}
              >
                <svg width="28" height="28" aria-hidden="true">
                  <path
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray={activeStyle.dash || undefined}
                    d="M4 13.5h20"
                  />
                </svg>
              </TvButton>
              {menu === "style" && (
                <Popover className="min-w-[134px]" style={{ left: popoverLeft, top: 40 }}>
                  {STYLES.map((s) => (
                    <MenuRow
                      key={s.value}
                      selected={lineStyle === s.value}
                      onClick={() => {
                        patch({ lineStyle: s.value });
                        setMenu(null);
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <svg width="28" height="10" aria-hidden="true">
                          <line
                            x1="1"
                            y1="5"
                            x2="27"
                            y2="5"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeDasharray={s.dash || undefined}
                          />
                        </svg>
                        <span>{t(s.labelKey)}</span>
                      </span>
                    </MenuRow>
                  ))}
                </Popover>
              )}
            </>
          )}

          {/* 8 — Settings (hexagon) */}
          {!multipleSelected && (
            <TvButton
              action="settings"
              label={L.settings}
              onClick={() => setEditingDrawing(drawing.id)}
            >
              <IconSettings />
            </TvButton>
          )}

          {/* 9 — Add alert (bell + plus) */}
          {canAlert && (
            <TvButton
              action="add-alert"
              label={L.addAlert}
              active={alertFallbackOpen}
              onClick={() => {
                if (hasAlertTargets) {
                  setDrawingAlert(drawing.id);
                  return;
                }
                toggle(null, "add-alert");
                setAlertFallbackOpen((open) => !open);
              }}
            >
              <IconAddAlert />
            </TvButton>
          )}
          {canAlert && alertFallbackOpen && !hasAlertTargets && (
            <Popover className="w-[260px] p-3" style={{ left: popoverLeft, top: 40 }}>
              <p className="text-[13px] leading-5 text-ink">
                {t("drawingToolbar.alertUnavailable")}
              </p>
              <button
                type="button"
                onClick={() => {
                  setAlertCenter(true);
                  setAlertFallbackOpen(false);
                }}
                className="mt-2 text-[13px] font-semibold text-brand hover:underline"
              >
                {t("drawingToolbar.openAlertPanel")}
              </button>
            </Popover>
          )}

          {/* 10 — Lock */}
          <TvButton
            action="lock"
            label={L.lock}
            active={allLocked}
            onClick={actions.toggleLock}
          >
            <IconLock />
          </TvButton>

          {/* 11 — Remove */}
          <TvButton
            action="remove"
            label={L.remove}
            danger
            onClick={actions.remove}
          >
            <IconRemove />
          </TvButton>

          {/* 12 — More (TV: 5 rows, 2 dividers, two right-hand submenus) */}
          {!multipleSelected && (
            <TvButton
              action="more"
              label={L.more}
              active={menu === "more"}
              onClick={() => toggle("more", "more")}
            >
              <IconMore />
            </TvButton>
          )}
          {!multipleSelected && menu === "more" && (
            <Popover className="w-[214px] py-[6px]" style={{ left: popoverLeft, top: 40 }}>
              <MoreRow
                label={t("drawingToolbar.visualOrder")}
                icon={<IconLayers />}
                arrow
                active={subMenu === "visual"}
                onEnter={() => setSubMenu("visual")}
                onClick={() => setSubMenu(subMenu === "visual" ? null : "visual")}
              />
              <MoreRow
                label={t("drawingToolbar.visibilityIntervals")}
                arrow
                active={subMenu === "intervals"}
                onEnter={() => setSubMenu("intervals")}
                onClick={() => setSubMenu(subMenu === "intervals" ? null : "intervals")}
              />
              <MenuDivider />
              <MoreRow
                label={t("drawingToolbar.clone")}
                icon={<IconClone />}
                shortcut={t("drawingToolbar.ctrlDrag")}
                onClick={() => {
                  actions.duplicate();
                  setMenu(null);
                }}
              />
              <MoreRow
                label={t("drawingToolbar.copy")}
                shortcut="Ctrl + C"
                onClick={() => {
                  actions.copy();
                  setMenu(null);
                }}
              />
              {isPitchforkTool(drawing.tool) && (
                <>
                  <MenuDivider />
                  {PITCHFORK_VARIANT_OPTIONS.map((option) => (
                    <MoreRow
                      key={option.tool}
                      label={t(option.labelKey)}
                      active={drawing.tool === option.tool}
                      onClick={() => {
                        updateDrawing({ id: drawing.id, patch: { tool: option.tool } });
                        setMenu(null);
                      }}
                    />
                  ))}
                </>
              )}
              <MenuDivider />
              <MoreRow
                label={hidden ? t("drawingToolbar.show") : t("drawingToolbar.hide")}
                icon={<IconEyeOff />}
                onClick={() => {
                  actions.toggleVisibility();
                  setMenu(null);
                }}
              />
              {subMenu === "visual" && (
                <SubMenu width={158} top={6}>
                  <MoreRow
                    label={t("drawingToolbar.bringToFront")}
                    onClick={() => {
                      actions.bringToFront();
                      setMenu(null);
                    }}
                  />
                  <MoreRow
                    label={t("drawingToolbar.sendToBack")}
                    onClick={() => {
                      actions.sendToBack();
                      setMenu(null);
                    }}
                  />
                  <MoreRow
                    label={t("drawingToolbar.bringForward")}
                    onClick={() => {
                      actions.bringForward();
                      setMenu(null);
                    }}
                  />
                  <MoreRow
                    label={t("drawingToolbar.sendBackward")}
                    onClick={() => {
                      actions.sendBackward();
                      setMenu(null);
                    }}
                  />
                </SubMenu>
              )}
              {subMenu === "intervals" && (
                <SubMenu width={210} top={38}>
                  {DRAWING_INTERVAL_VISIBILITY_PRESETS.map((preset) => (
                    <MoreRow
                      key={preset.id}
                      label={t(INTERVAL_PRESET_KEYS[preset.id])}
                      onClick={() => {
                        updateDrawing({
                          id: drawing.id,
                          patch: {
                            intervalVisibility: intervalVisibilityForPreset(
                              preset.id,
                              timeframe,
                            ),
                          },
                        });
                        setMenu(null);
                      }}
                    />
                  ))}
                </SubMenu>
              )}
            </Popover>
          )}

        </div>
      </ChartPopupSurface>
      <SaveDrawingTemplateDialog
        open={templateDialogOpen}
        templates={familyTemplates}
        onCloseAction={() => setTemplateDialogOpen(false)}
        onSaveAction={actions.saveTemplate}
      />
    </>
  );
}

/** Colour button chrome: glyph plus TV's 22×4 colour bar. */
function ColorGlyph({ swatch, children }: { swatch?: string; children: ReactNode }) {
  return (
    <span className="relative flex h-[38px] w-[38px] items-center justify-center">
      <span className="flex h-4 w-4 items-center justify-center">{children}</span>
      <span
        className="absolute bottom-[7px] left-1/2 h-[4px] w-[22px] -translate-x-1/2 rounded-[2px]"
        style={{
          background: swatch ?? "linear-gradient(90deg, #2962ff 0 50%, #ab47bc 50%)",
          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.06)",
        }}
      />
    </span>
  );
}
