"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { inputClass } from "./continuousCopierControls";

export function SymbolMappingEditor({
  mapping,
  onChange,
}: {
  mapping: Record<string, string>;
  onChange: (mapping: Record<string, string>) => void;
}) {
  const { t } = useI18n();
  const [canonical, setCanonical] = useState("");
  const [venue, setVenue] = useState("");
  const entries = Object.entries(mapping);

  const add = () => {
    const key = canonical.trim().toUpperCase();
    const value = venue.trim();
    if (!key || !value) return;
    onChange({ ...mapping, [key]: value });
    setCanonical("");
    setVenue("");
  };

  const renameMapping = (source: string, value: string) => {
    const next = { ...mapping };
    delete next[source];
    const key = value.trim().toUpperCase();
    if (key) next[key] = mapping[source];
    onChange(next);
  };

  const removeMapping = (source: string) => {
    const next = { ...mapping };
    delete next[source];
    onChange(next);
  };

  return (
    <fieldset className="rounded-xl border border-terminal-border bg-terminal-panel/40 p-3">
      <legend className="px-1 text-xs font-semibold text-ink">
        {t("copier.continuous.symbolMapping")}
      </legend>
      <p className="text-xs leading-4 text-ink-faint">
        {t("copier.continuous.symbolMappingDescription")}
      </p>
      {entries.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {entries.map(([source, target]) => (
            <div
              key={source}
              className="grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_40px] items-center gap-2"
            >
              <input
                aria-label={t("copier.continuous.canonicalSymbolAria", {
                  symbol: source,
                })}
                value={source}
                onChange={(event) => renameMapping(source, event.target.value)}
                className={inputClass}
              />
              <span className="text-center text-ink-faint" aria-hidden="true">
                {t("copier.continuous.mappingTo")}
              </span>
              <input
                aria-label={t("copier.continuous.followerSymbolAria", {
                  symbol: source,
                })}
                value={target}
                onChange={(event) =>
                  onChange({ ...mapping, [source]: event.target.value })
                }
                className={inputClass}
              />
              <button
                type="button"
                aria-label={t("copier.continuous.removeMappingAria", {
                  symbol: source,
                })}
                onClick={() => removeMapping(source)}
                className="grid min-h-11 place-items-center rounded-lg border border-terminal-border text-ink-faint hover:border-bear/40 hover:text-bear focus-ring sm:min-h-9"
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <input
          aria-label={t("copier.continuous.newCanonicalAria")}
          value={canonical}
          onChange={(event) => setCanonical(event.target.value)}
          placeholder={t("copier.continuous.sourceSymbolPlaceholder")}
          className={inputClass}
        />
        <input
          aria-label={t("copier.continuous.newFollowerAria")}
          value={venue}
          onChange={(event) => setVenue(event.target.value)}
          placeholder={t("copier.continuous.followerSymbolPlaceholder")}
          className={inputClass}
        />
        <button
          type="button"
          onClick={add}
          disabled={!canonical.trim() || !venue.trim()}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-terminal-border-strong px-3 text-xs font-semibold text-ink-muted hover:border-brand/45 hover:text-brand disabled:opacity-40 focus-ring sm:min-h-9"
        >
          <Plus size={12} aria-hidden="true" />
          {t("copier.continuous.addMapping")}
        </button>
      </div>
    </fieldset>
  );
}
