"use client";

import { useEffect, useRef } from "react";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import {
  WatchlistSectionRowContent,
  type SectionRowProps,
} from "./WatchlistSectionRowContent";

export { AddSymbol } from "./AddSymbol";
export { HeaderCell, WatchlistGroupRow } from "./WatchlistHeaderRows";
export { WatchlistListMenuRow, WatchlistMenuRow } from "./WatchlistMenuRows";
export { WatchRow } from "./WatchlistSymbolRow";

export function SectionRow(props: SectionRowProps) {
  const copy = WATCHLIST_COPY[useAtomValue(appLanguageAtom)];
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!props.editing) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [props.editing]);
  return (
    <WatchlistSectionRowContent
      {...props}
      copy={copy}
      inputRef={inputRef}
    />
  );
}
