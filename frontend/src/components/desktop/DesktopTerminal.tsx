"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { TerminalLayout } from "@/components/layout/TerminalLayout";
import { TopToolbar } from "@/components/toolbar/TopToolbar";
import { DrawingToolbar } from "@/components/toolbar/DrawingToolbar";
import { ChartLayoutWorkspace } from "@/components/chart/ChartLayoutWorkspace";
import { ChartPerformanceProfiler } from "@/components/chart/ChartPerformanceProfiler";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { RightToolRail } from "@/components/layout/RightToolRail";
import { BottomPanel } from "@/components/layout/BottomPanel";
import {
  desktopWorkspaceAtom,
  desktopDrawingPanelVisibleAtom,
  syncDesktopWorkspaceFromLocationAtom,
} from "@/store/uiStore";

const TradeWorkspace = lazy(async () => ({
  default: (await import("@/components/trade/TradeWorkspace")).TradeWorkspace,
}));

/**
 * Desktop-only presentation root. Domain stores and chart services remain
 * shared, while every piece of terminal chrome lives behind this lazy chunk.
 */
export function DesktopTerminal() {
  const workspace = useAtomValue(desktopWorkspaceAtom);
  const drawingPanelVisible = useAtomValue(desktopDrawingPanelVisibleAtom);
  const syncWorkspace = useSetAtom(syncDesktopWorkspaceFromLocationAtom);
  // The trading workspace stays mounted once opened so switching back and forth
  // is a cross-fade instead of a teardown/rebuild of the whole page.
  const [tradeMounted, setTradeMounted] = useState(workspace === "trade");

  useEffect(() => {
    const sync = () => syncWorkspace(window.location.search);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [syncWorkspace]);

  useEffect(() => {
    if (workspace === "trade") setTradeMounted(true);
  }, [workspace]);

  return (
    <div className="desktop-terminal relative" data-platform="desktop">
      <TerminalLayout
        toolbar={<TopToolbar />}
        leftRail={drawingPanelVisible ? <DrawingToolbar /> : null}
        chart={
          <div className="flex h-full min-h-0 flex-col">
            <div id="chart-panel" className="min-h-0 flex-1">
              <ChartPerformanceProfiler>
                <ChartLayoutWorkspace />
              </ChartPerformanceProfiler>
            </div>
          </div>
        }
        rightPanel={<RightSidebar />}
        rightRail={<RightToolRail />}
        bottom={<BottomPanel />}
      />
      {tradeMounted && (
        <div
          className={`absolute inset-x-0 bottom-0 top-10 z-40 overflow-clip bg-terminal-bg transition-[opacity,transform] duration-200 ease-out ${
            workspace === "trade"
              ? "translate-y-0 opacity-100"
              : "pointer-events-none translate-y-2 opacity-0"
          }`}
          aria-hidden={workspace !== "trade"}
          data-testid="trade-workspace-layer"
        >
          <Suspense fallback={null}>
            <TradeWorkspace />
          </Suspense>
        </div>
      )}
    </div>
  );
}
