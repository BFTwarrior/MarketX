"use client";
import { atom, getDefaultStore, type Getter, type Setter } from "jotai";
import { createSettingsMutationQueue } from "@/services/api/settingsMutationQueue";
import {
  clampAlertPanelWidth,
  clampPanelSize,
  clampRightPanelWidth,
  defaultPineRightPanelWidth,
} from "@/services/rightPanelWidth";
import { localStore } from "@/services/storage";
import type { RuntimeLog, RuntimeLogContext, RuntimeLogLevel } from "@/services/feedback/runtimeLogs";
import { backendSessionAtom } from "./authStore";
import { DEFAULT_PANELS, DEFAULT_UI_SETTINGS } from "./workspaceDefaults";

export type Theme = "dark" | "light";
export type DesktopWorkspace = "chart" | "trade";

/**
 * Marker for "the user has explicitly picked a theme".
 *
 * The product default moved from the dark workspace to the white/light one, so
 * a `theme: "dark"` value that arrives from legacy local storage *or* from the
 * synced settings blob is a default artefact, not a user decision. While this
 * marker is absent, hydration and remote settings both adopt the light default;
 * the first explicit `setTheme` writes it and the user's choice wins from then
 * on.
 */
const THEME_USER_SET_KEY = "ui.themeUserSet";
const THEME_USER_SET_VERSION = "v1";
/** Superseded marker from the first iteration of this migration. */
const LEGACY_THEME_DEFAULT_KEY = "ui.themeDefault";

export function applyThemeToDocument(theme: Theme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("theme-dark", theme === "dark");
  root.classList.toggle("theme-light", theme === "light");
  root.dataset.theme = theme;
}
/**
 * Right-sidebar surfaces, mirroring TradingView's right-hand tabs.
 *
 * Pine lives here (not in the bottom dock) so the editor, its saved-script
 * library and the chart share the same vertical surface — matching the
 * TradingView Pine editor pinned to the right rail.
 */
export type RightPanelTab = "watchlist" | "objects" | "data" | "pine";

/**
 * Which bottom-panel tab is active.
 *
 * Replay is deliberately NOT a dock tab: TradingView drives Replay from the top
 * toolbar plus the in-chart control bar, so the dock is reserved for the
 * workspace surfaces below. Pine is no longer a dock tab either: it is a
 * right-sidebar tab (see `RightPanelTab`).
 */
export type BottomTab = "journal" | "analytics" | "logs";

export interface PanelSizes {
  /** Right watchlist width (px). */
  right: number;
  /** Bottom panel height (px). */
  bottom: number;
  /** Left toolbar width (px) — fixed, but kept for completeness. */
  left: number;
}

/** Shape exposed by the compatibility hook / getUIState(). */
export interface UIState {
  theme: Theme;
  desktopWorkspace: DesktopWorkspace;
  panels: PanelSizes;
  bottomTab: BottomTab;
  rightOpen: boolean;
  bottomOpen: boolean;
  fullscreen: boolean;
  alertCenterOpen: boolean;
  gridVisible: boolean;
  logs: {
    id: number;
    time: number;
    level: "info" | "warn" | "error";
    msg: string;
  }[];
}

type PersistedUISettings = Pick<
  UIState,
  | "theme"
  | "panels"
  | "bottomTab"
  | "rightOpen"
  | "bottomOpen"
  | "gridVisible"
> & { rightPanelTab: RightPanelTab };

// SSR-safe deterministic defaults live in workspaceDefaults.ts so tests and
// backend sync docs can assert the same first-load behavior.
// ---------------------------------------------------------------------------
// Individual state atoms
// ---------------------------------------------------------------------------
export const themeAtom = atom<Theme>("light");
export const desktopDrawingPanelVisibleAtom = atom(true);
export const desktopWorkspaceAtom = atom<DesktopWorkspace>("chart");
export const panelsAtom = atom<PanelSizes>({ ...DEFAULT_PANELS });
export const bottomTabAtom = atom<BottomTab>(DEFAULT_UI_SETTINGS.bottomTab);
export const rightOpenAtom = atom<boolean>(true);
export const rightPanelTabAtom = atom<RightPanelTab>(
  DEFAULT_UI_SETTINGS.rightPanelTab,
);
/**
 * What the right sidebar looked like before the current tab was opened.
 * Closing a tab (for example Pine) restores this instead of leaving a blank
 * pane behind. Transient by design: a refresh starts from the persisted tab.
 */
export const rightPanelRestoreAtom = atom<{
  tab: RightPanelTab | null;
  open: boolean;
}>({ tab: null, open: false });
/** Remembered non-Pine sidebar width so half-screen Pine does not bloat Watchlist. */
export const rightPanelRestoreWidthAtom = atom<number | null>(null);
export const bottomOpenAtom = atom<boolean>(DEFAULT_UI_SETTINGS.bottomOpen);
export const fullscreenAtom = atom<boolean>(false);
export const alertCenterOpenAtom = atom<boolean>(false);
/**
 * The centered alert composer (480x478). TradingView wires two distinct
 * entry points: the top toolbar "Alerts" button opens *this* composer, while the
 * right rail bell toggles the docked `alertCenterOpenAtom` panel. They are
 * separate atoms precisely so the toolbar cannot open the panel instead.
 */
export const createAlertDialogOpenAtom = atom<boolean>(false);
export const gridVisibleAtom = atom<boolean>(true);
export const logsAtom = atom<RuntimeLog[]>([]);

const uiSettingsSync = createSettingsMutationQueue("ui");

// Internal counter for log ids.
const logIdAtom = atom(0);

// ---------------------------------------------------------------------------
// Derived read-only atom (all state — used by compatibility hook)
// ---------------------------------------------------------------------------
export const uiStateAtom = atom<UIState>((get) => ({
  theme: get(themeAtom),
  desktopWorkspace: get(desktopWorkspaceAtom),
  panels: get(panelsAtom),
  bottomTab: get(bottomTabAtom),
  rightOpen: get(rightOpenAtom),
  bottomOpen: get(bottomOpenAtom),
  fullscreen: get(fullscreenAtom),
  alertCenterOpen: get(alertCenterOpenAtom),
  gridVisible: get(gridVisibleAtom),
  logs: get(logsAtom),
}));

// ---------------------------------------------------------------------------
// Write atoms (actions)
// ---------------------------------------------------------------------------

export const setThemeAtom = atom(null, (get, set, theme: Theme) => {
  set(themeAtom, theme);
  persistUI(get, { theme });
  // Record that the theme came from the user: the legacy-default migration in
  // `hydrateAtom` / `applyRemoteUISettingsAtom` must never override it.
  localStore.set(THEME_USER_SET_KEY, THEME_USER_SET_VERSION);
  applyThemeToDocument(theme);
  queueRemoteUISettings(get, set, { theme });
});

/**
 * Top-level desktop workspaces are URL-addressable. Trade intentionally lives
 * outside the resizable bottom panel, so chart state can remain mounted only
 * when the user is working on the chart and browser Back restores the prior
 * workspace predictably.
 */
export const setDesktopWorkspaceAtom = atom(
  null,
  (_get, set, workspace: DesktopWorkspace) => {
    set(desktopWorkspaceAtom, workspace);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (workspace === "trade") url.searchParams.set("workspace", "trade");
    else url.searchParams.delete("workspace");
    window.history.pushState(
      { ...window.history.state, smcDesktopWorkspace: workspace },
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  },
);

/** Reconcile Back/Forward navigation without creating another history entry. */
export const syncDesktopWorkspaceFromLocationAtom = atom(
  null,
  (_get, set, search?: string) => {
    const currentSearch =
      search ?? (typeof window !== "undefined" ? window.location.search : "");
    set(desktopWorkspaceAtom, desktopWorkspaceFromSearch(currentSearch));
  },
);

export const toggleGridAtom = atom(null, (get, set) => {
  const gridVisible = !get(gridVisibleAtom);
  set(gridVisibleAtom, gridVisible);
  persistUI(get, { gridVisible });
  queueRemoteUISettings(get, set, { gridVisible });
});

export const toggleThemeAtom = atom(null, (get, set) => {
  const theme = get(themeAtom) === "dark" ? "light" : "dark";
  set(setThemeAtom, theme);
});

export const setPanelAtom = atom(
  null,
  (get, set, key: keyof PanelSizes, value: number) => {
    const panels = {
      ...get(panelsAtom),
      [key]: clampPanelSize(key, value, get(rightPanelTabAtom)),
    };
    set(panelsAtom, panels);
    persistUI(get, { panels });
    queueRemoteUISettings(get, set, { panels });
  },
);

/**
 * Resize the docked alerts column.
 *
 * The alerts panel reuses the `panels.right` slot, but that slot carries the
 * Pine editor width (~922px) while the Pine tab is active. Writing the alerts
 * width into it then would violate the Pine bounds (min 420), which made the
 * alerts divider look dead. On Pine the width is stored in the remembered
 * non-Pine sidebar slot instead, so it survives until the sidebar returns to a
 * normal tab without corrupting the Pine column.
 */
export const setAlertPanelWidthAtom = atom(
  null,
  (get, set, value: number) => {
    const width = clampAlertPanelWidth(value);
    if (get(rightPanelTabAtom) === "pine") {
      set(rightPanelRestoreWidthAtom, width);
      return;
    }
    const panels = { ...get(panelsAtom), right: width };
    set(panelsAtom, panels);
    persistUI(get, { panels });
    queueRemoteUISettings(get, set, { panels });
  },
);

export const setBottomTabAtom = atom(null, (get, set, tab: BottomTab) => {
  set(bottomTabAtom, tab);
  set(bottomOpenAtom, true);
  persistUI(get, { bottomOpen: true, bottomTab: tab });
  queueRemoteUISettings(get, set, { bottomOpen: true, bottomTab: tab });
});

export const toggleRightAtom = atom(null, (get, set) => {
  const rightOpen = !get(rightOpenAtom);
  set(rightOpenAtom, rightOpen);
  persistUI(get, { rightOpen });
  queueRemoteUISettings(get, set, { rightOpen });
});

export const showRightPanelTabAtom = atom(
  null,
  (get, set, tab: RightPanelTab) => {
    const current = get(rightPanelTabAtom);
    if (current !== tab) {
      set(rightPanelRestoreAtom, {
        tab: current,
        open: get(rightOpenAtom),
      });
    }
    set(rightPanelTabAtom, tab);
    set(rightOpenAtom, true);
    const panels = { ...get(panelsAtom) };
    if (tab === "pine") {
      if (current !== "pine") {
        set(rightPanelRestoreWidthAtom, panels.right);
      }
      const viewportWidth =
        typeof window !== "undefined" ? window.innerWidth : 1920;
      const targetPineWidth =
        panels.right < 600
          ? defaultPineRightPanelWidth(viewportWidth)
          : panels.right;
      panels.right = clampRightPanelWidth(targetPineWidth, "pine");
    } else if (current === "pine") {
      const savedWidth = get(rightPanelRestoreWidthAtom);
      panels.right = clampRightPanelWidth(savedWidth ?? panels.right, tab);
      set(rightPanelRestoreWidthAtom, null);
    } else {
      panels.right = clampRightPanelWidth(panels.right, tab);
    }
    set(panelsAtom, panels);
    persistUI(get, { panels, rightPanelTab: tab, rightOpen: true });
    queueRemoteUISettings(get, set, {
      panels,
      rightPanelTab: tab,
      rightOpen: true,
    });
  },
);

/**
 * Close a right-sidebar tab. The sidebar returns to whatever it showed before
 * that tab was opened; if it was closed, it collapses instead of leaving an
 * empty pane behind.
 *
 * A restored session has no in-memory history, so closing the persisted tab
 * falls back to the default right-panel tab instead of blanking the sidebar.
 */
export const closeRightPanelTabAtom = atom(
  null,
  (get, set, tab: RightPanelTab) => {
    if (get(rightPanelTabAtom) !== tab) return;
    const restore = get(rightPanelRestoreAtom);
    if (restore.open && restore.tab && restore.tab !== tab) {
      const panels = { ...get(panelsAtom) };
      if (tab === "pine") {
        const savedWidth = get(rightPanelRestoreWidthAtom);
        panels.right = clampRightPanelWidth(savedWidth ?? panels.right, restore.tab);
        set(rightPanelRestoreWidthAtom, null);
        set(panelsAtom, panels);
      }
      set(rightPanelTabAtom, restore.tab);
      set(rightOpenAtom, true);
      persistUI(get, { panels, rightPanelTab: restore.tab, rightOpen: true });
      queueRemoteUISettings(get, set, {
        panels,
        rightPanelTab: restore.tab,
        rightOpen: true,
      });
      return;
    }
    if (restore.tab === null) {
      const fallbackTab = DEFAULT_UI_SETTINGS.rightPanelTab;
      const panels = { ...get(panelsAtom) };
      if (tab === "pine") {
        const savedWidth = get(rightPanelRestoreWidthAtom);
        panels.right = clampRightPanelWidth(savedWidth ?? panels.right, fallbackTab);
        set(rightPanelRestoreWidthAtom, null);
        set(panelsAtom, panels);
      }
      set(rightPanelTabAtom, fallbackTab);
      set(rightOpenAtom, true);
      persistUI(get, { panels, rightPanelTab: fallbackTab, rightOpen: true });
      queueRemoteUISettings(get, set, {
        panels,
        rightPanelTab: fallbackTab,
        rightOpen: true,
      });
      return;
    }
    set(rightOpenAtom, false);
    persistUI(get, { rightOpen: false });
    queueRemoteUISettings(get, set, { rightOpen: false });
  },
);

export const toggleBottomAtom = atom(null, (get, set) => {
  const open = !get(bottomOpenAtom);
  set(bottomOpenAtom, open);
  persistUI(get, { bottomOpen: open });
  queueRemoteUISettings(get, set, { bottomOpen: open });
});

export const setBottomOpenAtom = atom(null, (get, set, open: boolean) => {
  set(bottomOpenAtom, open);
  persistUI(get, { bottomOpen: open });
  queueRemoteUISettings(get, set, { bottomOpen: open });
});

export const setFullscreenAtom = atom(null, (_get, set, v: boolean) => {
  set(fullscreenAtom, v);
});

export const toggleAlertCenterAtom = atom(null, (get, set) => {
  set(alertCenterOpenAtom, (prev) => !prev);
});

export const setAlertCenterAtom = atom(null, (_get, set, v: boolean) => {
  set(alertCenterOpenAtom, v);
});

export const logAtom = atom(
  null,
  (get, set, level: RuntimeLogLevel, msg: string, context?: RuntimeLogContext) => {
    const id = get(logIdAtom) + 1;
    set(logIdAtom, id);
    set(logsAtom, (prev) =>
      [{ id, time: Date.now() / 1000, level, msg, context }, ...prev].slice(0, 200),
    );
  },
);

export const hydrateAtom = atom(null, (get, set) => {
  const stored = localStore.get<unknown>("ui", null);
  const normalized = normalizeUISettings(stored, persistedUISettings(get));
  if (isObject(stored) && stored.theme === "dark") {
    // Legacy default rather than a choice: adopt the light default.
    normalized.theme = adoptLightDefaultIfLegacy(normalized.theme);
  }
  applyUISettings(set, normalized);
  // Persist the repaired snapshot too: a legacy 220px Pine width must not
  // bounce back on the next reload after being normalized to 320px.
  localStore.set("ui", normalized);
  localStore.remove(LEGACY_THEME_DEFAULT_KEY);
  set(
    desktopWorkspaceAtom,
    desktopWorkspaceFromSearch(
      typeof window !== "undefined" ? window.location.search : "",
    ),
  );
  applyThemeToDocument(normalized.theme);
});

/** Legacy dark defaults (local or synced) become light until the user chooses. */
function adoptLightDefaultIfLegacy(theme: Theme): Theme {
  if (theme !== "dark") return theme;
  const userSet = localStore.get<string | null>(THEME_USER_SET_KEY, null) !== null;
  return userSet ? theme : "light";
}

export function desktopWorkspaceFromSearch(search: string): DesktopWorkspace {
  return new URLSearchParams(search).get("workspace") === "trade"
    ? "trade"
    : "chart";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizePanels(
  value: unknown,
  fallback: PanelSizes,
  rightPanelTab: RightPanelTab,
): PanelSizes {
  const source = isObject(value) ? value : {};
  const right =
    typeof source.right === "number" && Number.isFinite(source.right)
      ? source.right
      : fallback.right;
  return {
    // Persisted widths can predate the Pine tab or come from another device;
    // clamping here keeps a restored 220px Pine sidebar usable at 320px.
    right: clampRightPanelWidth(right, rightPanelTab),
    bottom:
      typeof source.bottom === "number" && Number.isFinite(source.bottom)
        ? source.bottom
        : fallback.bottom,
    left:
      typeof source.left === "number" && Number.isFinite(source.left)
        ? source.left
        : fallback.left,
  };
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeTheme(value: unknown, fallback: Theme): Theme {
  return value === "dark" || value === "light" ? value : fallback;
}

function normalizeBottomTab(value: unknown, fallback: BottomTab): BottomTab {
  return value === "journal" || value === "analytics" || value === "logs"
    ? value
    : fallback;
}

function normalizeRightPanelTab(
  value: unknown,
  fallback: RightPanelTab,
): RightPanelTab {
  return value === "watchlist" ||
    value === "objects" ||
    value === "data" ||
    value === "pine"
    ? value
    : fallback;
}

function persistedUISettings(
  get: Getter,
  overrides: Partial<PersistedUISettings> = {},
): PersistedUISettings {
  return {
    theme: overrides.theme ?? get(themeAtom),
    panels: overrides.panels ?? get(panelsAtom),
    bottomTab: overrides.bottomTab ?? get(bottomTabAtom),
    rightOpen: overrides.rightOpen ?? get(rightOpenAtom),
    rightPanelTab: overrides.rightPanelTab ?? get(rightPanelTabAtom),
    bottomOpen: overrides.bottomOpen ?? get(bottomOpenAtom),
    gridVisible: overrides.gridVisible ?? get(gridVisibleAtom),
  };
}

function normalizeUISettings(
  value: unknown,
  fallback: PersistedUISettings,
): PersistedUISettings {
  if (!isObject(value)) return fallback;
  // Resolve the tab first: the right-panel width bounds depend on it.
  const rightPanelTab = normalizeRightPanelTab(
    value.rightPanelTab,
    fallback.rightPanelTab,
  );
  return {
    theme: normalizeTheme(value.theme, fallback.theme),
    panels: sanitizePanels(value.panels, fallback.panels, rightPanelTab),
    bottomTab: normalizeBottomTab(value.bottomTab, fallback.bottomTab),
    rightOpen: normalizeBoolean(value.rightOpen, fallback.rightOpen),
    rightPanelTab,
    bottomOpen: normalizeBoolean(value.bottomOpen, fallback.bottomOpen),
    gridVisible: normalizeBoolean(value.gridVisible, fallback.gridVisible),
  };
}

function applyUISettings(set: Setter, settings: PersistedUISettings): void {
  set(themeAtom, settings.theme);
  set(panelsAtom, settings.panels);
  set(bottomTabAtom, settings.bottomTab);
  set(rightOpenAtom, settings.rightOpen);
  set(rightPanelTabAtom, settings.rightPanelTab);
  set(bottomOpenAtom, settings.bottomOpen);
  set(gridVisibleAtom, settings.gridVisible);
}

function persistUI(
  get: Getter,
  overrides: Partial<PersistedUISettings> = {},
): void {
  localStore.set("ui", persistedUISettings(get, overrides));
}

function queueRemoteUISettings(
  get: Getter,
  set: Setter,
  overrides: Partial<PersistedUISettings> = {},
): void {
  if (!get(backendSessionAtom)) return;
  uiSettingsSync.enqueue(persistedUISettings(get, overrides), (error) => {
    const message = error instanceof Error ? error.message : String(error);
    set(logAtom, "error", `UI settings sync failed: ${message}`);
  });
}

export const applyRemoteUISettingsAtom = atom(
  null,
  (get, set, payload: unknown) => {
    uiSettingsSync.cancelPending();
    const settings = normalizeUISettings(payload, persistedUISettings(get));
    // A synced "dark" that predates the light default is a default artefact,
    // not a user choice; see THEME_USER_SET_KEY.
    if (isObject(payload) && payload.theme === "dark") {
      settings.theme = adoptLightDefaultIfLegacy(settings.theme);
    }
    applyUISettings(set, settings);
    localStore.set("ui", settings);
    applyThemeToDocument(settings.theme);
  },
);

export interface SavedPanelLayout {
  sizes: PanelSizes;
  rightOpen: boolean;
  bottomOpen: boolean;
  bottomTab: BottomTab;
}

export const applySavedPanelLayoutAtom = atom(
  null,
  (get, set, snapshot: SavedPanelLayout) => {
    const panels = sanitizePanels(
      snapshot?.sizes,
      get(panelsAtom),
      get(rightPanelTabAtom),
    );
    // Saved layouts written before Pine moved to the right sidebar may still
    // carry `bottomTab: "pine"`; normalize them instead of reviving the dock tab.
    const bottomTab = normalizeBottomTab(snapshot?.bottomTab, get(bottomTabAtom));
    const rightOpen = normalizeBoolean(snapshot?.rightOpen, get(rightOpenAtom));
    const bottomOpen = normalizeBoolean(snapshot?.bottomOpen, get(bottomOpenAtom));
    set(panelsAtom, panels);
    set(rightOpenAtom, rightOpen);
    set(bottomOpenAtom, bottomOpen);
    set(bottomTabAtom, bottomTab);
    const patch = { panels, rightOpen, bottomOpen, bottomTab };
    persistUI(get, patch);
  },
);

// ---------------------------------------------------------------------------
// Non-React accessor — mirrors `useUIStore.getState()` for non-React code.
// ---------------------------------------------------------------------------
export const resetUIToDefaultsAtom = atom(null, (_get, set) => {
  uiSettingsSync.cancelPending();
  const panels = { ...DEFAULT_PANELS };
  set(themeAtom, DEFAULT_UI_SETTINGS.theme);
  set(desktopWorkspaceAtom, "chart");
  set(panelsAtom, panels);
  set(bottomTabAtom, DEFAULT_UI_SETTINGS.bottomTab);
  set(rightOpenAtom, true);
  set(rightPanelTabAtom, DEFAULT_UI_SETTINGS.rightPanelTab);
  set(bottomOpenAtom, DEFAULT_UI_SETTINGS.bottomOpen);
  set(fullscreenAtom, false);
  set(alertCenterOpenAtom, false);
  set(gridVisibleAtom, true);
  localStore.remove("ui");
  applyThemeToDocument(DEFAULT_UI_SETTINGS.theme);
});

export function getUIState() {
  const store = getDefaultStore();
  return {
    theme: store.get(themeAtom),
    desktopWorkspace: store.get(desktopWorkspaceAtom),
    panels: store.get(panelsAtom),
    bottomTab: store.get(bottomTabAtom),
    rightOpen: store.get(rightOpenAtom),
    bottomOpen: store.get(bottomOpenAtom),
    fullscreen: store.get(fullscreenAtom),
    alertCenterOpen: store.get(alertCenterOpenAtom),
    gridVisible: store.get(gridVisibleAtom),
    logs: store.get(logsAtom),
  };
}

// ---------------------------------------------------------------------------
// Compatibility hook — mirrors `useUIStore(selector?)` from Zustand.
// Prefer `useAtomValue(themeAtom)` etc. in new code for optimal rendering.
// ---------------------------------------------------------------------------
import { useAtomValue } from "jotai";
import { useMemo } from "react";

export function useUIStore(): UIState;
export function useUIStore<T>(selector: (state: UIState) => T): T;
export function useUIStore<T>(selector?: (state: UIState) => T): UIState | T {
  const state = useAtomValue(uiStateAtom);
  if (selector) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useMemo(() => selector(state), [state, selector]);
  }
  return state;
}
