"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import {
  DEFAULT_PINE_EDITOR_SETTINGS,
  type PineEditorSettings,
} from "./pineSyntaxModel";

/**
 * TradingView-aligned Pine Editor settings dialog covering the locally
 * supported editor features (syntax highlight, minimap, 80-col ruler, wrap).
 */
export function PineEditorSettingsModal({
  initial,
  onClose,
  onApply,
}: {
  initial: PineEditorSettings;
  onClose: () => void;
  onApply: (next: PineEditorSettings) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<PineEditorSettings>(initial);

  const toggle = (key: keyof PineEditorSettings) => {
    setDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const rows: Array<{ key: keyof PineEditorSettings; label: string }> = [
    { key: "syntaxHighlight", label: t("pine.settings.syntaxHighlight") },
    { key: "minimap", label: t("pine.settings.minimap") },
    { key: "lineGuide", label: t("pine.settings.lineGuide") },
    { key: "wordWrap", label: t("pine.settings.wordWrap") },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
      data-pine-settings-backdrop
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("pine.settings.title")}
        data-pine-settings-dialog
        onClick={(event) => event.stopPropagation()}
        className="flex w-[465px] max-w-[calc(100vw-32px)] min-h-[509px] flex-col rounded-xl border border-terminal-border-strong bg-terminal-panel shadow-2xl"
      >
        <div className="flex h-[62px] shrink-0 items-center justify-between px-6">
          <h3 className="text-[20px] font-semibold text-ink">
            {t("pine.settings.title")}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("pine.settings.cancel")}
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-terminal-hover hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 px-6 py-2">
          <div className="mb-5 text-[12px] font-normal text-ink-faint">
            {t("pine.settings.section")}
          </div>
          <div className="space-y-6">
            {rows.map((row) => (
              <label
                key={row.key}
                className="flex min-h-[28px] cursor-pointer items-center gap-3 text-[14px] text-ink select-none"
              >
                <input
                  type="checkbox"
                  checked={draft[row.key]}
                  onChange={() => toggle(row.key)}
                  data-pine-setting={row.key}
                  className="h-[18px] w-[18px] rounded border-terminal-border-strong accent-ink"
                />
                <span>{row.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-auto flex items-center justify-between px-6 py-5">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_PINE_EDITOR_SETTINGS)}
            className="h-[34px] rounded-lg border border-terminal-border-strong bg-terminal-panel px-4 text-[13px] font-medium text-ink hover:bg-terminal-hover"
          >
            {t("pine.settings.reset")}
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-[34px] rounded-lg border border-terminal-border-strong bg-terminal-panel px-4 text-[13px] font-medium text-ink hover:bg-terminal-hover"
            >
              {t("pine.settings.cancel")}
            </button>
            <button
              type="button"
              data-pine-settings-confirm
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              className="h-[34px] rounded-lg bg-ink px-4 text-[13px] font-medium text-terminal-panel hover:opacity-90"
            >
              {t("pine.settings.confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
