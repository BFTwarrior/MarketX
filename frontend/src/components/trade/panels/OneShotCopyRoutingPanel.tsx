"use client";

import { useAtomValue, useSetAtom } from "jotai";
import {
  allocationModeLabel,
  copyTargetConfigError,
  localizeCopyAvailability,
} from "@/components/trade/tradeWorkspaceModel";
import { SymbolMappingSelector, TargetRoutePreview } from "@/components/trade/tradeWorkspaceRows";
import { useI18n } from "@/hooks/useI18n";
import { loadTradeCopierPreferences, saveTradeCopierPreferences } from "@/services/execution/copierPreferences";
import { copyTargetAvailability, previewCopyRoutes } from "@/services/execution/copyRouting";
import { symbolAtom } from "@/store/chart/chartAtoms";
import {
  applyCopyRoutesAtom,
  copyRoutesAtom,
  copyRoutesHydratedAtom,
  copyTargetsAtom,
  executionAccountsAtom,
  selectedExecutionAccountIdAtom,
  setCopyTargetAtom,
} from "@/store/executionRegistryStore";
import { pushToastAtom } from "@/store/toastStore";
import { cn } from "@/utils/cn";
import {
  AlertTriangle,
  CircleOff,
  Clock3,
  Copy,
  LoaderCircle,
  Save,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

export function OneShotCopyRoutingPanel() {
  const { t } = useI18n();
  const accounts = useAtomValue(executionAccountsAtom);
  const selectedId = useAtomValue(selectedExecutionAccountIdAtom);
  const canonicalSymbol = useAtomValue(symbolAtom);
  const targets = useAtomValue(copyTargetsAtom);
  const routes = useAtomValue(copyRoutesAtom);
  const routesHydrated = useAtomValue(copyRoutesHydratedAtom);
  const setTarget = useSetAtom(setCopyTargetAtom);
  const applyRoutes = useSetAtom(applyCopyRoutesAtom);
  const pushToast = useSetAtom(pushToastAtom);
  const [persistenceStatus, setPersistenceStatus] = useState<
    "loading" | "ready" | "saving" | "saved" | "error"
  >("loading");
  const [persistedSignature, setPersistedSignature] = useState<string | null>(
    null,
  );
  const [loadAttempt, setLoadAttempt] = useState(0);
  const source = accounts.find((account) => account.id === selectedId);
  // Memoized so the routePreviews useMemo below keeps a stable dependency;
  // a fresh array each render both defeated that memo and tripped the
  // React Compiler manual-memoization check.
  const available = useMemo(
    () => accounts.filter((account) => account.id !== selectedId),
    [accounts, selectedId],
  );
  const eligibleTargetCount = available.filter(
    (account) => copyTargetAvailability(account).eligible,
  ).length;
  const enabledTargetCount = available.filter(
    (account) => targets[account.id]?.enabled,
  ).length;
  const routePreviews = useMemo(
    () =>
      previewCopyRoutes({
        sourceAccountId: selectedId ?? "",
        sourceQuantity: 1,
        sourceEquity: source?.equity,
        accounts,
        targets: available.map(
          (account) =>
            targets[account.id] ?? {
              accountId: account.id,
              enabled: false,
              allocationMode: "sameQuantity" as const,
              multiplier: 1,
            },
        ),
      }),
    [accounts, available, selectedId, source?.equity, targets],
  );
  const previewByAccount = useMemo(
    () => new Map(routePreviews.map((preview) => [preview.accountId, preview])),
    [routePreviews],
  );
  const routesSignature = useMemo(() => JSON.stringify(routes), [routes]);
  const hasInvalidEnabledTarget = available.some((account) => {
    const target = targets[account.id];
    return Boolean(target?.enabled && copyTargetConfigError(target, t));
  });
  const routesDirty =
    routesHydrated && persistedSignature !== null && routesSignature !== persistedSignature;

  useEffect(() => {
    if (routesHydrated) return;
    let cancelled = false;
    setPersistenceStatus("loading");
    void loadTradeCopierPreferences()
      .then((nextRoutes) => {
        if (cancelled) return;
        applyRoutes(nextRoutes);
        setPersistedSignature(JSON.stringify(nextRoutes));
        setPersistenceStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setPersistenceStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [applyRoutes, loadAttempt, routesHydrated]);

  useEffect(() => {
    if (!routesHydrated) return;
    setPersistedSignature((current) => current ?? routesSignature);
    setPersistenceStatus((current) =>
      current === "loading" ? "ready" : current,
    );
  }, [routesHydrated, routesSignature]);

  const saveRoutes = async () => {
    if (!routesHydrated || hasInvalidEnabledTarget) return;
    setPersistenceStatus("saving");
    try {
      await saveTradeCopierPreferences(routes);
      setPersistedSignature(routesSignature);
      setPersistenceStatus("saved");
      pushToast({
        title: t("copier.oneShot.toast.saved"),
        message: t("copier.oneShot.toast.savedMessage"),
        variant: "success",
      });
    } catch {
      setPersistenceStatus("error");
      pushToast({
        title: t("copier.oneShot.toast.failed"),
        message: t("copier.oneShot.toast.failedMessage"),
        variant: "error",
      });
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:gap-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                {t("copier.oneShot.title")}
              </h2>
              <span className="rounded-md border border-brand/25 bg-brand/10 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-brand">
                {t("copier.oneShot.badge")}
              </span>
            </div>
            <p className="mt-1 max-w-xl text-xs leading-5 text-ink-muted">
              {t("copier.oneShot.description")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-terminal-border bg-terminal-panel-2 px-2.5 py-1.5 text-xs text-ink-muted">
              <Copy size={12} />
              {t("copier.oneShot.summary", {
                enabled: enabledTargetCount,
                eligible: eligibleTargetCount,
              })}
            </span>
            <button
              type="button"
              onClick={() => void saveRoutes()}
              disabled={
                !routesHydrated ||
                persistenceStatus === "saving" ||
                !routesDirty ||
                hasInvalidEnabledTarget
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-45"
            >
              {persistenceStatus === "loading" || persistenceStatus === "saving" ? (
                <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />
              ) : (
                <Save size={12} aria-hidden="true" />
              )}
              {persistenceStatus === "saving"
                ? t("copier.oneShot.saving")
                : persistenceStatus === "saved" && !routesDirty
                  ? t("copier.oneShot.saved")
                  : t("copier.oneShot.save")}
            </button>
          </div>
        </div>

        {persistenceStatus === "error" && (
          <p role="alert" className="mt-2 text-xs leading-4 text-bear">
            {routesHydrated ? (
              t("copier.oneShot.saveFailed")
            ) : (
              <>
                {t("copier.oneShot.savedUnavailable")} {" "}
                <button
                  type="button"
                  onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                  className="font-semibold underline underline-offset-2"
                >
                  {t("copier.oneShot.retry")}
                </button>
              </>
            )}
          </p>
        )}
        {hasInvalidEnabledTarget && (
          <p role="alert" className="mt-2 text-xs leading-4 text-bear">
            {t("copier.oneShot.invalidSizing")}
          </p>
        )}

        <div
          role="note"
          className="mt-4 flex gap-2.5 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3"
        >
          <AlertTriangle
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-sky-400"
          />
          <div>
            <strong className="block text-xs text-ink">
              {t("copier.oneShot.routingActive")}
            </strong>
            <p className="mt-0.5 text-xs leading-4 text-ink-muted">
              {t("copier.oneShot.routingDescription")}
            </p>
          </div>
        </div>

        {source && (
          <div className="mt-4 rounded-xl border border-brand/25 bg-brand/5 p-3">
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(180px,280px)] lg:items-center">
              <div>
                <strong className="block text-xs text-ink">
                  {t("copier.oneShot.sourceSymbol", { account: source.label })}
                </strong>
                <span className="mt-0.5 block text-xs text-ink-faint">
                  {t("copier.oneShot.sourceSymbolDescription", {
                    symbol: canonicalSymbol,
                  })}
                </span>
              </div>
              <SymbolMappingSelector
                account={source}
                canonicalSymbol={canonicalSymbol}
              />
            </div>
          </div>
        )}

        <div
          role="note"
          className="mt-3 flex gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3"
        >
          <Clock3
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-amber-400"
          />
          <div>
            <strong className="block text-xs text-ink">
              {t("copier.oneShot.offlineTitle")}
            </strong>
            <p className="mt-0.5 text-xs leading-4 text-ink-muted">
              {t("copier.oneShot.offlineDescription")}
            </p>
          </div>
        </div>

        {available.length === 0 ? (
          <div className="mt-5 flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-terminal-border-strong bg-terminal-panel-2/35 px-6 text-center">
            <CircleOff size={22} className="text-ink-faint" />
            <strong className="mt-3 text-xs text-ink">
              {t("copier.oneShot.noAccount")}
            </strong>
            <span className="mt-1 max-w-md text-xs leading-4 text-ink-faint">
              {t("copier.oneShot.noAccountDescription")}
            </span>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {available.map((account) => {
              const availability = copyTargetAvailability(account);
              const availabilityText = localizeCopyAvailability(t, availability);
              const target = targets[account.id] ?? {
                accountId: account.id,
                enabled: false,
                allocationMode: "sameQuantity" as const,
                multiplier: 1,
              };
              const configError = copyTargetConfigError(target, t);
              const preview = previewByAccount.get(account.id);
              return (
                <div
                  key={account.id}
                  className="grid grid-cols-1 items-center gap-3 rounded-xl border border-terminal-border bg-terminal-panel-2/45 p-3 lg:grid-cols-[minmax(150px,1fr)_145px_112px_112px]"
                >
                  <label className="flex min-h-11 min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={target.enabled && availability.eligible}
                      disabled={!availability.eligible}
                      aria-describedby={`copy-target-status-${account.id}`}
                      onChange={(event) =>
                        setTarget({
                          accountId: account.id,
                          enabled: event.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-(--accent) disabled:cursor-default disabled:opacity-50 focus-ring"
                    />
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-2">
                        <strong className="block truncate text-xs text-ink">
                          {account.label}
                        </strong>
                        <span
                          aria-live="polite"
                          className={cn(
                            "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
                            availability.mode === "ready"
                              ? "bg-bull/10 text-bull"
                              : availability.mode === "waiting"
                                ? "bg-amber-500/10 text-amber-400"
                                : "bg-bear/10 text-bear",
                          )}
                        >
                          {availabilityText.label}
                        </span>
                      </span>
                      <span className="block truncate text-xs text-ink-faint">
                        {account.brokerCode} · {account.externalAccountRef}
                      </span>
                    </span>
                  </label>
                  <select
                    aria-label={t("copier.oneShot.allocationAria", {
                      account: account.label,
                    })}
                    value={target.allocationMode}
                    onChange={(event) => {
                      const allocationMode = event.target
                        .value as typeof target.allocationMode;
                      setTarget({
                        accountId: account.id,
                        allocationMode,
                        ...(allocationMode === "fixedQuantity" &&
                        !(target.fixedQuantity && target.fixedQuantity > 0)
                          ? { fixedQuantity: 0.1 }
                          : {}),
                      });
                    }}
                    className="h-11 rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs text-ink outline-hidden focus:border-brand"
                  >
                    <option value="sameQuantity">{t("copier.allocation.same")}</option>
                    <option value="fixedQuantity">{t("copier.allocation.fixed")}</option>
                    <option value="multiplier">{t("copier.allocation.multiplier")}</option>
                    <option value="equityProportional">{t("copier.allocation.equity")}</option>
                    <option value="riskPercent">{t("copier.allocation.risk")}</option>
                  </select>
                  {target.allocationMode === "sameQuantity" ? (
                    <div className="flex h-11 items-center rounded-lg border border-terminal-border bg-terminal-panel px-2 text-xs text-ink-faint">
                      {t("copier.allocation.usesSource")}
                    </div>
                  ) : (
                    <label className="grid gap-1 text-xs text-ink-faint">
                      <span>
                        {target.allocationMode === "riskPercent"
                          ? t("copier.allocation.riskShort")
                          : target.allocationMode === "fixedQuantity"
                            ? t("copier.allocation.fixed")
                            : t("copier.allocation.multiplier")}
                      </span>
                      <input
                        aria-label={t("copier.oneShot.valueAria", {
                          mode: allocationModeLabel(t, target.allocationMode),
                          account: account.label,
                        })}
                        inputMode="decimal"
                        min={target.allocationMode === "riskPercent" ? 0.01 : 0.00000001}
                        max={target.allocationMode === "riskPercent" ? 100 : undefined}
                        step={target.allocationMode === "riskPercent" ? 0.01 : 0.01}
                        value={
                          target.allocationMode === "riskPercent"
                            ? (target.riskBasisPoints ?? 50) / 100
                            : target.allocationMode === "fixedQuantity"
                              ? (target.fixedQuantity ?? 0.1)
                              : target.multiplier
                        }
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (target.allocationMode === "riskPercent") {
                            setTarget({
                              accountId: account.id,
                              riskBasisPoints: Math.max(
                                1,
                                Math.min(10_000, Math.round(value * 100)),
                              ),
                            });
                          } else if (target.allocationMode === "fixedQuantity") {
                            setTarget({
                              accountId: account.id,
                              fixedQuantity: value,
                            });
                          } else {
                            setTarget({
                              accountId: account.id,
                              multiplier: value,
                            });
                          }
                        }}
                        className="h-11 min-w-0 rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-base text-ink outline-hidden focus:border-brand lg:text-xs"
                      />
                    </label>
                  )}
                  <label className="grid gap-1 text-xs text-ink-faint">
                    <span>{t("copier.allocation.maxLotShort")}</span>
                    <input
                      aria-label={t("copier.oneShot.maxAria", {
                        account: account.label,
                      })}
                      inputMode="decimal"
                      min="0.00000001"
                      step="0.01"
                      placeholder={t("copier.allocation.brokerMax")}
                      value={target.maxQuantity ?? ""}
                      onChange={(event) =>
                        setTarget({
                          accountId: account.id,
                          maxQuantity: event.target.value
                            ? Number(event.target.value)
                            : undefined,
                        })
                      }
                      className="h-11 min-w-0 rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-base text-ink outline-hidden placeholder:text-ink-faint focus:border-brand lg:text-xs"
                    />
                  </label>
                  <p
                    id={`copy-target-status-${account.id}`}
                    className={cn(
                      "flex items-start gap-1.5 text-xs leading-4 lg:col-span-4",
                      availability.mode === "waiting"
                        ? "text-amber-300"
                        : availability.mode === "blocked"
                          ? "text-bear"
                          : "text-ink-faint",
                    )}
                  >
                    {availability.mode === "waiting" && (
                      <Clock3
                        size={11}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0"
                      />
                    )}
                    {availabilityText.detail}
                  </p>
                  <div className="grid gap-3 border-t border-terminal-border pt-2 lg:col-span-4 lg:grid-cols-[minmax(0,1fr)_minmax(180px,280px)] lg:items-center">
                    <TargetRoutePreview
                      target={target}
                      preview={preview}
                      error={configError}
                    />
                    <div className="grid gap-1">
                      <span className="text-xs text-ink-faint">
                        {t("copier.oneShot.brokerSymbol", {
                          symbol: canonicalSymbol,
                        })}
                      </span>
                      <SymbolMappingSelector
                        account={account}
                        canonicalSymbol={canonicalSymbol}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

