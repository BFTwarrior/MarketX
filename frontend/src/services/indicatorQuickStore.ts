import { localStore } from "./storage";
import type { IndicatorConfig } from "../types";
import { uid } from "../utils/id";

export interface SavedIndicatorTemplate {
  id: string;
  name: string;
  indicators: IndicatorConfig[];
  updatedAt: number;
}

const FAVORITE_TYPES_KEY = "marketlens.favorite-indicators.v1";
const INDICATOR_TEMPLATES_KEY = "marketlens.indicator-templates.v1";

export function loadFavoriteIndicatorTypes(): string[] {
  const parsed = localStore.get<unknown>(FAVORITE_TYPES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

export function toggleFavoriteIndicatorType(typeKey: string): string[] {
  const normalized = typeKey.trim();
  const current = loadFavoriteIndicatorTypes();
  const next = current.includes(normalized)
    ? current.filter((item) => item !== normalized)
    : [...current, normalized];
  localStore.set(FAVORITE_TYPES_KEY, next);
  return next;
}

export function loadSavedIndicatorTemplates(): SavedIndicatorTemplate[] {
  const parsed = localStore.get<unknown>(INDICATOR_TEMPLATES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is SavedIndicatorTemplate =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as SavedIndicatorTemplate).id === "string" &&
      typeof (item as SavedIndicatorTemplate).name === "string" &&
      Array.isArray((item as SavedIndicatorTemplate).indicators),
  );
}

export function saveIndicatorTemplate(
  name: string,
  indicators: readonly IndicatorConfig[],
): SavedIndicatorTemplate[] {
  const trimmed = name.trim();
  if (!trimmed || indicators.length === 0) return loadSavedIndicatorTemplates();
  const current = loadSavedIndicatorTemplates();
  const next: SavedIndicatorTemplate[] = [
    {
      id: uid("tpl"),
      name: trimmed,
      indicators: indicators.map((item) => ({
        ...item,
        chartScope: undefined,
      })),
      updatedAt: Date.now(),
    },
    ...current.filter((item) => item.name.toLowerCase() !== trimmed.toLowerCase()),
  ];
  localStore.set(INDICATOR_TEMPLATES_KEY, next);
  return next;
}

export function deleteIndicatorTemplate(id: string): SavedIndicatorTemplate[] {
  const next = loadSavedIndicatorTemplates().filter((item) => item.id !== id);
  localStore.set(INDICATOR_TEMPLATES_KEY, next);
  return next;
}
