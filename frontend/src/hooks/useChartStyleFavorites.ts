"use client";

import { useCallback, useEffect } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import {
  getFavoriteChartStyles,
  replaceFavoriteChartStyles,
} from "@/services/api/resources/settingsApi";
import { userFacingErrorMessage } from "@/services/feedback/errorReporter";
import { localStore } from "@/services/storage";
import { authStatusAtom, backendSessionAtom } from "@/store/authStore";
import { logAtom } from "@/store/uiStore";
import type { ChartChartStyle } from "@/store/chartSettingsModel";
import {
  CHART_STYLE_FAVORITES_KEY,
  CHART_STYLE_MENU_GROUPS,
  parseChartStyleFavorites,
} from "@/components/toolbar/chartStyleCatalog";

/**
 * One local/cloud favorite chart-style state, shared by every consumer.
 *
 * This was a plain `useState` hook until 2026-11-16, and that was a real bug:
 * `ChartStyleMenu` and `QuickChartStyleSwitcher` each called it, so each got its
 * own private copy. Starring a style updated only the menu's copy, the toolbar
 * row never re-rendered, and the buttons appeared only after a reload — when
 * both copies re-read localStorage and coincidentally agreed. The toolbar row
 * therefore looked "not implemented" to a user clicking a star, even though
 * every unit test passed (the tests seeded localStorage and reloaded, which is
 * exactly the path that hid the defect).
 *
 * State now lives in a module-level atom so a star toggle notifies the menu, the
 * toolbar row and any future consumer through the same subscription. The save
 * queue and revision counter moved out of the hook for the same reason: they
 * guard a single persisted document, so they must be single instances, not one
 * per component.
 */
const chartStyleFavoritesAtom = atom<ChartChartStyle[]>([]);

/**
 * Guards the one-time hydration (local cache read + cloud pull).
 *
 * Two components mount this hook; without the guard both would fire the cloud
 * request and race each other's `setFavorites`.
 */
let hydrationStarted = false;
let saveQueue: Promise<void> = Promise.resolve();
let revision = 0;

export function useChartStyleFavorites() {
  const favorites = useAtomValue(chartStyleFavoritesAtom);
  const setFavorites = useSetAtom(chartStyleFavoritesAtom);
  const authStatus = useAtomValue(authStatusAtom);
  const backendSession = useAtomValue(backendSessionAtom);
  const log = useSetAtom(logAtom);

  useEffect(() => {
    if (hydrationStarted) return;
    hydrationStarted = true;
    setFavorites(
      parseChartStyleFavorites(localStore.get<unknown>(CHART_STYLE_FAVORITES_KEY, [])),
    );
  }, [setFavorites]);

  useEffect(() => {
    if (authStatus !== "anonymous") return;
    localStore.remove(CHART_STYLE_FAVORITES_KEY);
    setFavorites([]);
  }, [authStatus, setFavorites]);

  useEffect(() => {
    if (authStatus === "anonymous" || !backendSession) return;
    let cancelled = false;
    const requestRevision = revision;
    void getFavoriteChartStyles()
      .then(({ styles }) => {
        if (cancelled || requestRevision !== revision) return;
        const normalized = parseChartStyleFavorites(styles);
        setFavorites(normalized);
        localStore.set(CHART_STYLE_FAVORITES_KEY, normalized);
      })
      .catch((error) => {
        if (cancelled) return;
        // Keep the local cache: a failed sync must not erase the stars the user
        // can already see, exactly like the interval hook.
        log(
          "warn",
          `Chart style favorites loaded from local cache: ${userFacingErrorMessage(error, "unknown error")}`,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [authStatus, backendSession, log, setFavorites]);

  const persist = useCallback(
    (values: readonly ChartChartStyle[]) => {
      const normalized = parseChartStyleFavorites(values);
      revision += 1;
      setFavorites(normalized);
      localStore.set(CHART_STYLE_FAVORITES_KEY, normalized);
      if (!backendSession) return;
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(() => replaceFavoriteChartStyles(normalized))
        .then(() => undefined)
        .catch((error) => {
          log(
            "error",
            `Chart style favorites sync failed: ${userFacingErrorMessage(error, "unknown error")}`,
          );
        });
    },
    [backendSession, log, setFavorites],
  );

  /**
   * Toggle one star.
   *
   * Mark-only by design (measured TradingView behaviour): the menu order is the
   * static catalogue, so starring never reorders, groups, or closes the menu.
   * What it *does* do is add or remove a toolbar quick-style button.
   */
  const toggleFavorite = useCallback(
    (id: ChartChartStyle) => {
      setFavorites((previous) => {
        const next = previous.includes(id)
          ? previous.filter((item) => item !== id)
          : [...previous, id];
        const normalized = parseChartStyleFavorites(next);
        revision += 1;
        localStore.set(CHART_STYLE_FAVORITES_KEY, normalized);
        if (backendSession) {
          saveQueue = saveQueue
            .catch(() => undefined)
            .then(() => replaceFavoriteChartStyles(normalized))
            .then(() => undefined)
            .catch((error) => {
              log(
                "error",
                `Chart style favorites sync failed: ${userFacingErrorMessage(error, "unknown error")}`,
              );
            });
        }
        return normalized;
      });
    },
    [backendSession, log, setFavorites],
  );

  return { favorites, toggleFavorite };
}

/**
 * Catalogue ids in menu order, exposed for tests and for the backend allow-list
 * parity check (backend/internal/settings/model.go `chartStyleIds`).
 */
export function chartStyleCatalogueOrder(): ChartChartStyle[] {
  return CHART_STYLE_MENU_GROUPS.flatMap((group) => [...group]);
}
