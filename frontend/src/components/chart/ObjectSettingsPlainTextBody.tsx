"use client";

/**
 * The plain-text dialog's Text tab: colour, size, bold/italic, the text area and
 * its background / border / wrap / alignment controls.
 *
 * This page used to be inlined in ObjectSettingsDialog's plain-text branch. It
 * reads everything from the settings model - including the popover state, which
 * the model exposes as `ui.pop` / `ui.setPop` - so it takes a single prop, the
 * same contract as the other tab bodies in this directory.
 *
 * Two functions instead of one: on its own the page is ~180 lines of markup and
 * would exceed the 150-line function budget. The split is by region (the style
 * row above the text area, then the text area and its decorations), not by
 * feature: both halves are always rendered together.
 */
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { CheckBox, ColorPopover, Select, Swatch } from "./drawing/settings/DrawingSettingsFields";
import { FONT_SIZES, H_ALIGN, V_ALIGN } from "./objectSettingsModel";
import type { ObjectSettingsModel } from "./useObjectSettingsModel";

export function ObjectSettingsPlainTextBody({ model }: { model: ObjectSettingsModel }) {
  return (
    <>
      <PlainTextStyleRow model={model} />
      <PlainTextEditor model={model} />
    </>
  );
}

/** Colour, size and emphasis - the row above the text area. */
function PlainTextStyleRow({ model }: { model: ObjectSettingsModel }) {
  const { t } = useI18n();
  const { drawing, patch, ui } = model;
  const { pop, setPop } = ui;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="relative">
        <Swatch
          color={drawing.textColor ?? drawing.color}
          onClick={() =>
            setPop(pop === "text-c" ? null : "text-c")
          }
        />
        {pop === "text-c" && (
          <ColorPopover
            value={drawing.textColor ?? drawing.color}
            onPick={(c) =>
              c && patch({ textColor: c, color: c })
            }
            onClose={() => setPop(null)}
          />
        )}
      </div>
      <Select
        value={drawing.fontSize ?? 13}
        options={FONT_SIZES.map((s) => ({
          value: s,
          label: String(s),
        }))}
        onChange={(v) => patch({ fontSize: v })}
      />
  <button
    type="button"
    aria-label={t("drawingSettings.bold")}
    aria-pressed={!!drawing.bold}
    onClick={() => patch({ bold: !drawing.bold })}
    className={cn(
          "flex h-[34px] w-[34px] items-center justify-center rounded-md border text-[15px] font-semibold transition-colors",
          drawing.bold
            ? "border-terminal-border-strong bg-terminal-hover text-ink"
            : "border-terminal-border-strong text-ink hover:border-brand",
        )}
      >
        B
      </button>
  <button
    type="button"
    aria-label={t("drawingSettings.italic")}
    aria-pressed={!!drawing.italic}
    onClick={() => patch({ italic: !drawing.italic })}
    className={cn(
          "flex h-[34px] w-[34px] items-center justify-center rounded-md border font-serif text-[16px] italic transition-colors",
          drawing.italic
            ? "border-terminal-border-strong bg-terminal-hover text-ink"
            : "border-terminal-border-strong text-ink hover:border-brand",
        )}
      >
        I
      </button>
    </div>
  );
}

/** The text area and the box decorations under it. */
function PlainTextEditor({ model }: { model: ObjectSettingsModel }) {
  const { drawing, patch, ui } = model;
  const { pop, setPop } = ui;

  return (
    <>
      <textarea
        value={drawing.text ?? ""}
        onChange={(e) => patch({ text: e.target.value })}
        rows={8}
        className="mb-4 h-[176px] w-full resize-none rounded-xl border border-terminal-border-strong bg-terminal-panel px-3 py-2.5 text-[13px] text-ink outline-hidden placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/15"
      />

      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <CheckBox
            checked={!!drawing.textBackground}
            onChange={(v) => patch({ textBackground: v })}
          />
          <span className="min-w-[82px] text-[14px] font-medium text-ink-muted">
            Background
          </span>
          <div
            className={cn(
              "relative",
              !drawing.textBackground && "opacity-45",
            )}
          >
            <Swatch
              color={
                drawing.textBackgroundColor ??
                "rgba(54,58,69,0.85)"
              }
              onClick={() =>
                setPop(pop === "text-bg" ? null : "text-bg")
              }
            />
            {pop === "text-bg" && (
              <ColorPopover
                value={
                  drawing.textBackgroundColor ?? "#363a45"
                }
                onPick={(c) =>
                  c &&
                  patch({
                    textBackground: true,
                    textBackgroundColor: c,
                  })
                }
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <CheckBox
            checked={!!drawing.textBorder}
            onChange={(v) => patch({ textBorder: v })}
          />
          <span className="min-w-[82px] text-[14px] font-medium text-ink-muted">
            Border
          </span>
          <div
            className={cn(
              "relative",
              !drawing.textBorder && "opacity-45",
            )}
          >
            <Swatch
              color={drawing.textBorderColor ?? "#a64650"}
              onClick={() =>
                setPop(pop === "text-border" ? null : "text-border")
              }
            />
            {pop === "text-border" && (
              <ColorPopover
                value={drawing.textBorderColor ?? "#a64650"}
                onPick={(c) =>
                  c &&
                  patch({
                    textBorder: true,
                    textBorderColor: c,
                  })
                }
                onClose={() => setPop(null)}
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <CheckBox
            checked={!!drawing.textWrap}
            onChange={(v) => patch({ textWrap: v })}
          />
          <span className="text-[14px] font-medium text-ink-muted">
            Text wrap
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-terminal-border pt-4">
          {drawing.tool === "text" && (
            <>
              <span className="min-w-full text-xs text-ink-faint sm:min-w-0">
                Text alignment
              </span>
              <Select
                value={drawing.textVAlign ?? "top"}
                options={V_ALIGN}
                onChange={(v) => patch({ textVAlign: v })}
              />
              <Select
                value={drawing.textHAlign ?? "left"}
                options={H_ALIGN}
                onChange={(v) => patch({ textHAlign: v })}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}
