"use client";
import { lazy, Suspense, useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  bottomTabAtom,
  setBottomTabAtom,
  type BottomTab,
} from "@/store/uiStore";
import { authStatusAtom } from "@/store/authStore";
import {
  fallbackBottomTabForAuth,
  visibleBottomPanelTabs,
} from "@/services/privateWorkspaceAccess";
import { cn } from "@/utils/cn";
import { RuntimeLogsView } from "./RuntimeLogsView";
import { BookOpen, ChartNoAxesCombined, ScrollText, type LucideIcon } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";

const AnalyticsPanel = lazy(async () => ({
  default: (await import("@/components/analytics/AnalyticsPanel")).AnalyticsPanel,
}));
const JournalPanel = lazy(async () => ({
  default: (await import("@/components/journal/JournalPanel")).JournalPanel,
}));

// Replay is intentionally absent: TradingView owns Replay from the top toolbar
// and the in-chart control bar, not from this dock. Pine is absent too: it is a
// right-sidebar tab (see RightSidebar), never a bottom-dock surface.
const TABS: { key: BottomTab; icon: LucideIcon }[] = [
  { key: "journal", icon: BookOpen },
  { key: "analytics", icon: ChartNoAxesCombined },
  { key: "logs", icon: ScrollText },
];

/**
 * Keep the desktop dock consistent with the chart toolbar.
 */
export function BottomPanel() {
  const { t } = useI18n();
  const bottomTab = useAtomValue(bottomTabAtom);
  const authStatus = useAtomValue(authStatusAtom);
  const setRawBottomTab = useSetAtom(bottomTabAtom);
  const setBottomTab = useSetAtom(setBottomTabAtom);
  const localizedTabs = TABS.map((tab) => ({
    ...tab,
    label: t(`panel.${tab.key}`),
  }));
  const visibleTabs = visibleBottomPanelTabs(localizedTabs, authStatus);
  const effectiveTab = fallbackBottomTabForAuth(bottomTab, authStatus);

  useEffect(() => {
    if (effectiveTab !== bottomTab) {
      setRawBottomTab(effectiveTab);
    }
  }, [bottomTab, effectiveTab, setRawBottomTab]);

  return (
    <div data-bottom-workspace className="flex h-full flex-col bg-terminal-panel">
      {/* Tab strip */}
      <div className="flex h-[38px] shrink-0 items-center gap-1 border-b border-terminal-border bg-terminal-panel-2 pl-2 pr-[114px]">
        {visibleTabs.map((t) => {
          const Icon = TABS.find((item) => item.key === t.key)?.icon ?? ScrollText;
          return (
          <button
            key={t.key}
            onClick={() => setBottomTab(t.key)}
            aria-current={effectiveTab === t.key ? "page" : undefined}
            className={cn(
              "flex h-7 items-center gap-2 rounded-full px-2.5 text-sm font-normal transition-colors focus-ring",
              effectiveTab === t.key
                ? "bg-ink font-medium text-terminal-panel"
                : "bg-toolbar-hover text-ink hover:bg-toolbar-active",
            )}
          >
            <Icon size={14} />
            {t.label}
          </button>
        )})}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        <Suspense fallback={null}>
          {effectiveTab === "journal" && <JournalPanel />}
          {effectiveTab === "analytics" && <AnalyticsPanel />}
        </Suspense>
        {effectiveTab === "logs" && <RuntimeLogsView />}
      </div>
    </div>
  );
}
