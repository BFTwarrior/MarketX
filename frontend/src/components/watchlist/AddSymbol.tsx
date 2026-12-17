"use client";

import { useState } from "react";
import { translate, type AppLanguage } from "@/i18n/localization";
import { WatchlistSymbolSearch } from "./WatchlistSymbolSearch";

export function AddSymbol({ language, onAdd, existing, readOnly }: {
  language: AppLanguage;
  onAdd: (ticker: string) => void;
  existing: string[];
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={translate(language, "watchlist.action.addSymbol")}
        aria-expanded={open}
        disabled={readOnly}
        onClick={() => setOpen(true)}
        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-ink transition-colors hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
      >
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path fill="currentColor" d="M7 13h7V6h1v7h7v1h-7v7h-1v-7H7v-1z" />
        </svg>
      </button>
      <WatchlistSymbolSearch
        open={open}
        existing={existing}
        language={language}
        onClose={() => setOpen(false)}
        onAdd={(ticker) => {
          onAdd(ticker);
          setOpen(false);
        }}
      />
    </>
  );
}
