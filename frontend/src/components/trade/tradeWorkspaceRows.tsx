"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Gauge } from "lucide-react";
import type {
  CopyRoutePreview,
  CopyTargetDraft,
  ExecutionAccountSummary,
} from "@/types/execution";
import {
  getExecutionInstruments,
  upsertExecutionSymbolMapping,
  type ExecutionAccountInstrumentsWire,
} from "@/services/api/resources/executionApi";
import { cn } from "@/utils/cn";
import { useI18n } from "@/hooks/useI18n";
import { copyPreviewReasonKey, formatLot } from "./tradeWorkspaceModel";

/**
 * Presentational rows for the trade workspace: the copy-target route preview,
 * the symbol-mapping selector, a metric tile, and a workspace tab button.
 *
 * Extracted from `TradeWorkspace.tsx` so that file holds the workspace shell's
 * layout and data flow, while a single row's markup lives here.
 *
 * Rule for future work: presentational only — props in, markup out.
 */

export function TargetRoutePreview({
  target,
  preview,
  error,
}: {
  target: CopyTargetDraft;
  preview?: CopyRoutePreview;
  error: string | null;
}) {
  const { t } = useI18n();
  let detail = t("copier.oneShot.routeDisabled");
  let tone = "text-ink-faint";
  if (target.enabled) {
    if (error) {
      detail = error;
      tone = "text-bear";
    } else if (target.allocationMode === "riskPercent") {
      detail = t("copier.oneShot.rustSizing");
      tone = "text-brand";
    } else if (preview?.status === "ready") {
      detail = t("copier.oneShot.previewValue", {
        quantity: formatLot(preview.quantity),
      });
      tone = "text-bull";
    } else if (preview?.status === "waiting") {
      detail = t("copier.oneShot.previewReady");
      tone = "text-amber-300";
    } else if (preview?.status === "blocked") {
      detail = t(copyPreviewReasonKey(preview.reason));
      tone = "text-bear";
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
        <Gauge size={14} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <strong className="block text-xs uppercase tracking-wide text-ink-faint">
          {t("copier.oneShot.preview")}
        </strong>
        <span className={cn("mt-0.5 block text-xs font-semibold", tone)}>
          {detail}
        </span>
      </span>
    </div>
  );
}


export function SymbolMappingSelector({
  account,
  canonicalSymbol,
}: {
  account: ExecutionAccountSummary;
  canonicalSymbol: string;
}) {
  const { t } = useI18n();
  const [registry, setRegistry] =
    useState<ExecutionAccountInstrumentsWire | null>(null);
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "saving" | "error">(
    "loading",
  );

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    void getExecutionInstruments(account.id)
      .then((next) => {
        if (cancelled) return;
        setRegistry(next);
        const mapping = next.mappings.find(
          (item) =>
            item.canonicalSymbol.toUpperCase() === canonicalSymbol.toUpperCase(),
        );
        setValue(mapping?.venueSymbol ?? "");
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [account.id, canonicalSymbol]);

  const save = async (venueSymbol: string) => {
    setValue(venueSymbol);
    if (!venueSymbol) return;
    setStatus("saving");
    try {
      const mapping = await upsertExecutionSymbolMapping({
        accountId: account.id,
        canonicalSymbol,
        venueSymbol,
      });
      setRegistry((current) =>
        current
          ? {
              ...current,
              mappings: [
                ...current.mappings.filter(
                  (item) =>
                    item.canonicalSymbol.toUpperCase() !==
                    canonicalSymbol.toUpperCase(),
                ),
                mapping,
              ],
            }
          : current,
      );
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  };

  return (
    <label className="flex min-w-0 items-center gap-2">
      <select
        aria-label={t("copier.symbol.aria", {
          symbol: canonicalSymbol,
          account: account.label,
        })}
        value={value}
        disabled={status === "loading" || status === "saving"}
        onChange={(event) => void save(event.target.value)}
        className="h-11 min-w-0 flex-1 rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-base text-ink outline-hidden focus:border-brand disabled:opacity-60 lg:h-8 lg:text-xs"
      >
        <option value="">
          {status === "loading"
            ? t("copier.symbol.loading")
            : status === "error"
              ? t("copier.symbol.retry")
              : t("copier.symbol.select")}
        </option>
        {(registry?.instruments ?? []).map((instrument) => (
          <option
            key={instrument.venueSymbol}
            value={instrument.venueSymbol}
            disabled={!instrument.tradeAllowed}
          >
            {instrument.venueSymbol}
            {instrument.tradeAllowed
              ? ""
              : ` (${t("copier.symbol.notTradable")})`}
          </option>
        ))}
      </select>
      <span
        className={cn(
          "w-10 shrink-0 text-right text-xs uppercase",
          status === "error" ? "text-bear" : "text-ink-faint",
        )}
      >
        {status === "saving"
          ? t("copier.symbol.saving")
          : status === "error"
            ? t("copier.symbol.error")
            : ""}
      </span>
    </label>
  );
}

export function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-ink-faint">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 tabular text-xs font-semibold text-ink",
          tone === "positive" && "text-bull",
          tone === "negative" && "text-bear",
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function WorkspaceTabButton({
  active,
  icon,
  onClick,
  children,
}: {
  active: boolean;
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "relative flex h-9 items-center gap-1.5 px-3 text-xs font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/60",
        active ? "text-ink" : "text-ink-muted hover:text-ink",
      )}
    >
      {icon}
      {children}
      {active && (
        <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-brand" />
      )}
    </button>
  );
}
