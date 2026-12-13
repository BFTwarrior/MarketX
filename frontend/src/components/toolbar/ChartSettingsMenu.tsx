"use client";
import { useAtom } from "jotai";
import { chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";
import { ToolbarButton } from "./ToolbarButton";
import { useI18n } from "@/hooks/useI18n";

/** TradingView-style chart settings: grid, theme, reset view. */
export function ChartSettingsMenu() {
  const [open, setChartSettingsOpen] = useAtom(chartSettingsDialogOpenAtom);
  const { t } = useI18n();

  return (
    <ToolbarButton
      size="icon"
      active={open}
      aria-expanded={open}
      aria-haspopup="dialog"
      data-toolbar-control="settings"
      aria-label={t("toolbar.settings")}
      onClick={() => setChartSettingsOpen(true)}
      title={t("toolbar.settings")}
    >
      <ToolbarReferenceIcon name="settings" size={28} />
    </ToolbarButton>
  );
}
