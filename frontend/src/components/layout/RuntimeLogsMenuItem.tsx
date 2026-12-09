"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { ScrollText } from "lucide-react";
import { desktopWorkspaceAtom, setBottomTabAtom, setDesktopWorkspaceAtom } from "@/store/uiStore";
import { useI18n } from "@/hooks/useI18n";

export function RuntimeLogsMenuItem({ className, close }: { className: string; close: () => void }) {
  const { t } = useI18n();
  const workspace = useAtomValue(desktopWorkspaceAtom);
  const setWorkspace = useSetAtom(setDesktopWorkspaceAtom);
  const setBottomTab = useSetAtom(setBottomTabAtom);
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      onClick={() => {
        if (workspace !== "chart") setWorkspace("chart");
        setBottomTab("logs");
        close();
      }}
    >
      <ScrollText aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.2} />
      {t("panel.openLogs")}
    </button>
  );
}
