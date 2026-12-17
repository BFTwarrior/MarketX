"use client";

import { deleteIndicatorTemplate, saveIndicatorTemplate } from "@/services/indicatorQuickStore";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";
import { ToolbarButton } from "./ToolbarButton";
import { IndicatorQuickDropdown } from "./IndicatorQuickDropdown";
import { useIndicatorBrowser } from "./useIndicatorBrowser";
import { lazy, Suspense } from "react";

const IndicatorBrowserDialog = lazy(async () => ({
  default: (await import("./IndicatorBrowserDialog")).IndicatorBrowserDialog,
}));

export function IndicatorMenu() {
  const browser = useIndicatorBrowser();
  const {
    groupRef, triggerRef, open, quickOpen, t, language, setQuickOpen, setToolbarOpen,
    favoriteDefinitions, favoriteScriptRows, templates, activeIndicators, addCatalogDefinition,
    addCustomIndicator, toggleCatalogFavorite, togglePineFavorite, applyIndicatorTemplate, setTemplates,
  } = browser;

  return (
    <>
      <div
        ref={groupRef}
        className="flex h-[38px] shrink-0 items-center"
        data-toolbar-control="indicators-group"
      >
        <ToolbarButton
          data-toolbar-control="indicators"
          ref={triggerRef}
          size="text"
          active={open}
          aria-label={t("drawing.indicators")}
          title={t("indicatorMenu.title")}
          tooltipSuppressed={open || quickOpen}
          onClick={() => {
            setQuickOpen(false);
            setToolbarOpen(true);
          }}
          className="justify-start gap-1 pl-[5px] pr-[10px] text-sm font-normal"
        >
          <ToolbarReferenceIcon name="indicators" size={28} />
          <span className={language.startsWith("zh") ? "translate-y-px" : undefined}>
            {t("drawing.indicators")}
          </span>
        </ToolbarButton>
        <ToolbarButton
          size="plain"
          active={quickOpen}
          data-toolbar-control="indicators-caret"
          aria-label={t("indicatorMenu.quickTabIndicators")}
          aria-expanded={quickOpen}
          title={t("indicatorMenu.quickTabIndicators")}
          tooltipSuppressed={open || quickOpen}
          onClick={() => setQuickOpen((previous) => !previous)}
          className="w-6"
        >
          <span className="top-toolbar-caret-hover">
            <svg
              data-indicator-menu-caret=""
              aria-hidden="true"
              width="8"
              height="4"
              viewBox="0 0 16 8"
              fill="currentColor"
              className="shrink-0 top-toolbar-caret-icon"
            >
              <path d="M0 1.475l7.396 6.04.596.485.593-.49L16 1.39 14.807 0 7.393 6.122 8.58 6.12 1.186.08z" />
            </svg>
          </span>
        </ToolbarButton>
      </div>

      <IndicatorQuickDropdown
        open={quickOpen && !open}
        anchorRef={groupRef}
        onClose={() => setQuickOpen(false)}
        favoriteDefinitions={favoriteDefinitions}
        favoriteScripts={favoriteScriptRows}
        templates={templates}
        hasActiveIndicators={activeIndicators.length > 0}
        onAddDefinition={(def) => addCatalogDefinition(def)}
        onAddScript={(script) => void addCustomIndicator(script)}
        onRemoveFavoriteType={toggleCatalogFavorite}
        onRemoveFavoriteScript={togglePineFavorite}
        onApplyTemplate={(template) => applyIndicatorTemplate(template.indicators)}
        onSaveTemplate={(name) =>
          setTemplates(saveIndicatorTemplate(name, activeIndicators))
        }
        onDeleteTemplate={(id) => setTemplates(deleteIndicatorTemplate(id))}
      />

      {open && typeof document !== "undefined" && (
        <Suspense fallback={null}>
          <IndicatorBrowserDialog browser={browser} />
        </Suspense>
      )}
    </>
  );
}
