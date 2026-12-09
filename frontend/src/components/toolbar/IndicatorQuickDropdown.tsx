"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookmarkPlus, Layers, Star, Trash2 } from "lucide-react";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import type { SavedIndicatorTemplate } from "@/services/indicatorQuickStore";
import type { CustomIndicatorScript } from "@/types";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";

type QuickTab = "indicators" | "templates";

const QUICK_DROPDOWN_WIDTH = 310;
const VIEWPORT_GUTTER = 8;

export interface IndicatorQuickDropdownProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  favoriteDefinitions: IndicatorRuntimeDefinition[];
  favoriteScripts: CustomIndicatorScript[];
  templates: SavedIndicatorTemplate[];
  hasActiveIndicators: boolean;
  onAddDefinition: (definition: IndicatorRuntimeDefinition) => void;
  onAddScript: (script: CustomIndicatorScript) => void;
  onRemoveFavoriteType: (typeKey: string) => void;
  onRemoveFavoriteScript: (scriptId: string) => void;
  onApplyTemplate: (template: SavedIndicatorTemplate) => void;
  onSaveTemplate: (name: string) => void;
  onDeleteTemplate: (id: string) => void;
}

/** TradingView-style `indicators ∨` quick popover with `Indicators | Templates` tabs. */
export function IndicatorQuickDropdown({
  open,
  anchorRef,
  onClose,
  favoriteDefinitions,
  favoriteScripts,
  templates,
  hasActiveIndicators,
  onAddDefinition,
  onAddScript,
  onRemoveFavoriteType,
  onRemoveFavoriteScript,
  onApplyTemplate,
  onSaveTemplate,
  onDeleteTemplate,
}: IndicatorQuickDropdownProps) {
  const { t, indicatorDisplayName } = useI18n();
  const [tab, setTab] = useState<QuickTab>("indicators");
  const [templateName, setTemplateName] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    if (anchor) {
      const rect = anchor.getBoundingClientRect();
      const triggerRect = anchor
        .querySelector<HTMLElement>('[data-toolbar-control="indicators-caret"]')
        ?.getBoundingClientRect();
      const preferredLeft = triggerRect?.left ?? rect.left;
      const maxLeft = window.innerWidth - QUICK_DROPDOWN_WIDTH - VIEWPORT_GUTTER;
      const left = Math.max(VIEWPORT_GUTTER, Math.min(maxLeft, preferredLeft));
      setCoords({ top: rect.bottom, left });
    }
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) {
        return;
      }
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorRef, onClose, open]);

  if (!open || typeof document === "undefined" || !coords) return null;

  const hasFavorites = favoriteDefinitions.length > 0 || favoriteScripts.length > 0;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t("drawing.indicators")}
      data-indicator-quick-dropdown=""
      style={{ top: coords.top, left: coords.left, maxWidth: "calc(100vw - 16px)" }}
      className="fixed z-950 w-[310px] min-h-[212px] overflow-hidden rounded-xl border border-terminal-border-strong bg-terminal-panel pt-[5px] pb-[5px] shadow-floating"
    >
      <div className="grid h-10 shrink-0 grid-cols-2 items-center border-b border-terminal-border bg-terminal-panel-2 px-1">
        <button
          type="button"
          onClick={() => setTab("indicators")}
          className={cn(
            "h-8 rounded-lg text-sm transition-colors",
            tab === "indicators"
              ? "bg-terminal-panel font-semibold text-ink shadow-xs"
              : "text-ink-muted hover:text-ink",
          )}
        >
          {t("indicatorMenu.quickTabIndicators")}
        </button>
        <button
          type="button"
          onClick={() => setTab("templates")}
          className={cn(
            "h-8 rounded-lg text-sm transition-colors",
            tab === "templates"
              ? "bg-terminal-panel font-semibold text-ink shadow-xs"
              : "text-ink-muted hover:text-ink",
          )}
        >
          {t("indicatorMenu.quickTabTemplates")}
        </button>
      </div>

      {tab === "indicators" ? (
        <div className="max-h-[320px] overflow-auto p-1.5">
          {!hasFavorites && (
            <div className="flex min-h-[148px] items-center justify-center px-3 text-center text-sm text-ink-muted">
              {t("indicatorMenu.noFavoriteIndicators")}
            </div>
          )}
          {favoriteDefinitions.map((def) => {
            const name = indicatorDisplayName(def.type, def.name);
            return (
              <div
                key={`fav-def:${def.type}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onAddDefinition(def);
                  onClose();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onAddDefinition(def);
                  onClose();
                }}
                className="group flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-ink transition-colors hover:bg-terminal-hover"
              >
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <button
                  type="button"
                  tabIndex={-1}
                  title={t("indicatorMenu.removeFromFavorites")}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveFavoriteType(def.type);
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-choch hover:bg-terminal-pressed"
                >
                  <Star size={14} fill="currentColor" />
                </button>
              </div>
            );
          })}
          {favoriteScripts.map((script) => (
            <div
              key={`fav-script:${script.id}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                onAddScript(script);
                onClose();
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onAddScript(script);
                onClose();
              }}
              className="group flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-ink transition-colors hover:bg-terminal-hover"
            >
              <span className="min-w-0 flex-1 truncate">{script.name}</span>
              <button
                type="button"
                tabIndex={-1}
                title={t("indicatorMenu.removeFromFavorites")}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemoveFavoriteScript(script.id);
                }}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-choch hover:bg-terminal-pressed"
              >
                <Star size={14} fill="currentColor" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="max-h-[340px] overflow-auto p-2">
          {hasActiveIndicators && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!templateName.trim()) return;
                onSaveTemplate(templateName);
                setTemplateName("");
              }}
              className="mb-2 flex items-center gap-1.5 border-b border-terminal-border pb-2"
            >
              <input
                value={templateName}
                onChange={(event) => setTemplateName(event.target.value)}
                placeholder={t("indicatorMenu.saveTemplatePlaceholder")}
                className="h-8 min-w-0 flex-1 rounded-lg border border-terminal-border bg-terminal-panel-2 px-2.5 text-xs text-ink outline-hidden focus:border-brand"
              />
              <button
                type="submit"
                disabled={!templateName.trim()}
                title={t("indicatorMenu.saveTemplate")}
                className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <BookmarkPlus size={14} />
              </button>
            </form>
          )}
          {templates.length === 0 ? (
            <div className="flex min-h-[144px] items-center justify-center px-3 text-center text-sm text-ink-muted">
              {t("indicatorMenu.noTemplates")}
            </div>
          ) : (
            templates.map((template) => (
              <div
                key={template.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onApplyTemplate(template);
                  onClose();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onApplyTemplate(template);
                  onClose();
                }}
                className="group flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-ink transition-colors hover:bg-terminal-hover"
              >
                <Layers size={14} className="shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1 truncate">{template.name}</span>
                <span className="text-xs text-ink-faint">
                  {template.indicators.length}
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  title={t("indicatorMenu.deleteTemplate")}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDeleteTemplate(template.id);
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted opacity-0 transition-opacity hover:bg-terminal-pressed hover:text-bear group-hover:opacity-100"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
