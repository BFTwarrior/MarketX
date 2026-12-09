"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDialogLifecycle } from "@/components/ui/PlatformDialog";
import { useI18n } from "@/hooks/useI18n";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { layoutSortModes, selectLayoutRows, type LayoutSortMode } from "./savedLayoutList";
import styles from "./SavedLayoutListDialog.module.css";

type Props = {
  rows: readonly BackendLayout[];
  activeId?: string;
  favorites: readonly string[];
  sort: LayoutSortMode;
  onSort: (sort: LayoutSortMode) => void;
  onFavorite: (id: string) => void;
  onOpen: (row: BackendLayout) => void;
  onRemove?: (row: BackendLayout) => void;
  onClose: () => void;
};

export function SavedLayoutListDialog(props: Props) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const titleId = useId();
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } = useDraggableDialog();
  const searchRef = useRef<HTMLInputElement>(null);
  const [sortExpanded, setSortExpanded] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  useDialogLifecycle(() => {
    if (sortExpanded) {
      setSortExpanded(false);
      sortTriggerRef.current?.focus();
    } else props.onClose();
  }, searchRef, dialogRef);

  useEffect(() => {
    if (!sortExpanded) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !sortRef.current?.contains(event.target)) setSortExpanded(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [sortExpanded]);

  if (typeof document === "undefined") return null;
  const rows = selectLayoutRows(props.rows, query, props.sort, locale);
  const sortMenuId = `${titleId}-sort`;
  return createPortal(
    <div className={styles.overlay} data-chart-ui data-platform-dialog role="presentation"
      onPointerDown={(event) => { if (event.target === event.currentTarget) props.onClose(); }}>
      <div ref={dialogRef} style={dialogStyle} role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog}
        onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <header {...dragHandleProps} className={`${styles.header} ${dragHandleClassName}`}>
          <h2 id={titleId}>{t("savedLayout.listTitle")}</h2>
          <button type="button" className={styles.iconButton} onClick={props.onClose} aria-label={t("common.close")}><LayoutListCloseIcon /></button>
        </header>
        <div className={styles.search}>
          <label className={styles.searchField}>
            <LayoutListSearchIcon />
            <input ref={searchRef} type="search" value={query} aria-label={t("savedLayout.search")}
              placeholder={t("common.search")} onChange={(event) => {
                setQuery(event.target.value);
                setSortExpanded(false);
              }} />
          </label>
          {query !== "" && <button type="button" className={styles.clearSearch} aria-label={t("savedLayout.clearSearch")}
            onClick={(event) => { setQuery(""); if (event.detail === 0) searchRef.current?.focus(); }}>
            <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
              <circle cx="9" cy="9" r="8" fill="currentColor" />
              <path d="m5.52 5.52 6.96 6.96m0-6.96-6.96 6.96"
                stroke="var(--list-surface)" strokeWidth="1.47" />
            </svg>
          </button>}
        </div>
        {rows.length > 0 ? <>
          <div className={styles.columns}>
            <span>{t("savedLayout.name")}</span>
            <div ref={sortRef} className={styles.sort}>
              <button ref={sortTriggerRef} type="button" className={styles.iconButton} aria-expanded={sortExpanded}
                aria-controls={sortExpanded ? sortMenuId : undefined} aria-label={t("savedLayout.sort")}
                onClick={() => setSortExpanded((value) => !value)}><LayoutSortIcon mode={props.sort} /></button>
              {sortExpanded && <div id={sortMenuId} className={styles.sortOptions} role="group" aria-label={t("savedLayout.sort")}>
                {layoutSortModes.map((mode) => <button type="button" key={mode} aria-pressed={mode === props.sort}
                  onClick={() => { props.onSort(mode); setSortExpanded(false); sortTriggerRef.current?.focus(); }}><LayoutSortIcon mode={mode} expanded />{t(`savedLayout.sort.${mode}`)}</button>)}
              </div>}
            </div>
          </div>
          <ul className={styles.rows}>
            {rows.map((row) => <LayoutRow key={row.id} row={row} active={row.id === props.activeId}
              favorite={props.favorites.includes(row.id)} onOpen={props.onOpen} onFavorite={props.onFavorite} onRemove={props.onRemove} />)}
          </ul>
        </> : <LayoutSearchEmpty message={t(query.trim() ? "savedLayout.noMatches" : "savedLayout.empty")} />}
      </div>
    </div>,
    document.body,
  );
}

function LayoutSearchEmpty({ message }: { message: string }) {
  return <div className={styles.empty} role="status">
    <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">
      <path fill="currentColor" d="M60.05 8c7.12 0 13.17 3.59 15.7 8.68C86.02 19.32 93 24.48 93 30.4c0 4.73-4.44 8.96-11.46 11.81L116 112h-4.44L77.75 43.56A62 62 0 0 1 60 46a61 61 0 0 1-19.16-2.9L9.4 112H5l32.11-70.36C30.88 38.81 27 34.83 27 30.41c0-5.93 6.98-11.1 17.27-13.74C46.82 11.58 52.92 8 60.05 8m7.83 49c.44 0 .97 2.05.88 4.12q.51-.11 1.02-.12c.97 0 1.94.32 2.77.89l1.12.76 3.34.96a5.52 5.52 0 0 1 .76 10.32l-3.14 1.44-.18 2.01a19 19 0 0 1-2.17 7.24l-.7 1.29 2.48 7.53.56 1.68-7.32 3.44-.98-1.24-4.35-5.47-8 3.76a14 14 0 0 1-.72 1.5l-.18.33 1.93 6.98-7.8 3.58-11.72-21.88a5.1 5.1 0 0 0-.94 5.72l3.06 6.5-3.62 1.66-3.06-6.46A9.1 9.1 0 0 1 34.1 82.1a3.4 3.4 0 0 1 1.9-2.54l23.2-10.89-2.2-4.88c2.1-.3 4.21-.6 6.34-.76a13 13 0 0 0 4.2-5.5q.15-.53.34-.52m2.42 8.2a1 1 0 0 0-1.06-.05l-2.63 1.5-.46.27h-.54c-.77 0-1.78.06-2.74.15l1.65 3.51L38.3 82.9l10.65 19.86 1.2-.57L49 97.65l-.19-.77.38-.69.56-1.02A10 10 0 0 0 51 90.34V86h4v4.71L63.13 87l.99 1.12 4.35 5.47 1.24-.58-2.19-6.67-.27-.81.4-.76 1.1-2.04a15 15 0 0 0 1.71-5.71l.3-3.17.1-1.15 1.06-.49 4.19-1.91a1.52 1.52 0 0 0-.21-2.84l-3.65-1.06-.3-.09-.27-.18zM43.03 21.17q-2.55.8-4.65 1.8C32.74 25.64 31 28.54 31 30.4c0 1.86 1.74 4.75 7.37 7.41C43.7 40.34 51.34 42 60 42s16.3-1.66 21.63-4.18c5.63-2.66 7.37-5.55 7.37-7.41s-1.74-4.77-7.38-7.43a36 36 0 0 0-4.65-1.8q.03.4.03.8l-.01.3C76.7 25.57 72.12 30 60.05 30 49.25 30 43.2 25.9 43 22.15v-.18q0-.4.03-.79M60 34a2 2 0 1 1 0 4 2 2 0 0 1 0-4m-22-6a2 2 0 1 1 0 4 2 2 0 0 1 0-4m44 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4M60.05 12c-7.96 0-13 5.13-13.05 9.92 0-.05.16.83 2.29 1.95C51.46 25.04 55.04 26 60.05 26c5.78 0 9.24-1.1 11.1-2.21 1.67-1 1.83-1.8 1.85-1.85l-.01-.42c-.3-4.69-5.24-9.52-12.94-9.52" />
    </svg>
    <span>{message}</span>
  </div>;
}

function LayoutListCloseIcon() {
  return <svg width="18" height="18" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="m1.5 1.5 11 11m0-11-11 11" stroke="currentColor" strokeWidth="1.2" />
  </svg>;
}

function LayoutListSearchIcon() {
  return <svg width="28" height="28" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">
    <path d="M12.182 4a8.18 8.18 0 0 1 6.29 13.412l5.526 5.525-1.06 1.06-5.527-5.525A8.182 8.182 0 1 1 12.182 4Zm0 1.5a6.681 6.681 0 1 0 0 13.363 6.681 6.681 0 0 0 0-13.363Z" />
  </svg>;
}

function LayoutSortIcon({ mode, expanded }: { mode: LayoutSortMode; expanded?: boolean }) {
  const descending = mode === "nameDesc" || mode === "modifiedDesc";
  if (expanded) return <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M19.5 18.5h-3M21.5 13.5h-5M23.5 8.5h-7M8.5 7v13.5" />
    <path d={descending ? "m4.5 16.5 4 4 4-4" : "m4.5 11 4-4 4 4"} />
  </svg>;
  return <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
    <path d="M10 5h6v1h-6zm0 4h5v1h-5zm0 4h4v1h-4z" />
    <path d="M5 4v9.05l-2-2.06-.7.7L5.5 15l3.2-3.32-.7-.7-2 2.07V4z" transform={descending ? undefined : "translate(0 19) scale(1 -1)"} />
  </svg>;
}

function LayoutListStarIcon({ favorite }: { favorite: boolean }) {
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="m9 2.13 1.903 3.855.116.236.26.038 4.255.618-3.079 3.001-.188.184.044.259.727 4.237L9 12.434l-4.038 2.123.727-4.237.044-.26-.188-.183-3.079-3.001 4.255-.618.26-.038.116-.236Z"
      fill={favorite ? "currentColor" : "none"} stroke="currentColor" />
  </svg>;
}

function LayoutListRemoveIcon() {
  return <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
    <path d="M12 4h3v1h-1.04l-.88 9.64a1.5 1.5 0 0 1-1.5 1.36H6.42a1.5 1.5 0 0 1-1.5-1.36L4.05 5H3V4h3v-.5C6 2.67 6.67 2 7.5 2h3c.83 0 1.5.67 1.5 1.5V4ZM7.5 3a.5.5 0 0 0-.5.5V4h4v-.5a.5.5 0 0 0-.5-.5h-3ZM5.05 5l.87 9.55a.5.5 0 0 0 .5.45h5.17a.5.5 0 0 0 .5-.45L12.94 5h-7.9Z" />
  </svg>;
}

function LayoutRow({ row, active, favorite, onOpen, onFavorite, onRemove }: Pick<Props, "onOpen" | "onFavorite" | "onRemove"> & {
  row: BackendLayout; active: boolean; favorite: boolean;
}) {
  const { language, locale, t } = useI18n();
  const symbol = row.symbol?.split(":").at(-1);
  const period = row.timeframe === "1D" ? t("savedLayout.daily") : row.timeframe;
  const date = new Date(row.updatedAt);
  const when = Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(locale, {
    year: "numeric", month: language === "zh" || language === "zh-TW" ? "long" : "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
  const metadata = [symbol, period].filter(Boolean).join(", ");
  return <li className={styles.row} data-active={active}>
    <button type="button" aria-label={t("savedLayout.favorite")} aria-pressed={favorite} onClick={() => onFavorite(row.id)} className={styles.rowAction}>
      <LayoutListStarIcon favorite={favorite} />
    </button>
    <button type="button" aria-current={active || undefined} onClick={() => onOpen(row)} className={styles.rowMain}>
      <span>{row.state.layoutNameEmoji && `${row.state.layoutNameEmoji} `}{row.name}</span><small>{[metadata, when ? `(${when})` : ""].filter(Boolean).join(" ")}</small>
    </button>
    <button type="button" aria-label={t("savedLayout.remove")} disabled={!onRemove} onClick={() => onRemove?.(row)} className={styles.rowAction}>
      <LayoutListRemoveIcon />
    </button>
  </li>;
}
