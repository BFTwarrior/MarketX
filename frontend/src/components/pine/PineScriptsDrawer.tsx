"use client";

import type { RefObject } from "react";
import { Edit3, Search, Star, Trash2, X } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import type { CustomIndicatorScript } from "@/types";
import { cn } from "@/utils/cn";

export interface PineScriptsDrawerProps {
  scripts: CustomIndicatorScript[];
  activeScriptId: string | null;
  title: string;
  query: string;
  renameInputRef: RefObject<HTMLInputElement | null>;
  onTitleChange: (title: string) => void;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onToggleFavorite: (scriptId: string) => void;
  onLoad: (script: CustomIndicatorScript) => void;
  onAdd: (script: CustomIndicatorScript) => void;
  onDelete: (script: CustomIndicatorScript) => void;
}

/** Saved Pine script library drawer shown over the editor body. */
export function PineScriptsDrawer({
  scripts,
  activeScriptId,
  title,
  query,
  renameInputRef,
  onTitleChange,
  onQueryChange,
  onClose,
  onToggleFavorite,
  onLoad,
  onAdd,
  onDelete,
}: PineScriptsDrawerProps) {
  const { t } = useI18n();

  return (
    <div
      className="absolute inset-x-0 bottom-0 top-[76px] z-30 flex flex-col border-t border-terminal-border bg-terminal-panel"
      data-pine-script-library
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-terminal-border px-3 text-xs font-semibold text-ink">
        <span>{t("pine.myScripts")}</span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink"
          title={t("pine.closeLibrary")}
          aria-label={t("pine.closeLibrary")}
        >
          <X size={14} />
        </button>
      </div>
      <div className="space-y-2 border-b border-terminal-border px-3 py-2">
        <input
          ref={renameInputRef}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder={t("pine.untitled")}
          aria-label={t("pine.scriptName")}
          className="h-8 w-full rounded-lg border border-terminal-border bg-terminal-bg px-2.5 text-xs text-ink outline-hidden placeholder:text-ink-faint focus:border-brand"
        />
        <div className="flex h-8 items-center gap-2 rounded-lg border border-terminal-border-strong bg-terminal-bg px-2.5">
          <Search size={14} className="text-ink-faint" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t("pine.search")}
            aria-label={t("pine.searchScripts")}
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-ink outline-hidden placeholder:text-ink-muted"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-1">
        {scripts.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-ink-muted">
            {t("pine.noSavedScripts")}
          </div>
        ) : (
          scripts.map((script) => (
            <div
              key={script.id}
              className={cn(
                "group rounded-sm px-2 py-2 text-xs text-ink transition-colors hover:bg-terminal-hover",
                script.id === activeScriptId && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
              )}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(script.id)}
                  className={cn(
                    "shrink-0 rounded-sm p-0.5 text-ink-muted hover:text-choch",
                    script.favorite && "text-choch",
                  )}
                  title={t("pine.favorite")}
                  aria-label={t("pine.favorite")}
                >
                  <Star size={13} fill={script.favorite ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  onClick={() => onLoad(script)}
                  className="min-w-0 flex-1 truncate text-left font-semibold hover:text-brand"
                  title={script.name}
                >
                  {script.name}
                </button>
              </div>
              <div className="mt-1 flex items-center gap-1 pl-5">
                <button
                  type="button"
                  onClick={() => onAdd(script)}
                  className="rounded-sm bg-brand px-2 py-0.5 text-2xs font-semibold text-white hover:bg-brand/80"
                >
                  {t("pine.add")}
                </button>
                <button
                  type="button"
                  onClick={() => onLoad(script)}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-ink-muted hover:bg-terminal-hover hover:text-ink"
                  title={t("pine.edit")}
                  aria-label={t("pine.edit")}
                >
                  <Edit3 size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(script)}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-ink-muted hover:bg-bear/10 hover:text-bear"
                  title={t("pine.delete")}
                  aria-label={t("pine.delete")}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
