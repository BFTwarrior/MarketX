"use client";

import { useId, type RefObject } from "react";
import { useSetAtom } from "jotai";
import { ArrowRight, Monitor, Radio, Rewind, X } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { tradeEntryCopy } from "@/i18n/tradeEntryCopy";
import { chooseTradeEntryAtom, type TradeEntryChoice } from "@/store/tradeEntryStore";
import styles from "./TradeEntryPanel.module.css";

export function TradeEntryPanel({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  const titleId = useId();
  const { language, t } = useI18n();
  const copy = tradeEntryCopy[language];
  const chooseEntry = useSetAtom(chooseTradeEntryAtom);
  const close = () => dialogRef.current?.close();
  const choose = (choice: TradeEntryChoice) => {
    close();
    chooseEntry(choice);
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-testid="trade-entry-panel"
      data-chart-ui
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className={styles.header}>
        <h2 id={titleId}>{t("workspace.trade")}</h2>
        <button type="button" className={styles.close} onClick={close} aria-label={t("common.close")}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className={styles.body}>
        <section className={styles.section}>
          <h3>{copy.practice}</h3>
          <button type="button" className={styles.option} onClick={() => choose("simulator")} data-testid="trade-entry-simulator">
            <Radio size={20} className={styles.icon} aria-hidden="true" />
            <span>
              <strong>{copy.simulator}</strong>
              <small>{copy.simulatorDescription}</small>
            </span>
            <ArrowRight size={16} className={styles.arrow} aria-hidden="true" />
          </button>
          <button type="button" className={styles.option} onClick={() => choose("replay")} data-testid="trade-entry-replay">
            <Rewind size={20} className={styles.icon} aria-hidden="true" />
            <span>
              <strong>{copy.replay}</strong>
              <small>{copy.replayDescription}</small>
            </span>
            <ArrowRight size={16} className={styles.arrow} aria-hidden="true" />
          </button>
        </section>

        <section className={styles.section}>
          <h3>{copy.broker}</h3>
          <button type="button" className={styles.option} onClick={() => choose("workbench")} data-testid="trade-entry-workbench">
            <Monitor size={20} className={styles.icon} aria-hidden="true" />
            <span>
              <strong>{copy.workbench}</strong>
              <small>{copy.workbenchDescription}</small>
            </span>
            <ArrowRight size={16} className={styles.arrow} aria-hidden="true" />
          </button>
        </section>
      </div>
    </dialog>
  );
}
