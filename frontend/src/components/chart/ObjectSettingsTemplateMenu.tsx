"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import {
  findClippingAncestorTop,
  templatePopoverAvailableHeight,
} from "./templatePopoverGeometry";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { Drawing } from "@/types";
import { cn } from "@/utils/cn";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

export type TemplateMenuVariant = "plaintext" | "tv";

/**
 * The footer's Template menu: save the current style as a template, apply or
 * delete a saved one, and (in the TradingView variant) reset the object to the
 * tool's creation defaults.
 *
 * Both dialogs used to carry their own copy of this menu - the saved-template
 * list was byte-identical between them, and only three things actually differed:
 * the trigger button's metrics, whether the popover drops up or down, and the
 * "Apply defaults" item, which only TradingView's footer has. Those three live
 * in `variant`; everything else is shared.
 *
 * `Apply defaults` deliberately stays out of the plain-text variant: adding it
 * there would be a new feature, not a deduplication.
 *
 * Props are capped on purpose. Everything this menu reads or writes (the
 * drawing, its saved templates, the save entry point, applying and deleting a
 * template, and the patch used by "Apply defaults") comes from the settings
 * model, so a call site stays at four props and the component reads no atoms -
 * the same contract as the five sibling panels in this directory.
 */
const PLAIN_TRIGGER =
  "flex h-[34px] w-[100px] items-center justify-between rounded-[8px] border border-[rgb(235,235,235)] bg-transparent px-2.5 text-[14px] font-normal text-ink hover:border-brand";
// TV's trendline footer uses the same 100px button as the plain-text dialog.
const TV_TRENDLINE_TRIGGER =
  "flex h-[34px] w-[100px] items-center gap-1.5 rounded-[8px] border border-[rgb(235,235,235)] bg-transparent px-2.5 text-[14px] font-normal text-ink hover:border-brand";
const TV_TRIGGER =
  "flex h-[34px] min-w-[104px] items-center gap-1.5 rounded-md border border-terminal-border-strong bg-terminal-raised px-2.5 py-1.5 text-[13px] font-medium text-ink hover:border-brand hover:bg-terminal-raised";

const PLAIN_POPOVER =
  "popover-panel absolute bottom-full left-0 z-30 w-[180px] overflow-y-auto rounded-md border border-terminal-border-strong bg-terminal-panel-2 p-1 shadow-floating";
// The footer sits inside the dialog's `overflow-hidden` card, so the menu opens
// upward. Saved templates can still out-grow a short dialog and get clipped at
// the card's top edge, so the list scrolls inside a capped viewport instead;
// the cap is measured from the trigger's own position at open time.
const TV_POPOVER =
  "popover-panel absolute bottom-full left-0 z-30 w-[112px] overflow-y-auto rounded-[6px] bg-terminal-raised py-1 shadow-[0_2px_4px_rgba(0,0,0,0.2)]";
const POPOVER_VIEWPORT_MARGIN = 8;
/** Below this the list is unusable, so the cap must never go under it. */
const POPOVER_MIN_USABLE_HEIGHT = 48;


const ITEM_CLASS =
  "w-full rounded-sm px-2 py-1.5 text-left text-xs text-ink hover:bg-terminal-hover";

const RESTORABLE_KEYS = [
  "lineWidth",
  "color",
  "fillColor",
  "opacity",
  "fontSize",
  "lineStyle",
  "showMidpoint",
  "midpointRadius",
  "endpointRadius",
  "extend",
  "channelBackground",
  "channelLevels",
  "showPriceLabels",
  "showTimeLabel",
  "fibTrendLine",
  "fibTrendLineColor",
  "fibTrendLineWidth",
  "fibTrendLineStyle",
  "fibLevelsLine",
  "fibLevelLineColor",
  "fibLevelLineWidth",
  "fibLevelLineStyle",
  "fibLevels",
  "fibUseOneColor",
  "fibBackground",
  "fibReverse",
  "fibShowPrices",
  "fibShowLevels",
  "fibLevelsFormat",
  "fibLabelsHAlign",
  "fibLabelsVAlign",
  "fibShowText",
  "fibTextHAlign",
  "fibTextVAlign",
  "fibLogScale",
  "fibFullCircles",
  "fibGrid",
  "gann",
  "medianColor",
  "lineStart",
  "lineEnd",
];

export function ObjectSettingsTemplateMenu({
  model,
  open,
  onOpenChange,
  variant,
}: {
  model: ObjectSettingsModel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: TemplateMenuVariant;
}) {
  const { applyTemplate, deleteTemplate, drawing, familyTemplates, onSaveTemplate, patch, ui } =
    model;
  const { t } = useI18n();
  const triggerRef = useRef<HTMLButtonElement>(null);

  // An upward popover is only clipped by the dialog card it lives in, because
  // that card is the nearest `overflow-hidden` ancestor. The real ceiling is
  // therefore the card's top edge, not the viewport top — measuring against the
  // viewport yields a limit far too generous and the list still overflows.
  // Both variants render inside such a card, so both get the cap.
  const [availableHeight, setAvailableHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!open) {
      setAvailableHeight(undefined);
      return;
    }
    const trigger = triggerRef.current;
    if (!trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    setAvailableHeight(
      templatePopoverAvailableHeight(
        triggerRect.top,
        findClippingAncestorTop(trigger),
      ) ?? undefined,
    );
  }, [open]);

  const triggerClassName =
    variant === "plaintext"
      ? PLAIN_TRIGGER
      : drawing.tool === "trendline"
        ? TV_TRENDLINE_TRIGGER
        : TV_TRIGGER;

  const restoreToolDefaults = () => {
    const entry = getDrawingToolManifestEntry(drawing.tool);
    const defaults = entry.defaultProperties as Record<
      string,
      unknown
    >;
    const next: Record<string, unknown> = {};
    for (const key of RESTORABLE_KEYS) {
      if (defaults[key] !== undefined) next[key] = structuredClone(defaults[key]);
    }
    if (defaults.lineStyle === undefined) next.lineStyle = "solid";
    if (defaults.extend === undefined && drawing.extend !== undefined) next.extend = "none";
    if (entry.settingsProfile === "fib") {
      if (defaults.fibUseOneColor === undefined) next.fibUseOneColor = false;
      if (defaults.fibReverse === undefined) next.fibReverse = false;
      if (defaults.fibLogScale === undefined) next.fibLogScale = false;
      if (defaults.fibFullCircles === undefined) next.fibFullCircles = false;
    }
    if (Object.keys(next).length > 0) {
      patch(next as Partial<Drawing>);
    }
    onOpenChange(false);
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        onClick={(event) => {
          event.stopPropagation();
          onOpenChange(!open);
          ui.setPop(null);
        }}
        className={triggerClassName}
      >
        {t("drawingSettings.template")}
        <ChevronDown size={15} className="text-ink-faint" />
      </button>
      {open && (
        <div
          className={variant === "plaintext" ? PLAIN_POPOVER : TV_POPOVER}
          style={availableHeight === undefined ? undefined : { maxHeight: availableHeight }}
          onClick={(event) => event.stopPropagation()}
        >
          <button onClick={onSaveTemplate} className={ITEM_CLASS}>
            {t("drawingSettings.saveTemplate")}
          </button>
          {/* TradingView's template menu also offers this; the plain-text dialog never had it. */}
          {variant === "tv" && (
            <button onClick={restoreToolDefaults} className={cn(ITEM_CLASS, "whitespace-nowrap")}>
              {t("drawingSettings.applyDefaults")}
            </button>
          )}
          {familyTemplates.length > 0 && <div className="my-1 h-px bg-terminal-border" />}
          {familyTemplates.map((template) => (
            <div
              key={template.name}
              className="group flex items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-ink hover:bg-terminal-hover"
            >
              <button
                onClick={() => {
                  applyTemplate({ id: drawing.id, template });
                  onOpenChange(false);
                }}
                className="flex flex-1 items-center gap-2 text-left"
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-terminal-border-strong"
                  style={{ background: template.color }}
                />
                <span className="truncate">{template.name}</span>
              </button>
              <button
                title={t("drawingToolbar.deleteTemplate")}
                onClick={() =>
                  deleteTemplate({ name: template.name, family: template.family })
                }
                className="rounded-sm px-1 text-ink-faint opacity-0 hover:text-bear group-hover:opacity-100"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
