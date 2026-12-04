"use client";

import { ContinuousCopierPanel } from "@/components/trade/ContinuousCopierPanel";
import { CopierGuidePanel } from "@/components/trade/CopierGuidePanel";
import { useI18n } from "@/hooks/useI18n";
import { useRef, useState } from "react";
import { OneShotCopyRoutingPanel } from "./OneShotCopyRoutingPanel";
import styles from "./CopyRoutingPanel.module.css";

export function CopyRoutingPanel() {
  const { t } = useI18n();
  const [mode, setMode] = useState<"continuous" | "oneShot" | "guide">(
    "continuous",
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs = [
    { id: "continuous" as const, label: t("copier.mode.continuous") },
    { id: "oneShot" as const, label: t("copier.mode.oneShot") },
    { id: "guide" as const, label: t("copier.mode.guide") },
  ];

  const selectAdjacentTab = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex == null) return;
    event.preventDefault();
    const next = tabs[nextIndex]!;
    setMode(next.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const openModeFromGuide = (nextMode: "continuous" | "oneShot") => {
    const nextIndex = tabs.findIndex((tab) => tab.id === nextMode);
    setMode(nextMode);
    requestAnimationFrame(() => tabRefs.current[nextIndex]?.focus());
  };

  return (
    <div className={styles.copier}>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label={t("copier.mode.aria")}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={`copier-tab-${tab.id}`}
            type="button"
            role="tab"
            tabIndex={mode === tab.id ? 0 : -1}
            aria-selected={mode === tab.id}
            aria-controls={`copier-panel-${tab.id}`}
            onClick={() => setMode(tab.id)}
            onKeyDown={(event) => selectAdjacentTab(event, index)}
            className={styles.tab}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        id={`copier-panel-${mode}`}
        role="tabpanel"
        aria-labelledby={`copier-tab-${mode}`}
        tabIndex={0}
        className={`${styles.panel} ${styles[mode]}`}
      >
        {mode === "continuous" ? (
          <ContinuousCopierPanel />
        ) : mode === "oneShot" ? (
          <OneShotCopyRoutingPanel />
        ) : (
          <CopierGuidePanel onOpenMode={openModeFromGuide} />
        )}
      </div>
    </div>
  );
}

