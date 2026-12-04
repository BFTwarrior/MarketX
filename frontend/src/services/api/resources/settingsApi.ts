import { getJson, patchJson, putJson } from "../client";

export type SettingsSection = Record<string, unknown>;

export interface SettingsDocument {
  ui: SettingsSection;
  smc: SettingsSection;
  chart: SettingsSection;
  notifications: SettingsSection;
}

export type SettingsPatch = Partial<SettingsDocument>;

export interface FavoriteTimeframesResponse {
  timeframes: string[];
}

export async function getSettings(): Promise<SettingsDocument> {
  return getJson<SettingsDocument>("settings");
}

export async function replaceSettings(
  settings: SettingsDocument,
): Promise<SettingsDocument> {
  return putJson<SettingsDocument>("settings", settings);
}

export async function patchSettings(
  patch: SettingsPatch,
): Promise<SettingsDocument> {
  return patchJson<SettingsDocument>("settings", patch);
}

export async function getFavoriteTimeframes(): Promise<FavoriteTimeframesResponse> {
  return getJson<FavoriteTimeframesResponse>("settings/chart/favorite-timeframes");
}

export async function replaceFavoriteTimeframes(
  timeframes: string[],
): Promise<FavoriteTimeframesResponse> {
  return putJson<FavoriteTimeframesResponse>("settings/chart/favorite-timeframes", {
    timeframes,
  });
}

export interface FavoriteChartStylesResponse {
  styles: string[];
}

/**
 * Starred chart styles, mirroring the interval favourites above.
 *
 * Both star columns behave identically in the UI (mark only — no reordering, no
 * grouping, no menu close), so they share one storage contract: a single chart
 * settings document, one owner, one cross-device sync path.
 */
export async function getFavoriteChartStyles(): Promise<FavoriteChartStylesResponse> {
  return getJson<FavoriteChartStylesResponse>("settings/chart/favorite-chart-styles");
}

export async function replaceFavoriteChartStyles(
  styles: string[],
): Promise<FavoriteChartStylesResponse> {
  return putJson<FavoriteChartStylesResponse>("settings/chart/favorite-chart-styles", {
    styles,
  });
}
