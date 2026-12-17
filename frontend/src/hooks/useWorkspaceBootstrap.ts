"use client";

import { useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  authStatusAtom,
  authUserAtom,
  backendSessionAtom,
  backendSessionResolvedAtom,
  setWorkspaceReadyAtom,
  type AuthStatus,
  type AuthUser,
} from "@/store/authStore";
import {
  applyRemoteUISettingsAtom,
  logAtom,
  resetUIToDefaultsAtom,
} from "@/store/uiStore";
import {
  applyRemoteSmcSettingsAtom,
  resetSmcToDefaultsAtom,
} from "@/store/smcStore";
import {
  applyRemoteAlertsAtom,
  applyRemoteNotificationSettingsAtom,
  resetAlertsToDefaultsAtom,
} from "@/store/alertStore";
import { applyRemoteWatchlistsAtom } from "@/store/watchlistStore";
import {
  applyRemoteIndicatorsAtom,
  applyRemoteChartSettingsAtom,
  applyRemoteDrawingTemplatesAtom,
  applyRemotePineScriptsAtom,
  hydrateAtom as hydrateChartAtom,
  loadActiveSymbolDrawingsAtom,
  resetChartWorkspaceToDefaultsAtom,
  setTimeframeAtom,
} from "@/store/chartStore";
import { clearRemoteSimTradingAtom } from "@/store/tradeStore";
import { resetNotificationsToDefaultsAtom } from "@/store/notificationStore";
import {
  applyRemoteLayoutsAtom,
  loadDefaultLayoutAtom,
  loadPersistedWorkspaceLayoutAtom,
} from "@/store/layoutStore";
import { resetChartLayoutStateAtom } from "@/store/replayLayoutStore";
import { getWorkspaceBootstrap } from "@/services/api/resources/syncApi";
import { createWatchlist as createRemoteWatchlist } from "@/services/api/resources/watchlistsApi";
import {
  reportFrontendError,
  userFacingErrorMessage,
} from "@/services/feedback/errorReporter";

type WorkspaceBootstrapState = {
  authStatus: AuthStatus;
  backendSession: boolean;
  backendSessionResolved: boolean;
  user: AuthUser | null;
};
type WorkspaceBootstrapRefs = {
  bootstrappedUserRef: { current: string | null };
  anonymousResetRef: { current: boolean };
  authenticatedBeforeAnonymousRef: { current: boolean };
};
type WorkspaceBootstrapActions = ReturnType<typeof useWorkspaceActions>;

/**
 * Hydrates frontend stores from the backend Phase 5 bootstrap endpoint.
 *
 * Auth/session establishment stays in useAuthSession(). This hook runs after
 * `backendSessionAtom` flips true and applies server-owned sections into atoms.
 * Watchlists are no longer localStorage-backed. Anonymous/offline chart edits
 * hydrate from the local cache; an explicit sign-out clears that cache before
 * the next account can use the browser.
 */
export function useWorkspaceBootstrap(): void {
  const state: WorkspaceBootstrapState = {
    authStatus: useAtomValue(authStatusAtom),
    backendSession: useAtomValue(backendSessionAtom),
    backendSessionResolved: useAtomValue(backendSessionResolvedAtom),
    user: useAtomValue(authUserAtom),
  };
  const actions = useWorkspaceActions();
  const refs: WorkspaceBootstrapRefs = {
    bootstrappedUserRef: useRef<string | null>(null),
    anonymousResetRef: useRef(false),
    authenticatedBeforeAnonymousRef: useRef(false),
  };
  useWorkspaceBootstrapLifecycle(state, actions, refs);
}

function useWorkspaceActions() {
  const applyUI = useSetAtom(applyRemoteUISettingsAtom);
  const resetUI = useSetAtom(resetUIToDefaultsAtom);
  const applySmc = useSetAtom(applyRemoteSmcSettingsAtom);
  const resetSmc = useSetAtom(resetSmcToDefaultsAtom);
  const applyNotifications = useSetAtom(applyRemoteNotificationSettingsAtom);
  const applyAlerts = useSetAtom(applyRemoteAlertsAtom);
  const resetAlerts = useSetAtom(resetAlertsToDefaultsAtom);
  const applyWatchlists = useSetAtom(applyRemoteWatchlistsAtom);
  const applyDrawingTemplates = useSetAtom(applyRemoteDrawingTemplatesAtom);
  const applyPineScripts = useSetAtom(applyRemotePineScriptsAtom);
  const applyIndicators = useSetAtom(applyRemoteIndicatorsAtom);
  const applyChartSettings = useSetAtom(applyRemoteChartSettingsAtom);
  const hydrateChart = useSetAtom(hydrateChartAtom);
  const loadActiveDrawings = useSetAtom(loadActiveSymbolDrawingsAtom);
  const resetChartWorkspace = useSetAtom(resetChartWorkspaceToDefaultsAtom);
  const clearRemoteSimTrading = useSetAtom(clearRemoteSimTradingAtom);
  const resetPushNotifications = useSetAtom(resetNotificationsToDefaultsAtom);
  const applyLayouts = useSetAtom(applyRemoteLayoutsAtom);
  const loadDefaultLayout = useSetAtom(loadDefaultLayoutAtom);
  const loadPersistedWorkspaceLayout = useSetAtom(loadPersistedWorkspaceLayoutAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);
  const resetChartLayout = useSetAtom(resetChartLayoutStateAtom);
  const setWorkspaceReady = useSetAtom(setWorkspaceReadyAtom);
  const log = useSetAtom(logAtom);

  return {
    applyUI,
    resetUI,
    applySmc,
    resetSmc,
    applyNotifications,
    applyAlerts,
    resetAlerts,
    applyWatchlists,
    applyDrawingTemplates,
    applyPineScripts,
    applyIndicators,
    applyChartSettings,
    hydrateChart,
    loadActiveDrawings,
    resetChartWorkspace,
    clearRemoteSimTrading,
    resetPushNotifications,
    applyLayouts,
    loadDefaultLayout,
    loadPersistedWorkspaceLayout,
    setTimeframe,
    resetChartLayout,
    setWorkspaceReady,
    log,
  };
}

function useWorkspaceBootstrapLifecycle(
  state: WorkspaceBootstrapState,
  actions: WorkspaceBootstrapActions,
  refs: WorkspaceBootstrapRefs,
) {
  useEffect(() => {
    if (state.authStatus === "anonymous") {
      resetAnonymousWorkspace(actions, refs);
      return;
    }
    if (
      state.authStatus === "loading" ||
      state.authStatus === "authenticating"
    ) {
      actions.setWorkspaceReady(false);
      return;
    }

    refs.anonymousResetRef.current = false;
    refs.authenticatedBeforeAnonymousRef.current = true;
    if (!state.backendSession || !state.user) {
      refs.bootstrappedUserRef.current = null;
      actions.setWorkspaceReady(state.backendSessionResolved);
      return;
    }
    if (refs.bootstrappedUserRef.current === state.user.uid) return;

    let cancelled = false;
    refs.bootstrappedUserRef.current = state.user.uid;
    actions.setWorkspaceReady(false);
    startWorkspaceBootstrap(actions, refs, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [
    state.authStatus,
    actions.applyAlerts,
    actions.applyNotifications,
    actions.applyDrawingTemplates,
    actions.applyPineScripts,
    actions.applyIndicators,
    actions.applyChartSettings,
    actions.hydrateChart,
    actions.applyLayouts,
    actions.loadActiveDrawings,
    actions.loadDefaultLayout,
    actions.loadPersistedWorkspaceLayout,
    actions.applySmc,
    actions.applyUI,
    actions.applyWatchlists,
    state.backendSession,
    state.backendSessionResolved,
    actions.log,
    actions.resetAlerts,
    actions.resetChartLayout,
    actions.resetChartWorkspace,
    actions.resetPushNotifications,
    actions.resetSmc,
    actions.clearRemoteSimTrading,
    actions.resetUI,
    actions.setWorkspaceReady,
    actions.setTimeframe,
    state.user,
    refs.bootstrappedUserRef,
    refs.anonymousResetRef,
    refs.authenticatedBeforeAnonymousRef,
  ]);
}

function resetAnonymousWorkspace(
  actions: WorkspaceBootstrapActions,
  refs: WorkspaceBootstrapRefs,
) {
  refs.bootstrappedUserRef.current = null;
  if (!refs.anonymousResetRef.current) {
    refs.anonymousResetRef.current = true;
    const signedOut = refs.authenticatedBeforeAnonymousRef.current;
    if (signedOut) {
      actions.resetUI();
      actions.resetSmc();
      actions.resetAlerts();
      actions.applyWatchlists([]);
      actions.applyLayouts([]);
      actions.resetChartLayout();
      actions.resetChartWorkspace({ clearLocal: true });
      actions.clearRemoteSimTrading();
      actions.resetPushNotifications();
    } else {
      // Initial/offline anonymous sessions may use the local cache. The
      // hydration hook ran before this effect, so rehydrate after resetting
      // the SSR-safe atoms without deleting the cache.
      actions.resetChartWorkspace({ clearLocal: false });
      actions.resetChartLayout();
      actions.hydrateChart();
    }
    actions.log("info", "Workspace reset to defaults");
  }
  actions.setWorkspaceReady(true);
}

function startWorkspaceBootstrap(
  actions: WorkspaceBootstrapActions,
  refs: WorkspaceBootstrapRefs,
  isCancelled: () => boolean,
) {
  void getWorkspaceBootstrap()
    .then((bootstrap) => applyWorkspaceBootstrap(bootstrap, actions, isCancelled))
    .catch((error) =>
      handleWorkspaceBootstrapFailure(error, actions, refs, isCancelled),
    );
}

async function applyWorkspaceBootstrap(
  bootstrap: Awaited<ReturnType<typeof getWorkspaceBootstrap>>,
  actions: WorkspaceBootstrapActions,
  isCancelled: () => boolean,
) {
  if (isCancelled()) return;
  let watchlists = bootstrap.watchlists;
  if (!watchlists.length) {
    try {
      watchlists = [await createRemoteWatchlist("Watchlist")];
    } catch (error) {
      const message = userFacingErrorMessage(
        error,
        "default watchlist create failed",
      );
      actions.log("warn", `Default watchlist was not created on backend: ${message}`);
    }
  }
  if (isCancelled()) return;
  actions.applyUI(bootstrap.settings.ui);
  actions.applySmc(bootstrap.settings.smc);
  actions.applyNotifications(bootstrap.settings.notifications);
  actions.applyAlerts({
    alerts: bootstrap.alerts,
    triggeredAlerts: bootstrap.triggeredAlerts,
    expiredAlerts: bootstrap.expiredAlerts ?? [],
    history: bootstrap.history,
  });
  actions.applyWatchlists(watchlists);
  actions.applyDrawingTemplates(bootstrap.drawingTemplates);
  actions.applyPineScripts(bootstrap.pineScripts);
  actions.applyLayouts(bootstrap.layouts);
  const chartSettings = bootstrap.settings.chart;
  const persistedPane = actions.loadPersistedWorkspaceLayout({
    workspaceLayout: chartSettings.workspaceLayout,
    symbol: chartSettings.symbol,
  });
  if (persistedPane) {
    // The current workspace is newer than a saved/default layout and owns
    // both the active market and stable pane identity.
    actions.applyChartSettings({
      ...chartSettings,
      symbol: persistedPane.symbol,
    });
    actions.setTimeframe(persistedPane.timeframe);
    actions.applyIndicators(bootstrap.indicators);
    actions.loadActiveDrawings();
  } else {
    actions.applyIndicators(bootstrap.indicators);
    const loadedDefaultLayout = actions.loadDefaultLayout();
    // A default layout restores its arrangement and pane payload first,
    // but the latest active symbol remains an account preference.
    actions.applyChartSettings(chartSettings);
    if (!loadedDefaultLayout) actions.loadActiveDrawings();
  }
  actions.setWorkspaceReady(true);
  actions.log("info", "Workspace synced from backend");
}

function handleWorkspaceBootstrapFailure(
  error: unknown,
  actions: WorkspaceBootstrapActions,
  refs: WorkspaceBootstrapRefs,
  isCancelled: () => boolean,
) {
  if (isCancelled()) return;
  refs.bootstrappedUserRef.current = null;
  actions.setWorkspaceReady(true);
  reportFrontendError(error, {
    title: "Workspace sync failed",
    logPrefix: "Workspace bootstrap failed",
  });
}
