"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Boxes,
  ChartNoAxesCombined,
  Search,
  Sparkles,
  Star,
  UserRound,
  X,
} from "lucide-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { indicatorBrowserOpenAtom } from "@/store/chartContextUiStore";
import { authStatusAtom } from "@/store/authStore";
import { smcSettingsAtom, toggleSmcAtom } from "@/store/smcStore";
import {
  activeIndicatorsAtom,
  addCustomIndicatorFromScriptAtom,
  addCustomIndicatorFromSourceAtom,
  addIndicatorAtom,
  applyIndicatorTemplateAtom,
  deletePineScriptAtom,
  loadPineScriptAtom,
  pineScriptsAtom,
  togglePineFavoriteAtom,
} from "@/store/chartStore";
import { showRightPanelTabAtom } from "@/store/uiStore";
import {
  listIndicatorStore,
  type PublicIndicatorScript,
} from "@/services/api/resources/pineScriptsApi";
import { publicIndicatorScriptId } from "@/services/indicatorStoreModel";
import {
  deleteIndicatorTemplate,
  loadFavoriteIndicatorTypes,
  loadSavedIndicatorTemplates,
  saveIndicatorTemplate,
  toggleFavoriteIndicatorType,
  type SavedIndicatorTemplate,
} from "@/services/indicatorQuickStore";
import {
  canShowUserFavoriteControls,
  canUsePrivatePineWorkspace,
  type IndicatorBrowserTab,
} from "@/services/privateWorkspaceAccess";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import type { CustomIndicatorScript } from "@/types";
import { loadIndicatorCatalog } from "@/services/indicatorDefinitions";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import {
  indicatorDisplayDescription,
  indicatorDisplayName,
  type AppLanguage,
} from "@/i18n/localization";
import { cn } from "@/utils/cn";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";
import { ToolbarButton } from "./ToolbarButton";
import { trapFocusWithin } from "@/utils/focusManagement";
import { IndicatorDeleteDialog } from "./IndicatorDeleteDialog";
import { IndicatorQuickDropdown } from "./IndicatorQuickDropdown";
import {
  EmptyState,
  SmcIndicatorList,
  IndicatorListHeader,
  CatalogIndicatorRow,
  ScriptRow,
  SectionTab,
  SidebarButton,
  SidebarGroup,
  StoreRow,
  TvPineMiniIcon,
} from "./indicatorMenuRows";

type IndicatorSection =
  | "indicators"
  | "strategies"
  | "overview"
  | "patterns"
  | "options";

function scriptMatches(script: CustomIndicatorScript, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [script.name, script.sourceCode].some((value) =>
    value.toLowerCase().includes(q),
  );
}

function catalogIndicatorMatches(
  item: IndicatorRuntimeDefinition,
  query: string,
  language?: AppLanguage,
) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const localized = language
    ? `${indicatorDisplayName(language, item.type, item.name)} ${indicatorDisplayDescription(language, item.type, item.description)}`
    : "";
  return `${item.name} ${item.shortTitle ?? ""} ${item.description ?? ""} ${item.type} ${localized}`.toLowerCase().includes(q);
}

export function IndicatorMenu() {
  const [toolbarOpen, setToolbarOpen] = useAtom(indicatorBrowserOpenAtom);
  const [quickOpen, setQuickOpen] = useState(false);
  const open = toolbarOpen;
  const [section, setSection] = useState<IndicatorSection>("indicators");
  const [tab, setTab] = useState<IndicatorBrowserTab>("technicals");
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] =
    useState<CustomIndicatorScript | null>(null);
  const [storeRows, setStoreRows] = useState<PublicIndicatorScript[]>([]);
  const [catalog, setCatalog] = useState<IndicatorRuntimeDefinition[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [favoriteTypes, setFavoriteTypes] = useState<string[]>(() =>
    loadFavoriteIndicatorTypes(),
  );
  const [templates, setTemplates] = useState<SavedIndicatorTemplate[]>(() =>
    loadSavedIndicatorTemplates(),
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const storeRequestRef = useRef(0);
  const indicatorDialogDrag = useDraggableDialog();

  const authStatus = useAtomValue(authStatusAtom);
  const activeIndicators = useAtomValue(activeIndicatorsAtom);
  const scripts = useAtomValue(pineScriptsAtom);
  const addCustomIndicator = useSetAtom(addCustomIndicatorFromScriptAtom);
  const addCustomIndicatorFromSource = useSetAtom(addCustomIndicatorFromSourceAtom);
  const addCatalogDefinition = useSetAtom(addIndicatorAtom);
  const applyIndicatorTemplate = useSetAtom(applyIndicatorTemplateAtom);
  const deleteScript = useSetAtom(deletePineScriptAtom);
  const loadPineScript = useSetAtom(loadPineScriptAtom);
  const togglePineFavorite = useSetAtom(togglePineFavoriteAtom);
  const showRightPanelTab = useSetAtom(showRightPanelTabAtom);
  const smcSettings = useAtomValue(smcSettingsAtom);
  const toggleSmc = useSetAtom(toggleSmcAtom);
  const canUsePrivatePine = canUsePrivatePineWorkspace(authStatus);
  const canShowFavorites = canShowUserFavoriteControls(authStatus);
  const { t, language } = useI18n();
  const closeBrowser = useCallback(() => {
    setToolbarOpen(false);
  }, []);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const frame = window.requestAnimationFrame(() => triggerRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!canUsePrivatePine && tab === "myScripts") {
      setTab("technicals");
      setQuery("");
    }
  }, [canUsePrivatePine, tab]);

  useEffect(() => {
    if (!open) setDeleteTarget(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (deleteTarget) setDeleteTarget(null);
      else closeBrowser();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeBrowser, deleteTarget, open]);

  useEffect(() => {
    if (!open || tab !== "featured") return;
    const requestId = storeRequestRef.current + 1;
    storeRequestRef.current = requestId;
    const timeout = window.setTimeout(() => {
      setStoreLoading(true);
      setStoreError(null);
      listIndicatorStore(query)
        .then((rows) => {
          if (storeRequestRef.current !== requestId) return;
          setStoreRows(rows);
        })
        .catch((error) => {
          if (storeRequestRef.current !== requestId) return;
          const description = reportFrontendError(error, {
            title: "Indicator Store load failed",
            toast: false,
          });
          setStoreRows([]);
          setStoreError(description.message);
        })
        .finally(() => {
          if (storeRequestRef.current === requestId) setStoreLoading(false);
        });
    }, 200);
    return () => window.clearTimeout(timeout);
  }, [open, query, tab]);

  useEffect(() => {
    if (!open && !quickOpen) return;
    let active = true;
    setCatalogLoading(true);
    setCatalogError(null);
    loadIndicatorCatalog()
      .then((definitions) => {
        if (active) setCatalog(definitions);
      })
      .catch((error) => {
        if (!active) return;
        const description = reportFrontendError(error, {
          title: "Indicator catalog load failed",
          toast: false,
        });
        setCatalog([]);
        setCatalogError(description.message);
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, quickOpen]);

  const favoriteScriptRows = useMemo(() => {
    if (!canUsePrivatePine) return [];
    return [...scripts]
      .filter((script) => script.favorite)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [canUsePrivatePine, scripts]);

  const favoriteDefinitions = useMemo(
    () => catalog.filter((item) => favoriteTypes.includes(item.type)),
    [catalog, favoriteTypes],
  );

  const filteredScripts = useMemo(() => {
    if (!canUsePrivatePine) return [];
    const sorted = [...scripts].sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt,
    );
    const base =
      tab === "favorites"
        ? sorted.filter((script) => script.favorite)
        : tab === "myScripts"
          ? sorted
          : [];
    return base.filter((script) => scriptMatches(script, query));
  }, [canUsePrivatePine, query, scripts, tab]);

  const filteredFavoriteDefinitions = useMemo(
    () =>
      favoriteDefinitions.filter((item) =>
        catalogIndicatorMatches(item, query, language),
      ),
    [favoriteDefinitions, language, query],
  );

  const filteredCatalog = useMemo(
    () => catalog.filter((item) => catalogIndicatorMatches(item, query, language)),
    [catalog, language, query],
  );

  const openPineEditor = () => {
    if (!canUsePrivatePine) return;
    closeBrowser();
    showRightPanelTab("pine");
  };

  const openScriptSource = (script: CustomIndicatorScript) => {
    if (!canUsePrivatePine) return;
    loadPineScript(script.id);
    closeBrowser();
    showRightPanelTab("pine");
  };

  const confirmDeleteScript = () => {
    if (!deleteTarget) return;
    deleteScript(deleteTarget.id);
    setDeleteTarget(null);
  };

  const selectTab = (next: IndicatorBrowserTab) => {
    if (!canUsePrivatePine && next === "myScripts") return;
    setSection("indicators");
    setTab(next);
    setQuery("");
  };

  const addPublicScript = async (script: PublicIndicatorScript) => {
    await addCustomIndicatorFromSource({
      name: script.name,
      sourceCode: script.sourceCode,
      scriptId: publicIndicatorScriptId(script),
    });
    closeBrowser();
  };

  const addCatalogIndicator = (definition: IndicatorRuntimeDefinition) => {
    addCatalogDefinition(definition);
    closeBrowser();
  };

  const toggleCatalogFavorite = (typeKey: string) => {
    setFavoriteTypes(toggleFavoriteIndicatorType(typeKey));
  };

  const sectionTabs: { key: IndicatorSection; label: string }[] = [
    { key: "indicators", label: t("drawing.indicators") },
    { key: "strategies", label: t("indicatorMenu.tabStrategies") },
    { key: "overview", label: t("indicatorMenu.tabOverview") },
    { key: "patterns", label: t("indicatorMenu.tabPatterns") },
    { key: "options", label: t("indicatorMenu.tabOptions") },
  ];

  const showScriptColumns = tab === "featured";

  const renderIndicatorRows = () => {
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
    if (tab === "favorites") {
      return (
        <>
          {filteredFavoriteDefinitions.map((item) => (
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
          {filteredFavoriteDefinitions.length === 0 && filteredScripts.length === 0 && (
            <EmptyState>{t("indicatorMenu.emptyFavorites")}</EmptyState>
          )}
        </>
      );
    }
    return (
      <>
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
        {filteredScripts.length === 0 && (
          <EmptyState>{t("indicatorMenu.emptyScripts")}</EmptyState>
        )}
      </>
    );
  };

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

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="platform-dialog-overlay fixed inset-0 z-1000 flex items-center justify-center px-3"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeBrowser();
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div
              ref={indicatorDialogDrag.dialogRef}
              style={indicatorDialogDrag.dialogStyle}
              role="dialog"
              aria-modal="true"
              aria-label={t("indicatorMenu.title")}
              tabIndex={-1}
              onKeyDown={trapFocusWithin}
              className="platform-dialog platform-dialog--fullscreen mx-auto flex h-[min(638px,calc(100dvh-72px))] w-[min(calc(100vw-24px),840px)] flex-col overflow-hidden rounded-lg border border-terminal-border-strong bg-terminal-panel shadow-floating"
            >
              <header
                data-dialog-header
                {...indicatorDialogDrag.dragHandleProps}
                className={cn(
                  "flex h-[68px] shrink-0 items-center justify-between pl-5 pr-4",
                  indicatorDialogDrag.dragHandleClassName,
                )}
              >
                <h2 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">
                  {t("indicatorMenu.title")}
                </h2>
                <button
                  type="button"
                  onClick={closeBrowser}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-brand"
                  aria-label={t("common.close")}
                  title={t("common.close")}
                >
                  <X size={20} strokeWidth={1.6} />
                </button>
              </header>

              <div className="px-5">
                <div
                  data-testid="indicator-search-control"
                  className="flex h-10 items-center gap-2 rounded-lg border border-terminal-border bg-terminal-panel px-3 transition-[border-color,box-shadow] focus-within:border-brand"
                >
                  <Search size={18} className="shrink-0 text-ink-muted" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={t("indicatorMenu.searchPlaceholder")}
                    placeholder={t("common.search")}
                    className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-hidden placeholder:text-ink-muted focus-visible:outline-hidden!"
                  />
                </div>
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-[200px_1fr] gap-[10px] px-5 pb-4 pt-4">
                <aside className="min-h-0 space-y-3 overflow-auto pr-1">
                  <SidebarGroup label={t("indicatorMenu.personal")}>
                    <SidebarButton
                      active={tab === "favorites"}
                      icon={<Star size={20} strokeWidth={1.7} />}
                      label={t("indicatorMenu.favorites")}
                      onClick={() => selectTab("favorites")}
                    />
                    {canUsePrivatePine ? (
                      <SidebarButton
                        active={tab === "myScripts"}
                        icon={<UserRound size={20} strokeWidth={1.7} />}
                        label={t("indicatorMenu.myScripts")}
                        onClick={() => selectTab("myScripts")}
                      />
                    ) : (
                      <p className="px-2 py-1 text-xs leading-4 text-ink-muted">
                        {t("indicatorMenu.loginForScripts")}
                      </p>
                    )}
                  </SidebarGroup>

                  <SidebarGroup label={t("indicatorMenu.official")}>
                    <SidebarButton
                      active={tab === "technicals"}
                      icon={<ChartNoAxesCombined size={20} strokeWidth={1.7} />}
                      label={t("indicatorMenu.technicals")}
                      onClick={() => selectTab("technicals")}
                    />
                    <SidebarButton
                      active={tab === "smc"}
                      icon={<Boxes size={20} strokeWidth={1.7} />}
                      label="SMC"
                      onClick={() => selectTab("smc")}
                    />
                  </SidebarGroup>

                  <SidebarGroup label={t("indicatorMenu.featured")}>
                    <SidebarButton
                      active={tab === "featured"}
                      icon={<Sparkles size={20} strokeWidth={1.7} />}
                      label={t("indicatorMenu.featuredIndicators")}
                      onClick={() => selectTab("featured")}
                    />
                  </SidebarGroup>

                  {canUsePrivatePine && (
                    <button
                      type="button"
                      onClick={openPineEditor}
                      className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-brand transition-colors hover:bg-brand/10"
                    >
                      <TvPineMiniIcon size={18} />
                      <span className="min-w-0 truncate">{t("indicatorMenu.openPineEditor")}</span>
                    </button>
                  )}
                </aside>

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
                        {renderIndicatorRows()}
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
              </div>
            </div>

            <IndicatorDeleteDialog
              target={deleteTarget}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={confirmDeleteScript}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
