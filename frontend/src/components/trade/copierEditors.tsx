"use client";

import { useState } from "react";

import type {
  ContinuousCopyConfig,
  ContinuousCopyGroupAction,
  ContinuousCopyGroupView,
  ContinuousCopyProtectionConfig,
  ContinuousCopyTargetRuntimeStatus,
  ContinuousCopyTargetWrite,
  ExecutionAccountSummary,
} from "@/types/execution";
import {
  continuousCopyAllocationValue,
  ensureContinuousCopyTargets,
  type ContinuousCopyGroupDraft,
} from "@/services/execution/continuousCopier";
import {
  Activity,
  AlertCircle,
  Archive,
  ChevronDown,
  CirclePause,
  Link2,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Zap,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { useI18n } from "@/hooks/useI18n";
import {
  ActivityMetric,
  ActionButton,
  Field,
  IntegerInput,
  PercentInput,
  ProtectionPointInput,
  RuntimeBadge,
  Toggle,
  inputClass,
} from "./continuousCopierControls";
import {
  allocationForMode,
  allocationWithValue,
  continuousActionTitleKey,
  localizeAccountStatus,
} from "./continuousCopierModel";

/**
 * The two editors the continuous copier panel is built from: one for a copier
 * group (source account, allocation, followers) and one for a single follower.
 *
 * Extracted from `ContinuousCopierPanel.tsx`. They were already pure functions
 * of their props — a draft plus `onChange`/`onSave` callbacks — so moving them
 * needs no state lifting; the panel keeps every piece of state and these render
 * it.
 *
 * Rule for future work: props in, markup out. No fetching, no store writes; any
 * mutation goes back through the callbacks the panel passes in.
 */

export function CopierGroupEditor({
  draft,
  view,
  accounts,
  dirty,
  busy,
  archiveArmed,
  onArchiveArmed,
  onChange,
  onSave,
  onDiscard,
  onAction,
}: {
  draft: ContinuousCopyGroupDraft;
  view?: ContinuousCopyGroupView;
  accounts: ExecutionAccountSummary[];
  dirty: boolean;
  busy: boolean;
  archiveArmed: boolean;
  onArchiveArmed: (armed: boolean) => void;
  onChange: (draft: ContinuousCopyGroupDraft) => void;
  onSave: () => void;
  onDiscard: () => void;
  onAction: (action: ContinuousCopyGroupAction) => void;
}) {
  const { t } = useI18n();
  const setGroup = (patch: Partial<ContinuousCopyGroupDraft["group"]>) =>
    onChange({ ...draft, group: { ...draft.group, ...patch } });
  const setConfig = (patch: Partial<ContinuousCopyConfig>) =>
    setGroup({ config: { ...draft.group.config, ...patch } });
  const setTarget = (next: ContinuousCopyTargetWrite) =>
    onChange({
      ...draft,
      targets: draft.targets.map((target) =>
        target.accountId === next.accountId ? next : target,
      ),
    });
  const source = accounts.find(
    (account) => account.id === draft.group.sourceAccountId,
  );

  return (
    <section className="min-w-0 rounded-xl border border-terminal-border bg-terminal-panel-2/30">
      <div className="flex flex-col gap-3 border-b border-terminal-border p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="truncate text-xs text-ink">
              {draft.groupId
                ? draft.group.name
                : t("copier.continuous.newGroup")}
            </strong>
            {view ? (
              <RuntimeBadge status={view.group.runtimeStatus} />
            ) : (
              <span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-xs font-semibold uppercase text-brand">
                {t("copier.continuous.draft")}
              </span>
            )}
            {dirty && (
              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-xs font-semibold uppercase text-amber-300">
                {t("copier.continuous.unsaved")}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-4 text-ink-faint">
            {source
              ? t("copier.continuous.sourceAuthority", {
                  account: source.label,
                })
              : t("copier.continuous.chooseAuthority")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button
              type="button"
              onClick={onDiscard}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-terminal-border-strong px-3 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-45 focus-ring sm:min-h-9"
            >
              <RotateCcw size={12} aria-hidden="true" />
              {t("copier.continuous.discard")}
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={busy || !dirty}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-45 focus-ring sm:min-h-9"
          >
            {busy ? (
              <LoaderCircle size={12} className="animate-spin" />
            ) : (
              <Save size={12} aria-hidden="true" />
            )}
            {t("copier.continuous.save")}
          </button>
        </div>
      </div>

      {view && (
        <div className="grid grid-cols-3 border-b border-terminal-border">
          <ActivityMetric
            icon={<Link2 size={13} />}
            label={t("copier.continuous.metric.links")}
            value={view.activeLinks}
          />
          <ActivityMetric
            icon={<Activity size={13} />}
            label={t("copier.continuous.metric.work")}
            value={view.pendingWork}
          />
          <ActivityMetric
            icon={<AlertCircle size={13} />}
            label={t("copier.continuous.metric.errors")}
            value={view.unresolvedErrors}
            alert={view.unresolvedErrors > 0}
          />
        </div>
      )}

      <div className="space-y-4 p-3 sm:p-4">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">{t("copier.continuous.identity")}</legend>
          <Field
            label={t("copier.continuous.groupName")}
            description={t("copier.continuous.groupNameDescription")}
          >
            <input
              value={draft.group.name}
              onChange={(event) => setGroup({ name: event.target.value })}
              maxLength={120}
              required
              className={inputClass}
            />
          </Field>
          <Field
            label={t("copier.continuous.sourceAccount")}
            description={t("copier.continuous.sourceAccountDescription")}
          >
            <select
              value={draft.group.sourceAccountId}
              disabled={busy || Boolean(view?.activeLinks)}
              onChange={(event) => {
                const group = {
                  ...draft.group,
                  sourceAccountId: event.target.value,
                };
                onChange(
                  ensureContinuousCopyTargets({ ...draft, group }, accounts),
                );
              }}
              className={inputClass}
            >
              <option value="">{t("copier.continuous.selectSource")}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label} - {account.brokerCode} - {localizeAccountStatus(t, account.status)}
                </option>
              ))}
            </select>
          </Field>
        </fieldset>

        <fieldset className="rounded-xl border border-terminal-border bg-terminal-panel/45 p-3">
          <legend className="px-1 text-xs font-semibold text-ink">
            {t("copier.continuous.coverage")}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Toggle
              label={t("copier.continuous.market")}
              description={t("copier.continuous.marketDescription")}
              checked={draft.group.config.copyMarketOrders}
              onChange={(checked) => setConfig({ copyMarketOrders: checked })}
            />
            <Toggle
              label={t("copier.continuous.pending")}
              description={t("copier.continuous.pendingDescription")}
              checked={draft.group.config.copyPendingOrders}
              onChange={(checked) => setConfig({ copyPendingOrders: checked })}
            />
            <Toggle
              label={t("copier.continuous.sltp")}
              description={t("copier.continuous.sltpDescription")}
              checked={draft.group.config.copyStopLossTakeProfit}
              onChange={(checked) =>
                setConfig({ copyStopLossTakeProfit: checked })
              }
            />
            <Toggle
              label={t("copier.continuous.modifications")}
              description={t("copier.continuous.modificationsDescription")}
              checked={draft.group.config.copyModifications}
              onChange={(checked) => setConfig({ copyModifications: checked })}
            />
            <Toggle
              label={t("copier.continuous.partialCloses")}
              description={t("copier.continuous.partialClosesDescription")}
              checked={draft.group.config.copyPartialCloses}
              onChange={(checked) => setConfig({ copyPartialCloses: checked })}
            />
            <Toggle
              label={t("copier.continuous.enabled")}
              description={
                view?.activeLinks
                  ? t("copier.continuous.enabledLinkedDescription")
                  : t("copier.continuous.enabledDraftDescription")
              }
              checked={draft.group.enabled}
              disabled={Boolean(view?.activeLinks)}
              onChange={(enabled) => setGroup({ enabled })}
            />
          </div>
        </fieldset>

        <details className="group rounded-xl border border-terminal-border bg-terminal-panel/45">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 focus-ring">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
              <SlidersHorizontal size={13} className="text-brand" />
              {t("copier.continuous.filters")}
            </span>
            <ChevronDown size={14} className="text-ink-faint transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid gap-3 border-t border-terminal-border p-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label={t("copier.continuous.magic")}
              description={t("copier.continuous.magicDescription")}
            >
              <input
                type="number"
                step="1"
                value={draft.group.config.sourceMagicFilter ?? ""}
                onChange={(event) =>
                  setConfig({
                    sourceMagicFilter: event.target.value
                      ? Number(event.target.value)
                      : undefined,
                  })
                }
                placeholder={t("copier.continuous.anyMagic")}
                className={inputClass}
              />
            </Field>
            <Field
              label={t("copier.continuous.commentPrefix")}
              description={t("copier.continuous.commentDescription")}
            >
              <input
                value={draft.group.config.sourceCommentPrefix ?? ""}
                onChange={(event) =>
                  setConfig({ sourceCommentPrefix: event.target.value || undefined })
                }
                placeholder={t("copier.continuous.commentPlaceholder")}
                className={inputClass}
              />
            </Field>
            <Field label={t("copier.continuous.maxSlippage")} suffix="points">
              <IntegerInput
                value={draft.group.config.maxSlippagePoints}
                onChange={(maxSlippagePoints) => setConfig({ maxSlippagePoints })}
              />
            </Field>
            <Field label={t("copier.continuous.staleWindow")} suffix="ms">
              <IntegerInput
                value={draft.group.config.staleAfterMs}
                min={1}
                onChange={(staleAfterMs) => setConfig({ staleAfterMs })}
              />
            </Field>
            <Field label={t("copier.continuous.reconcileInterval")} suffix="ms">
              <IntegerInput
                value={draft.group.config.reconciliationIntervalMs}
                min={1}
                onChange={(reconciliationIntervalMs) =>
                  setConfig({ reconciliationIntervalMs })
                }
              />
            </Field>
          </div>
        </details>

        <fieldset>
          <legend className="text-xs font-semibold text-ink">
            {t("copier.continuous.followers")}
          </legend>
          <p className="mt-1 text-xs leading-4 text-ink-faint">
            {t("copier.continuous.followersDescription")}
          </p>
          <div className="mt-2 space-y-2">
            {draft.targets.map((target) => {
              const account = accounts.find((item) => item.id === target.accountId);
              const serverTarget = view?.targets.find(
                (item) => item.accountId === target.accountId,
              );
              return (
                <FollowerEditor
                  key={target.accountId}
                  target={target}
                  account={account}
                  runtimeStatus={serverTarget?.runtimeStatus}
                  statusMessage={serverTarget?.statusMessage}
                  membershipLocked={Boolean(view?.activeLinks)}
                  onChange={setTarget}
                />
              );
            })}
            {draft.targets.length === 0 && (
              <div className="rounded-xl border border-dashed border-terminal-border-strong p-5 text-center text-xs leading-4 text-ink-faint">
                {t("copier.continuous.noFollowers")}
              </div>
            )}
          </div>
        </fieldset>

        {view && (
          <fieldset className="rounded-xl border border-terminal-border bg-terminal-panel/45 p-3">
            <legend className="px-1 text-xs font-semibold text-ink">
              {t("copier.continuous.runtimeControls")}
            </legend>
            <p className="text-xs leading-4 text-ink-faint">
              {t("copier.continuous.runtimeDescription")}
            </p>
            {view.group.statusMessage && (
              <p className="mt-2 rounded-lg bg-terminal-panel-2 px-2.5 py-2 text-xs text-ink-muted">
                {view.group.statusMessage}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {view.group.runtimeStatus === "paused" || !view.group.enabled ? (
                <ActionButton
                  icon={<Zap size={12} />}
                  label={t("copier.continuous.resume")}
                  disabled={busy || dirty}
                  onClick={() => onAction("resume")}
                />
              ) : (
                <ActionButton
                  icon={<CirclePause size={12} />}
                  label={t("copier.continuous.pause")}
                  disabled={busy || dirty}
                  onClick={() => onAction("pause")}
                />
              )}
              <ActionButton
                icon={<RefreshCw size={12} />}
                label={t("copier.continuous.reconcile")}
                disabled={busy || dirty}
                onClick={() => onAction("reconcile")}
              />
              {archiveArmed ? (
                <>
                  <ActionButton
                    icon={<Archive size={12} />}
                    label={t("copier.continuous.confirmArchive")}
                    danger
                    disabled={busy || dirty || view.activeLinks > 0}
                    onClick={() => onAction("archive")}
                  />
                  <ActionButton
                    label={t("copier.continuous.cancel")}
                    disabled={busy}
                    onClick={() => onArchiveArmed(false)}
                  />
                </>
              ) : (
                <ActionButton
                  icon={<Archive size={12} />}
                  label={t("copier.continuous.archive")}
                  disabled={busy || dirty || view.activeLinks > 0}
                  onClick={() => onArchiveArmed(true)}
                />
              )}
            </div>
            {view.activeLinks > 0 && (
              <p className="mt-2 text-xs text-amber-300" role="status">
                {t("copier.continuous.archiveBlocked")}
              </p>
            )}
            {dirty && (
              <p className="mt-2 text-xs text-amber-300" role="status">
                {t("copier.continuous.dirtyBlocked")}
              </p>
            )}
          </fieldset>
        )}
      </div>
    </section>
  );
}

export function FollowerEditor({
  target,
  account,
  runtimeStatus,
  statusMessage,
  membershipLocked,
  onChange,
}: {
  target: ContinuousCopyTargetWrite;
  account?: ExecutionAccountSummary;
  runtimeStatus?: ContinuousCopyTargetRuntimeStatus;
  statusMessage?: string;
  membershipLocked: boolean;
  onChange: (target: ContinuousCopyTargetWrite) => void;
}) {
  const { t } = useI18n();
  const setConfig = (patch: Partial<ContinuousCopyTargetWrite["config"]>) =>
    onChange({ ...target, config: { ...target.config, ...patch } });
  const setProtection = (patch: Partial<ContinuousCopyProtectionConfig>) =>
    setConfig({
      protection: { ...target.config.protection, ...patch },
    });

  return (
    <details
      className={cn(
        "group rounded-xl border bg-terminal-panel-2/45",
        target.enabled ? "border-brand/30" : "border-terminal-border",
      )}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 focus-ring">
        <input
          type="checkbox"
          checked={target.enabled}
          disabled={membershipLocked}
          onChange={(event) =>
            onChange({ ...target, enabled: event.target.checked })
          }
          onClick={(event) => event.stopPropagation()}
          aria-label={t("copier.continuous.enableFollower", {
            account: account?.label ?? target.accountId,
          })}
          className="h-4 w-4 shrink-0 accent-(--accent) focus-ring"
        />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-xs text-ink">
            {account?.label ?? target.accountId}
          </strong>
          <span className="mt-0.5 block truncate text-xs text-ink-faint">
            {account
              ? `${account.brokerCode} - ${account.externalAccountRef} - ${localizeAccountStatus(t, account.status)}`
              : t("copier.continuous.accountMissing")}
          </span>
        </span>
        <RuntimeBadge status={runtimeStatus ?? "inactive"} />
        <ChevronDown size={14} className="shrink-0 text-ink-faint transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-terminal-border p-3">
        {statusMessage && (
          <p className="rounded-lg bg-terminal-panel px-2.5 py-2 text-xs leading-4 text-ink-muted">
            {statusMessage}
          </p>
        )}
        <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <legend className="sr-only">
            {t("copier.continuous.followerSizing")}
          </legend>
          <Field label={t("copier.allocation.label")}>
            <select
              value={target.config.allocation.mode}
              onChange={(event) =>
                setConfig({ allocation: allocationForMode(event.target.value) })
              }
              className={inputClass}
            >
              <option value="sameQuantity">{t("copier.allocation.same")}</option>
              <option value="fixedQuantity">{t("copier.allocation.fixed")}</option>
              <option value="multiplier">{t("copier.allocation.multiplier")}</option>
              <option value="equityProportional">{t("copier.allocation.equity")}</option>
              <option value="riskPercent">{t("copier.allocation.risk")}</option>
            </select>
          </Field>
          {target.config.allocation.mode !== "sameQuantity" ? (
            <Field
              label={
                target.config.allocation.mode === "fixedQuantity"
                  ? t("copier.allocation.fixed")
                  : target.config.allocation.mode === "riskPercent"
                    ? t("copier.allocation.riskShort")
                    : t("copier.allocation.multiplier")
              }
              suffix={target.config.allocation.mode === "riskPercent" ? "%" : undefined}
            >
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={continuousCopyAllocationValue(target.config.allocation)}
                onChange={(event) =>
                  setConfig({
                    allocation: allocationWithValue(
                      target.config.allocation,
                      event.target.value,
                    ),
                  })
                }
                className={inputClass}
              />
            </Field>
          ) : (
            <div className="flex items-end">
              <div className="flex min-h-11 w-full items-center rounded-lg border border-terminal-border bg-terminal-panel px-2.5 text-xs text-ink-faint sm:min-h-9">
                {t("copier.allocation.usesSource")}
              </div>
            </div>
          )}
          <Field
            label={t("copier.allocation.maxLot")}
            description={t("copier.allocation.maxLotDescription")}
          >
            <input
              type="number"
              inputMode="decimal"
              min="0.00000001"
              step="0.01"
              value={target.config.maxQuantity ?? ""}
              onChange={(event) =>
                setConfig({ maxQuantity: event.target.value || undefined })
              }
              placeholder={t("copier.allocation.brokerMax")}
              className={inputClass}
            />
          </Field>
          <Toggle
            label={t("copier.continuous.reverse")}
            description={t("copier.continuous.reverseDescription")}
            checked={target.config.reverseTrade}
            onChange={(reverseTrade) => setConfig({ reverseTrade })}
            compact
          />
        </fieldset>

        <SymbolMappingEditor
          mapping={target.config.symbolMapping}
          onChange={(symbolMapping) => setConfig({ symbolMapping })}
        />

        <fieldset className="rounded-xl border border-terminal-border bg-terminal-panel/40 p-3">
          <legend className="flex items-center gap-1.5 px-1 text-xs font-semibold text-ink">
            <ShieldCheck size={13} className="text-brand" />
            {t("copier.continuous.protection")}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Toggle
              label={t("copier.continuous.marginCap")}
              description={t("copier.continuous.marginCapDescription")}
              checked={Boolean(target.config.protection.brokerMarginCap)}
              onChange={(checked) =>
                setProtection({
                  brokerMarginCap: checked
                    ? { basis: "balance", basisPoints: 3_500, alert: false }
                    : undefined,
                })
              }
              compact
            />
            {target.config.protection.brokerMarginCap && (
              <>
                <Field label={t("copier.continuous.marginBasis")}>
                  <select
                    value={target.config.protection.brokerMarginCap.basis}
                    onChange={(event) =>
                      setProtection({
                        brokerMarginCap: {
                          ...target.config.protection.brokerMarginCap!,
                          basis: event.target.value as "equity" | "balance",
                        },
                      })
                    }
                    className={inputClass}
                  >
                    <option value="equity">{t("copier.continuous.liveEquity")}</option>
                    <option value="balance">{t("copier.continuous.balance")}</option>
                  </select>
                </Field>
                <Field label={t("copier.continuous.marginCapValue")} suffix="%">
                  <PercentInput
                    value={target.config.protection.brokerMarginCap.basisPoints}
                    onChange={(basisPoints) =>
                      setProtection({
                        brokerMarginCap: {
                          ...target.config.protection.brokerMarginCap!,
                          basisPoints: basisPoints ?? 0,
                        },
                      })
                    }
                  />
                </Field>
                <Toggle
                  label={t("copier.continuous.marginAlert")}
                  description={t("copier.continuous.marginAlertDescription")}
                  checked={target.config.protection.brokerMarginCap.alert}
                  onChange={(alert) =>
                    setProtection({
                      brokerMarginCap: {
                        ...target.config.protection.brokerMarginCap!,
                        alert,
                      },
                    })
                  }
                  compact
                />
              </>
            )}
            <Field
              label={t("copier.continuous.maxDrawdown")}
              suffix="%"
              description={t("copier.continuous.maxDrawdownDescription")}
            >
              <PercentInput
                value={target.config.protection.maxDrawdownBasisPoints}
                optional
                onChange={(maxDrawdownBasisPoints) =>
                  setProtection({ maxDrawdownBasisPoints })
                }
              />
            </Field>
          </div>
          <div className="mt-3 grid gap-3 border-t border-terminal-border pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label={t("copier.continuous.trailingStart")} suffix="points">
              <ProtectionPointInput
                value={target.config.protection.trailingStartPoints}
                onChange={(trailingStartPoints) =>
                  setProtection({ trailingStartPoints })
                }
              />
            </Field>
            <Field label={t("copier.continuous.trailingDistance")} suffix="points">
              <ProtectionPointInput
                value={target.config.protection.trailingStopPoints}
                onChange={(trailingStopPoints) =>
                  setProtection({ trailingStopPoints })
                }
              />
            </Field>
            <Field label={t("copier.continuous.trailingStep")} suffix="points">
              <ProtectionPointInput
                value={target.config.protection.trailingStepPoints}
                onChange={(trailingStepPoints) =>
                  setProtection({ trailingStepPoints })
                }
              />
            </Field>
            <Field label={t("copier.continuous.breakevenTrigger")} suffix="points">
              <ProtectionPointInput
                value={target.config.protection.breakevenTriggerPoints}
                onChange={(breakevenTriggerPoints) =>
                  setProtection({ breakevenTriggerPoints })
                }
              />
            </Field>
            <Field label={t("copier.continuous.breakevenOffset")} suffix="points">
              <ProtectionPointInput
                value={target.config.protection.breakevenOffsetPoints}
                onChange={(breakevenOffsetPoints) =>
                  setProtection({ breakevenOffsetPoints })
                }
              />
            </Field>
          </div>
          <p className="mt-2 text-xs leading-4 text-ink-faint">
            {t("copier.continuous.protectionDescription")}
          </p>
        </fieldset>
      </div>
    </details>
  );
}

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
                onChange={(event) => {
                  const next = { ...mapping };
                  delete next[source];
                  const key = event.target.value.trim().toUpperCase();
                  if (key) next[key] = target;
                  onChange(next);
                }}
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
                onClick={() => {
                  const next = { ...mapping };
                  delete next[source];
                  onChange(next);
                }}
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
