"use client";

import { useEffect, useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { fmtPrice } from "@/utils/format";
import type { Candle } from "@/types";

export function ChartDataTable({ candles, symbol, precision, onClose }: {
  candles: readonly Candle[];
  symbol: string;
  precision: number;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const formatTime = useMemo(() => new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }), [locale]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const rows = candles.slice(-500).reverse();
  return (
    <section data-chart-ui className="absolute inset-0 z-60 flex flex-col bg-terminal-panel text-ink" aria-label={t("chartParity.table")}>
      <header className="flex items-center gap-3 border-b border-terminal-border p-2 text-sm">
        <button type="button" className="rounded p-2 hover:bg-terminal-hover focus-ring" aria-label={t("chartParity.back")} onClick={onClose}><ArrowLeft size={17} /></button>
        <span>{symbol} · {t("chartParity.table")}</span>
      </header>
      <div className="min-h-0 overflow-auto">
        <table aria-label={t("chartParity.table")} className="w-full text-right text-sm tabular-nums">
          <thead className="sticky top-0 bg-terminal-panel">
            <tr>{[t("chartParity.time"), t("chart.ohlc.open"), t("chart.ohlc.high"), t("chart.ohlc.low"), t("chart.ohlc.close"), t("chartParity.volume")].map((label) => <th className="px-3 py-2 font-medium" scope="col" key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>{rows.map((candle) => <tr key={candle.time} className="border-t border-terminal-border hover:bg-terminal-hover">
            <td className="px-3 py-2">{formatTime.format(candle.time * 1000)}</td>
            {[candle.open, candle.high, candle.low, candle.close].map((price, index) => <td className="px-3 py-2" key={index}>{fmtPrice(price, precision)}</td>)}
            <td className="px-3 py-2">{candle.volume.toLocaleString(locale)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
