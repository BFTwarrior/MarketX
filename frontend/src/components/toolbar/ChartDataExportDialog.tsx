"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { useI18n } from "@/hooks/useI18n";
import { chartDataExportCopy } from "@/i18n/chartDataExportCopy";
import { candlesAtom, symbolAtom, timeframeAtom } from "@/store/chartStore";
import { download } from "@/services/exporters";
import { useDialogLifecycle } from "@/components/ui/PlatformDialog";
import {
  DEFAULT_CHART_EXPORT_FORMAT,
  buildChartDataCsv,
  formatExportInterval,
  moveChartExportFormatHighlight,
  type ChartExportFormat,
} from "./chartDataExportModel";
import styles from "./ChartDataExportDialog.module.css";

export function ChartDataExportDialog({ onClose }: { onClose: () => void }) {
  const { language, t } = useI18n();
  const copy = chartDataExportCopy[language];
  const candles = useAtomValue(candlesAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const [format, setFormat] = useState<ChartExportFormat>(DEFAULT_CHART_EXPORT_FORMAT);
  // Arrow keys preview a highlight; only Enter or an option click commits the format.
  const [draftFormat, setDraftFormat] = useState<ChartExportFormat>(DEFAULT_CHART_EXPORT_FORMAT);
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const formatId = useId();
  const listId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const formatRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  useDialogLifecycle(onClose, closeRef, dialogRef);

  useEffect(() => {
    if (expanded) listboxRef.current?.focus();
  }, [expanded]);

  const selectFormat = (value: ChartExportFormat) => {
    setFormat(value);
    setDraftFormat(value);
    setExpanded(false);
    formatRef.current?.focus();
  };
  const onFormatKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) {
        setDraftFormat(format);
        setExpanded(true);
      } else {
        setDraftFormat((value) => moveChartExportFormatHighlight(value, event.key === "ArrowUp" ? "up" : "down"));
      }
    }
  };
  // Escape remains owned by the shared dialog lifecycle, matching the reference close behavior.
  const onListboxKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setDraftFormat((value) => moveChartExportFormatHighlight(value, event.key === "ArrowUp" ? "up" : "down"));
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectFormat(draftFormat);
    }
  };
  const exportData = () => {
    const filename = `${symbol.replace(/[^\w.-]+/g, "_")}_${timeframe}.csv`;
    download(filename, buildChartDataCsv(candles, format), "text/csv;charset=utf-8");
    onClose();
  };
  if (typeof document === "undefined") return null;

  // The reference uses a clear overlay and its own compact dialog, not the generic blurred modal.
  return createPortal(
    <div className={styles.overlay} data-chart-ui data-chart-export-dialog
      onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={styles.dialog} onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => { if (!(event.target as Element).closest(`.${styles.formatRow}`)) setExpanded(false); }}>
        <h2 id={titleId} className={styles.title}>{copy.title}</h2>
        <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label={t("common.close")}>
          <svg aria-hidden="true" viewBox="0 0 17 17" width="18" height="18" fill="currentColor">
            <path d="m.58 1.42.82-.82 15 15-.82.82z" /><path d="m.58 15.58 15-15 .82.82-15 15z" />
          </svg>
        </button>
        <div className={styles.body}>
          <p className={styles.description}>{copy.description}</p>
          <div className={styles.row}>
            <span className={styles.label}>{copy.chart}</span>
            <button type="button" disabled className={styles.field}>{symbol}, {formatExportInterval(timeframe)}</button>
          </div>
          <div className={`${styles.row} ${styles.formatRow}`}>
            <span id={formatId} className={styles.label}>{copy.timeFormat}</span>
            <button ref={formatRef} type="button" className={styles.field} aria-labelledby={formatId}
              aria-haspopup="listbox" aria-expanded={expanded} aria-controls={listId}
              onClick={() => {
                if (expanded) setExpanded(false);
                else {
                  setDraftFormat(format);
                  setExpanded(true);
                }
              }} onKeyDown={onFormatKeyDown}>
              {copy[format]}
              <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18" fill="currentColor">
                <path d="M3.92 7.83 9 12.29l5.08-4.46-1-1.13L9 10.29l-4.09-3.6-.99 1.14Z" />
              </svg>
            </button>
            {expanded && <div ref={listboxRef} id={listId} className={styles.options} role="listbox"
              aria-labelledby={formatId} tabIndex={0} onKeyDown={onListboxKeyDown}>
              {(["iso", "unix"] as const).map((value) => (
                <button key={value} type="button" role="option" tabIndex={-1} aria-selected={draftFormat === value}
                  className={styles.option} onClick={() => selectFormat(value)}>{copy[value]}</button>
              ))}
            </div>}
          </div>
        </div>
        <div className={styles.footer}>
          <button type="button" onClick={onClose}><span className={styles.buttonText}><span>{t("common.cancel")}</span></span></button>
          <button type="button" disabled={candles.length === 0} onClick={exportData} className={styles.primary}><span className={styles.buttonText}><span>{copy.download}</span></span></button>
        </div>
      </div>
    </div>, document.body,
  );
}
