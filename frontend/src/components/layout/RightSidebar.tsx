"use client";

import { useAtomValue, useSetAtom } from "jotai";
import {
  closeRightPanelTabAtom,
  rightPanelTabAtom,
} from "@/store/uiStore";
import { authStatusAtom } from "@/store/authStore";
import { fallbackRightPanelTabForAuth } from "@/services/privateWorkspaceAccess";
import { Watchlist } from "@/components/watchlist/Watchlist";
import { ObjectTreePanel } from "@/components/chart/drawing/objectTree/ObjectTreePanel";
import { PineEditor } from "@/components/pine/PineEditor";
import { CustomDataSourcesPanel } from "./CustomDataSourcesPanel";
import { useI18n } from "@/hooks/useI18n";

/**
 * Right-sidebar surfaces. Each tab is one panel; the compact icon rail
 * (`RightToolRail`) owns tab switching and none of the panels draws its own tab
 * strip any more — matching TradingView's right rail.
 *
 * Pine uses the same registration path as the watchlist/object tree: it is a
 * `RightPanelTab`, selected by the rail and persisted by `uiStore`.
 */
export function RightSidebar() {
  const { t } = useI18n();
  const requestedTab = useAtomValue(rightPanelTabAtom);
  const authStatus = useAtomValue(authStatusAtom);
  const closeTab = useSetAtom(closeRightPanelTabAtom);
  const tab = fallbackRightPanelTabForAuth(requestedTab, authStatus);

  if (tab === "pine") {
    return (
      <section
        className="h-full min-h-0 bg-terminal-panel"
        data-right-panel-tab="pine"
      >
        <PineEditor onClose={() => closeTab("pine")} />
      </section>
    );
  }

  if (tab === "data") {
    return (
      <section
        className="h-full min-h-0 bg-terminal-panel"
        data-right-panel-tab="data"
      >
        <CustomDataSourcesPanel />
      </section>
    );
  }

  const isWatchlist = tab === "watchlist";
  return (
    <section
      className="flex h-full min-h-0 flex-col bg-terminal-panel"
      data-right-panel-tab={tab}
    >
      <h2 className="sr-only">
        {isWatchlist ? t("rightRail.watchlist") : t("rightRail.objectsAndData")}
      </h2>
      <div className="min-h-0 flex-1">
        {isWatchlist ? <Watchlist /> : <ObjectTreePanel />}
      </div>
    </section>
  );
}
