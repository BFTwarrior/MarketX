"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { type AppLanguage } from "@/i18n/localization";
import { WatchlistSymbolSearchDialog } from "./WatchlistSymbolSearchDialog";
import {
  countCategories,
  filterSearchResults,
  type CategoryKey,
} from "./watchlistSearchModel";

export const ADD_ICON_PATH = "M14.5 13.5H23v1h-8.5V23h-1v-8.5H5v-1h8.5V5h1z";
export const CHECK_ICON_PATH =
  "M22.001 8.697 10.993 20.001l-4.997-5.35.73-.651 4.283 4.552L21.284 8z";

export interface WatchlistSymbolSearchProps {
  open: boolean;
  existing: string[];
  language: AppLanguage;
  onClose: () => void;
  onAdd: (ticker: string) => void;
}

export function WatchlistSymbolSearch({
  open,
  existing,
  language,
  onClose,
  onAdd,
}: WatchlistSymbolSearchProps) {
  const catalog = useMarketSymbols();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryKey>("all");
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCategory("all");
    const focus = scheduleSearchFocus(inputRef);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      focus.cancel();
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const available = useMemo(
    () => catalog.filter((symbol) => !existing.includes(symbol.id)),
    [catalog, existing],
  );
  const counts = useMemo(() => countCategories(available), [available]);
  const results = useMemo(
    () => filterSearchResults(available, category, query),
    [available, category, query],
  );

  if (!open) return null;
  return (
    <WatchlistSymbolSearchDialog
      inputRef={inputRef}
      language={language}
      query={query}
      category={category}
      counts={counts}
      results={results}
      onQueryChange={setQuery}
      onCategoryChange={setCategory}
      onClose={onClose}
      onAdd={onAdd}
    />
  );
}

function scheduleSearchFocus(inputRef: RefObject<HTMLInputElement | null>) {
  let frame = 0;
  let attempts = 0;
  const focus = () => {
    const input = inputRef.current;
    if (input) {
      input.focus();
      return;
    }
    if (attempts < 10) {
      attempts += 1;
      frame = requestAnimationFrame(focus);
    }
  };
  if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(focus);
  else focus();
  return {
    cancel: () => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    },
  };
}
