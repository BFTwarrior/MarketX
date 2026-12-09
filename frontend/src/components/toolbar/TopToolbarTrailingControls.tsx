"use client";

import { useRef } from "react";
import { Copy, Download } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useChartSnapshotActions } from "@/hooks/useChartSnapshotActions";
import { useI18n } from "@/hooks/useI18n";
import {
  desktopWorkspaceAtom,
  fullscreenAtom,
  setDesktopWorkspaceAtom,
  setFullscreenAtom,
} from "@/store/uiStore";
import { TradeEntryPanel } from "@/components/trade/TradeEntryPanel";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { ChartSettingsMenu } from "./ChartSettingsMenu";
import { SavedLayoutToolbarMenu } from "./SavedLayoutToolbarMenu";
import { layoutMenuLabel } from "./LayoutPresetGlyph";
import { ToolbarButton, ToolbarDivider } from "./ToolbarButton";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";
import {
  TopToolbarLayoutMenu,
  type LayoutMenuActionRunner,
} from "./TopToolbarLayoutMenu";

export function TopToolbarTrailingControls({
  runLayoutAction,
  saveCurrentLayout,
}: {
  runLayoutAction: LayoutMenuActionRunner;
  saveCurrentLayout: () => void;
}) {
  const { language, t } = useI18n();
  const desktopWorkspace = useAtomValue(desktopWorkspaceAtom);
  const fullscreen = useAtomValue(fullscreenAtom);
  const setDesktopWorkspace = useSetAtom(setDesktopWorkspaceAtom);
  const setFullscreen = useSetAtom(setFullscreenAtom);
  const snapshot = useChartSnapshotActions();
  const tradeEntryRef = useRef<HTMLDialogElement>(null);
  const nextWorkspace = desktopWorkspace === "chart" ? "trade" : "chart";

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
      setFullscreen(true);
    } else {
      void document.exitFullscreen?.();
      setFullscreen(false);
    }
  };

  return (
    <div className="ml-auto flex h-[38px] shrink-0 items-center">
      {desktopWorkspace === "chart" && (
        <>
          <TopToolbarLayoutMenu
            saveCurrentLayout={saveCurrentLayout}
            runLayoutAction={runLayoutAction}
          />
          <SavedLayoutToolbarMenu saveCloudAs={saveCurrentLayout} runCloudAction={runLayoutAction} />
          <ToolbarDivider />
          <ChartSettingsMenu />
          <ToolbarButton
            size="icon"
            data-toolbar-control="fullscreen"
            aria-label={fullscreen ? t("toolbar.fullscreen.exit") : t("toolbar.fullscreen.enter")}
            title={fullscreen ? t("toolbar.fullscreen.exit") : t("toolbar.fullscreen.enter")}
            onClick={toggleFullscreen}
          >
            <ToolbarReferenceIcon name="fullscreen" size={28} />
          </ToolbarButton>
          <Dropdown
            align="right"
            width={238}
            trigger={(open) => (
              <ToolbarButton
                size="icon"
                active={open}
                data-toolbar-control="snapshot"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={t("toolbar.snapshot")}
                title={t("toolbar.snapshot")}
              >
                <ToolbarReferenceIcon name="snapshot" size={28} />
              </ToolbarButton>
            )}
          >
            {(close) => (
              <div className="py-1">
                <div className="px-3 pb-1 pt-1 text-xs font-semibold text-ink-muted">
                  {t("toolbar.snapshot")}
                </div>
                <MenuItem
                  onClick={() => {
                    close();
                    void snapshot.download();
                  }}
                  className="h-8 text-[12px] font-semibold"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <Download size={15} />
                    <span className="truncate">{layoutMenuLabel("Download image", language)}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-ink-faint">Ctrl + Alt + S</span>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    close();
                    void snapshot.copy();
                  }}
                  className="h-8 text-[12px] font-semibold"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <Copy size={15} />
                    <span className="truncate">{layoutMenuLabel("Copy image", language)}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-ink-faint">Ctrl + Shift + S</span>
                </MenuItem>
              </div>
            )}
          </Dropdown>
        </>
      )}
      <ToolbarDivider />
      <button
        type="button"
        data-testid={`workspace-${nextWorkspace}`}
        aria-haspopup={nextWorkspace === "trade" ? "dialog" : undefined}
        onClick={() => {
          if (nextWorkspace === "trade") tradeEntryRef.current?.showModal();
          else setDesktopWorkspace("chart");
        }}
        className="mr-2 inline-flex h-7 min-w-[52px] shrink-0 items-center justify-center rounded-full border border-toolbar-divider bg-transparent px-[11px] text-sm leading-[18px] font-normal text-toolbar-ink transition-colors hover:bg-toolbar-hover active:bg-toolbar-active focus-ring"
      >
        {t(`workspace.${nextWorkspace}`)}
      </button>
      {desktopWorkspace === "chart" && <TradeEntryPanel dialogRef={tradeEntryRef} />}
    </div>
  );
}
