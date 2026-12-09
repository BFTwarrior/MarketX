"use client";

import { Bold, Italic } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { ColorPopover, Select, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { TvSelect } from "./drawingSettingsControls";
import { FONT_SIZES, H_ALIGN, V_ALIGN } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

/**
 * Text tab of the object-settings dialog.
 *
 * The dialog shows two different text editors under one tab: the trendline
 * variant mirrors TradingView's 50px-row layout, every other tool gets the
 * compact field stack. Which one renders is decided here and only here, so a
 * call site never has to know it.
 *
 * Extracted from `ObjectSettingsDialog.tsx` (its L947-1121 block). Both bodies
 * stay in this file on purpose: they are two variants of one tab, not two tabs,
 * and splitting them into separate files would make the call site choose. The
 * shell and each body stay under the 150-line function budget.
 */
export function ObjectSettingsTextPanel({ model }: { model: ObjectSettingsModel }) {
  return model.drawing.tool === "trendline" ? (
    <TrendlineTextBody model={model} />
  ) : (
    <PlainTextBody model={model} />
  );
}

function TrendlineTextBody({ model }: { model: ObjectSettingsModel }) {
  const { drawing, patch, ui } = model;
  const { pop, setPop } = ui;
  const { t } = useI18n();

  return (
    <div data-coordinate-variant="trendline">
      <div className="flex h-[50px] items-center gap-2">
        <div className="relative">
          <button
            type="button"
            aria-label={t("drawingSettings.textColorAria")}
            onClick={() => setPop(pop === "text-c" ? null : "text-c")}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-[6px] border-0 bg-transparent p-0"
          >
            <span
              className="block h-[24px] w-[24px] rounded-[3px]"
              style={{ background: drawing.textColor ?? drawing.color }}
            />
          </button>
          {pop === "text-c" && (
            <ColorPopover
              value={drawing.textColor ?? drawing.color}
              onPick={(c) => c && patch({ textColor: c })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
        <TvSelect
          width={100}
          value={String(drawing.fontSize ?? 14)}
          options={FONT_SIZES.map((s) => ({ value: String(s), label: String(s) }))}
          onSelect={(v) => patch({ fontSize: Number(v) })}
          label={t("drawingSettings.fontSize")}
        />
        <button
          type="button"
          aria-label={t("drawingSettings.bold")}
          aria-pressed={!!drawing.bold}
          onClick={() => patch({ bold: !drawing.bold })}
          className={cn(
            "flex h-[34px] w-[34px] items-center justify-center rounded-[6px] border-0 bg-transparent text-ink transition-colors hover:bg-[rgb(235,235,235)]",
            drawing.bold && "bg-[rgb(235,235,235)]",
          )}
        >
          <Bold size={16} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          aria-label={t("drawingSettings.italic")}
          aria-pressed={!!drawing.italic}
          onClick={() => patch({ italic: !drawing.italic })}
          className={cn(
            "flex h-[34px] w-[34px] items-center justify-center rounded-[6px] border-0 bg-transparent text-ink transition-colors hover:bg-[rgb(235,235,235)]",
            drawing.italic && "bg-[rgb(235,235,235)]",
          )}
        >
          <Italic size={16} strokeWidth={2.2} />
        </button>
      </div>
      <div className="flex h-[116px] items-center">
        <div className="h-[100px] w-full rounded-[8px] border border-[rgb(235,235,235)] p-[2px]">
          <textarea
            value={drawing.text ?? ""}
            onChange={(e) => patch({ text: e.target.value })}
            placeholder={t("drawing.addText")}
            className="h-[94px] w-full resize-none border-0 bg-transparent px-[10px] py-[8px] text-[14px] text-ink outline-hidden placeholder:text-ink-faint"
          />
        </div>
      </div>
      <div className="flex h-[50px] items-center">
        <span className="w-[76px] shrink-0 text-[14px] font-normal text-ink">
          {t("drawingSettings.textAlign")}
        </span>
        <div className="flex items-center gap-2">
          <TvSelect
            width={100}
            value={drawing.textVAlign ?? "top"}
            options={[
              { value: "top", label: t("drawingSettings.align.top") },
              { value: "middle", label: t("drawingSettings.align.middle") },
              { value: "bottom", label: t("drawingSettings.align.bottom") },
            ]}
            onSelect={(v) => patch({ textVAlign: v })}
            label={t("drawingSettings.textVAlign")}
          />
          <TvSelect
            width={100}
            value={drawing.textHAlign ?? "center"}
            options={[
              { value: "left", label: t("drawingSettings.align.left") },
              { value: "center", label: t("drawingSettings.align.center") },
              { value: "right", label: t("drawingSettings.align.right") },
            ]}
            onSelect={(v) => patch({ textHAlign: v })}
            label={t("drawingSettings.textHAlign")}
          />
        </div>
      </div>
      <div className="h-[32px]" aria-hidden />
    </div>
  );
}

function PlainTextBody({ model }: { model: ObjectSettingsModel }) {
  const { drawing, isShape, patch, ui } = model;
  const { pop, setPop } = ui;
  const { t } = useI18n();

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Swatch
            color={drawing.textColor ?? drawing.color}
            onClick={() => setPop(pop === "text-c" ? null : "text-c")}
          />
          {pop === "text-c" && (
            <ColorPopover
              value={drawing.textColor ?? drawing.color}
              onPick={(c) => c && patch({ textColor: c })}
              onClose={() => setPop(null)}
            />
          )}
        </div>
        <Select
          value={drawing.fontSize ?? (drawing.tool === "callout" ? 13 : isShape ? 14 : 13)}
          options={FONT_SIZES.map((s) => ({ value: s, label: String(s) }))}
          onChange={(v) => patch({ fontSize: v })}
        />
        <button
          type="button"
          aria-label={t("drawingSettings.bold")}
          aria-pressed={!!drawing.bold}
          onClick={() => patch({ bold: !drawing.bold })}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-sm border transition-colors",
            drawing.bold
              ? "border-terminal-border-strong bg-terminal-hover text-ink"
              : "border-terminal-border-strong text-ink hover:border-brand hover:bg-terminal-hover",
          )}
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          aria-label={t("drawingSettings.italic")}
          aria-pressed={!!drawing.italic}
          onClick={() => patch({ italic: !drawing.italic })}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-sm border transition-colors",
            drawing.italic
              ? "border-terminal-border-strong bg-terminal-hover text-ink"
              : "border-terminal-border-strong text-ink hover:border-brand hover:bg-terminal-hover",
          )}
        >
          <Italic size={14} />
        </button>
      </div>
      <textarea
        value={drawing.text ?? ""}
        onChange={(e) => patch({ text: e.target.value })}
        placeholder={t("drawing.addText")}
        rows={isShape ? 4 : 3}
        className="w-full resize-none rounded-xl border border-terminal-border-strong bg-terminal-panel px-3 py-2.5 text-[13px] text-ink outline-hidden placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/15"
      />
      {isShape && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="min-w-full text-xs text-ink-faint sm:min-w-0">Text alignment</span>
          <Select
            value={drawing.textVAlign ?? (isShape ? "middle" : "top")}
            options={V_ALIGN}
            onChange={(v) => patch({ textVAlign: v })}
          />
          <Select
            value={drawing.textHAlign ?? "center"}
            options={H_ALIGN}
            onChange={(v) => patch({ textHAlign: v })}
          />
        </div>
      )}
    </>
  );
}
