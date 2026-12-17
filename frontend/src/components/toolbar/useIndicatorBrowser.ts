"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { indicatorBrowserOpenAtom } from "@/store/chartContextUiStore";
import { authStatusAtom } from "@/store/authStore";
import { smcSettingsAtom, toggleSmcAtom } from "@/store/smcStore";
import {
  activeIndicatorsAtom, addCustomIndicatorFromScriptAtom, addCustomIndicatorFromSourceAtom,
  addIndicatorAtom, applyIndicatorTemplateAtom, deletePineScriptAtom, loadPineScriptAtom,
  pineScriptsAtom, togglePineFavoriteAtom,
} from "@/store/chartStore";
import { showRightPanelTabAtom } from "@/store/uiStore";
import { listIndicatorStore, type PublicIndicatorScript } from "@/services/api/resources/pineScriptsApi";
import { publicIndicatorScriptId } from "@/services/indicatorStoreModel";
import {
  loadFavoriteIndicatorTypes, loadSavedIndicatorTemplates, toggleFavoriteIndicatorType, type
  SavedIndicatorTemplate,
} from "@/services/indicatorQuickStore";
import { canShowUserFavoriteControls, canUsePrivatePineWorkspace, type IndicatorBrowserTab } from "@/services/privateWorkspaceAccess";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import type { CustomIndicatorScript } from "@/types";
import { loadIndicatorCatalog } from "@/services/indicatorDefinitions";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import { indicatorDisplayDescription, indicatorDisplayName, type AppLanguage } from "@/i18n/localization";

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

function useIndicatorMenuState() {
  const [open, setToolbarOpen] = useAtom(indicatorBrowserOpenAtom);
  const [quickOpen, setQuickOpen] = useState(false);
  const [section, setSection] = useState<IndicatorSection>("indicators");
  const [tab, setTab] = useState<IndicatorBrowserTab>("technicals");
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] =
    useState<CustomIndicatorScript | null>(null);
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
  }, [setToolbarOpen]);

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


  return {
    open, setToolbarOpen, quickOpen, setQuickOpen, section, setSection, tab, setTab,
    query, setQuery, deleteTarget, setDeleteTarget, favoriteTypes, setFavoriteTypes,
    templates, setTemplates, searchRef, triggerRef, groupRef, indicatorDialogDrag,
    activeIndicators, scripts, addCustomIndicator, addCustomIndicatorFromSource,
    addCatalogDefinition, applyIndicatorTemplate, deleteScript, loadPineScript,
    togglePineFavorite, showRightPanelTab, smcSettings, toggleSmc,
    canUsePrivatePine, canShowFavorites, t, language, closeBrowser,
  };
}

type MenuState = ReturnType<typeof useIndicatorMenuState>;

function useIndicatorSources({ open, quickOpen, tab, query }: MenuState) {
  const [storeRows, setStoreRows] = useState<PublicIndicatorScript[]>([]);
  const [catalog, setCatalog] = useState<IndicatorRuntimeDefinition[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);
  const storeRequestRef = useRef(0);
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
    return () => {
      window.clearTimeout(timeout);
      storeRequestRef.current += 1;
    };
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

  return { catalog, catalogLoading, catalogError, storeRows, storeLoading, storeError };
}

function useIndicatorLists(state: MenuState, catalog: IndicatorRuntimeDefinition[]) {
  const { canUsePrivatePine, scripts, favoriteTypes, tab, query, language } = state;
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

  return { favoriteDefinitions, favoriteScriptRows, filteredScripts, filteredFavoriteDefinitions, filteredCatalog };
}

function indicatorMenuActions(state: MenuState) {
  const {
    canUsePrivatePine, closeBrowser, showRightPanelTab, loadPineScript, deleteTarget,
    deleteScript, setDeleteTarget, setSection, setTab, setQuery, addCustomIndicatorFromSource,
    addCatalogDefinition, setFavoriteTypes,
  } = state;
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

  return {
    openPineEditor, openScriptSource, confirmDeleteScript, selectTab,
    addPublicScript, addCatalogIndicator, toggleCatalogFavorite,
  };
}

export function useIndicatorBrowser() {
  const state = useIndicatorMenuState();
  const sources = useIndicatorSources(state);
  const lists = useIndicatorLists(state, sources.catalog);
  return { ...state, ...sources, ...lists, ...indicatorMenuActions(state) };
}

export type IndicatorBrowser = ReturnType<typeof useIndicatorBrowser>;
