"use client";

import {
  EmptyState, SmcIndicatorList, IndicatorListHeader, CatalogIndicatorRow, ScriptRow,
  SectionTab, StoreRow,
} from "./indicatorMenuRows";
import { type IndicatorBrowser } from "./useIndicatorBrowser";

function IndicatorResults({ browser }: { browser: IndicatorBrowser }) {
  const {
    tab, smcSettings, toggleSmc, query, filteredCatalog, favoriteTypes, toggleCatalogFavorite,
    addCatalogIndicator, catalogLoading, catalogError, t, storeLoading, storeError, storeRows,
    canShowFavorites, addPublicScript, filteredFavoriteDefinitions, filteredScripts,
    addCustomIndicator, togglePineFavorite, openScriptSource, setDeleteTarget,
  } = browser;
  if (tab === "smc") {
    return <SmcIndicatorList settings={smcSettings} onToggle={toggleSmc} query={query} />;
  }
  if (tab === "technicals") {
    return (
      <>
        {filteredCatalog.map((item) => (
          <CatalogIndicatorRow
            key={`catalog:${item.type}`}
            item={item}
            favorite={favoriteTypes.includes(item.type)}
            onToggleFavorite={() => toggleCatalogFavorite(item.type)}
            onAdd={() => addCatalogIndicator(item)}
          />
        ))}
        {catalogLoading && <EmptyState>{t("indicatorMenu.loadingCatalog")}</EmptyState>}
        {!catalogLoading && catalogError && <EmptyState>{catalogError}</EmptyState>}
        {!catalogLoading && !catalogError && filteredCatalog.length === 0 && (
          <EmptyState>{t("indicatorMenu.empty")}</EmptyState>
        )}
      </>
    );
  }
  if (tab === "featured") {
    return (
      <>
        {storeLoading && <EmptyState>{t("indicatorMenu.loading")}</EmptyState>}
        {!storeLoading && storeError && <EmptyState>{storeError}</EmptyState>}
        {!storeLoading && !storeError && storeRows.map((item) => (
          <StoreRow
            key={`store:${item.id}`}
            item={item}
            showFavoriteMarker={canShowFavorites}
            onAdd={() => void addPublicScript(item)}
          />
        ))}
        {!storeLoading && !storeError && storeRows.length === 0 && (
          <EmptyState>{t("indicatorMenu.featuredEmpty")}</EmptyState>
        )}
      </>
    );
  }
  const favorites = tab === "favorites";
  const showDefinitions = favorites && filteredFavoriteDefinitions.length > 0;
  return (
    <>
      {showDefinitions && filteredFavoriteDefinitions.map((item) => (
        <CatalogIndicatorRow
          key={`fav-catalog:${item.type}`}
          item={item}
          favorite
          onToggleFavorite={() => toggleCatalogFavorite(item.type)}
          onAdd={() => addCatalogIndicator(item)}
        />
      ))}
      {filteredScripts.map((script) => (
        <ScriptRow
          key={`script:${script.id}`}
          script={script}
          onAdd={() => addCustomIndicator(script)}
          onFavorite={() => togglePineFavorite(script.id)}
          onSource={() => openScriptSource(script)}
          onDelete={() => setDeleteTarget(script)}
        />
      ))}
      {!showDefinitions && filteredScripts.length === 0 && (
        <EmptyState>
          {favorites ? t("indicatorMenu.emptyFavorites") : t("indicatorMenu.emptyScripts")}
        </EmptyState>
      )}
    </>
  );
}

export function IndicatorSections({ browser }: { browser: IndicatorBrowser }) {
  const { t, tab, section, setSection } = browser;
  const sectionTabs: { key: IndicatorBrowser["section"]; label: string }[] = [
    { key: "indicators", label: t("drawing.indicators") },
    { key: "strategies", label: t("indicatorMenu.tabStrategies") },
    { key: "overview", label: t("indicatorMenu.tabOverview") },
    { key: "patterns", label: t("indicatorMenu.tabPatterns") },
    { key: "options", label: t("indicatorMenu.tabOptions") },
  ];

  const showScriptColumns = tab === "featured";
  return (
    <section className="flex min-h-0 min-w-0 flex-col">
      <div
        className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto pl-[34px]"
        role="tablist"
        aria-label={t("indicatorMenu.title")}
      >
        {sectionTabs.map((item) => (
          <SectionTab
            key={item.key}
            active={section === item.key}
            label={item.label}
            onClick={() => setSection(item.key)}
          />
        ))}
      </div>

      {section === "indicators" && (
        <>
          <IndicatorListHeader
            author={showScriptColumns}
            boosts={showScriptColumns}
          />
          <div
            className="min-h-0 flex-1 overflow-auto pr-1"
            data-indicator-list=""
          >
            <IndicatorResults browser={browser} />
          </div>
        </>
      )}

      {section === "overview" && (
        <div className="pt-1">
          <p className="px-1 text-sm leading-6 text-ink-muted">
            {t("indicatorMenu.overviewBody")}
          </p>
        </div>
      )}

      {section !== "indicators" && section !== "overview" && (
        <div className="pt-1">
          <EmptyState>{t("indicatorMenu.tabUnavailable")}</EmptyState>
        </div>
      )}
    </section>
  );
}
