"use client";
import { useCallback, useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { desktopWorkspaceAtom, logAtom } from "@/store/uiStore";
import { useChartSnapshotActions } from "@/hooks/useChartSnapshotActions";
import {
  activeLayoutIdAtom,
  createCurrentLayoutAtom,
  layoutsAtom,
  overwriteActiveLayoutAtom,
} from "@/store/layoutStore";
import { userFacingErrorMessage } from "@/services/feedback/errorReporter";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { useI18n } from "@/hooks/useI18n";
import { TopToolbarProfileMenu } from "./TopToolbarProfileMenu";
import { TopToolbarScrollControls } from "./TopToolbarScrollControls";
import { layoutMenuLabel } from "./LayoutPresetGlyph";
import { TopToolbarTrailingControls } from "./TopToolbarTrailingControls";
import { TopToolbarChartControls } from "./TopToolbarChartControls";

const BRAND_SLOT_WIDTH = 52;
const BRAND_GAP = 4;

export function TopToolbar() {
  const { t, language } = useI18n();
  const toolbarScrollRef = useRef<HTMLDivElement>(null);
  const backendSession = useAtomValue(backendSessionAtom);
  const desktopWorkspace = useAtomValue(desktopWorkspaceAtom);
  const doLog = useSetAtom(logAtom);
  const layouts = useAtomValue(layoutsAtom);
  const activeLayoutId = useAtomValue(activeLayoutIdAtom);
  const createCurrentLayout = useSetAtom(createCurrentLayoutAtom);
  const overwriteActiveLayout = useSetAtom(overwriteActiveLayoutAtom);
  const activeLayout = layouts.find((layout) => layout.id === activeLayoutId);
  const hasDefaultLayout = layouts.some((layout) => layout.isDefault);
  const snapshot = useChartSnapshotActions();
  const { requestPrompt, dialog } = usePlatformDialog();

  const runLayoutAction = useCallback(
    async (action: () => Promise<unknown>, success: string) => {
      try {
        await action();
        doLog("info", success);
      } catch (error) {
        doLog("error", `Layout action failed: ${userFacingErrorMessage(error, "request failed")}`);
      }
    },
    [doLog],
  );

  const saveCurrentLayout = useCallback(() => {
    if (!backendSession) {
      doLog("warn", "Cloud layouts are unavailable while the workspace service is offline.");
      return;
    }
    void requestPrompt({
      title: layoutMenuLabel("Save layout", language),
      appearance: "layout-name",
      confirmLabel: t("savedLayout.save"),
      cancelLabel: t("common.cancel"),
      closeLabel: t("common.close"),
      label: layoutMenuLabel("Layout name", language),
      defaultValue: activeLayout?.name ?? layoutMenuLabel("My layout", language),
    }).then((value) => {
      const name = value?.trim();
      if (!name) return;
      void runLayoutAction(
        () => createCurrentLayout({
          name,
          isDefault: !hasDefaultLayout,
        }),
        `Layout saved: ${name}`,
      );
    });
  }, [
    activeLayout?.name,
    backendSession,
    createCurrentLayout,
    doLog,
    hasDefaultLayout,
    language,
    requestPrompt,
    t,
    runLayoutAction,
  ]);

  const downloadSnapshot = snapshot.download;
  const copySnapshot = snapshot.copy;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.key.toLowerCase() !== "s" || !event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (event.altKey && !event.shiftKey) {
        event.preventDefault();
        void downloadSnapshot();
      } else if (event.shiftKey && !event.altKey) {
        event.preventDefault();
        void copySnapshot();
      } else if (!event.altKey && !event.shiftKey && backendSession && activeLayout) {
        event.preventDefault();
        void runLayoutAction(
          overwriteActiveLayout,
          `Layout updated: ${activeLayout.name}`,
        );
      } else if (!event.altKey && !event.shiftKey && backendSession) {
        event.preventDefault();
        saveCurrentLayout();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeLayout,
    backendSession,
    copySnapshot,
    downloadSnapshot,
    overwriteActiveLayout,
    runLayoutAction,
    saveCurrentLayout,
  ]);

  return (
    <div
      data-top-toolbar
      className="relative flex h-[38px] min-w-0 items-center overflow-hidden whitespace-nowrap pr-1"
    >
      <TopToolbarProfileMenu width={BRAND_SLOT_WIDTH} gap={BRAND_GAP} />
      <div
        ref={toolbarScrollRef}
        data-top-toolbar-scroll-viewport
        className="flex h-[38px] min-w-0 flex-1 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
      {/*
        Group rhythm measured from TradingView (evidence/b2-tv-chain.json):
        controls inside a group sit flush (gap 0) and groups are separated by a
        single <hr> with 4px inline margins, which is what produces the observed
        9px gap. The old `gap-1` / `gap-0.5` wrappers added spacing on top of the
        dividers and doubled the real distance.
      */}
      <TopToolbarChartControls />

      {desktopWorkspace === "trade" && (
        <div className="hidden min-w-0 items-center gap-2 text-xs text-ink-faint lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-bull" aria-hidden="true" />
          Common execution workspace · MT5 EA and native venue adapters
        </div>
      )}

      <div className="ml-auto flex h-[38px] shrink-0 items-center">
        <TopToolbarTrailingControls
          saveCurrentLayout={saveCurrentLayout}
          runLayoutAction={runLayoutAction}
        />
      </div>
      </div>
        <TopToolbarScrollControls viewportRef={toolbarScrollRef} leftOffset={BRAND_SLOT_WIDTH + BRAND_GAP} />
      {dialog}
    </div>
  );
}
