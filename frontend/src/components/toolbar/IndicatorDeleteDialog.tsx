"use client";

import { X } from "lucide-react";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import type { CustomIndicatorScript } from "@/types";
import { cn } from "@/utils/cn";
import { trapFocusWithin } from "@/utils/focusManagement";

export function IndicatorDeleteDialog({
  target,
  onCancel,
  onConfirm,
}: {
  target: CustomIndicatorScript | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const drag = useDraggableDialog();
  if (!target) return null;

  return (
    <div
      className="platform-dialog-overlay fixed inset-0 z-1001 flex items-center justify-center bg-(--scrim) px-4 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={drag.dialogRef}
        style={drag.dialogStyle}
        role="alertdialog"
        aria-modal="true"
        aria-label={t("indicatorMenu.deletePrompt")}
        tabIndex={-1}
        onKeyDown={trapFocusWithin}
        className="platform-dialog w-full max-w-[440px] rounded-2xl border border-terminal-border-strong bg-terminal-raised px-7 pb-6 pt-5 shadow-floating"
      >
        <div
          {...drag.dragHandleProps}
          className={cn(
            "flex items-start justify-between gap-4",
            drag.dragHandleClassName,
          )}
        >
          <h3 className="pt-6 text-[20px] font-semibold leading-none text-ink">
            {t("indicatorMenu.deletePrompt")}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-brand"
            aria-label={t("common.close")}
            title={t("common.close")}
          >
            <X size={24} strokeWidth={1.5} />
          </button>
        </div>
        <p className="mt-5 text-[15px] leading-6 text-ink">
          {t("indicatorMenu.deleteConfirmDesc", { name: target.name })}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink transition-colors hover:bg-terminal-hover"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 rounded-xl bg-bear px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            {t("indicatorMenu.deleteButton")}
          </button>
        </div>
      </div>
    </div>
  );
}
