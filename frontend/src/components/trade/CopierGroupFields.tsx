"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import {
  ensureContinuousCopyTargets,
  type ContinuousCopyGroupDraft,
} from "@/services/execution/continuousCopier";
import type {
  ContinuousCopyConfig,
  ContinuousCopyGroupView,
  ExecutionAccountSummary,
} from "@/types/execution";
import { Field, IntegerInput, Toggle, inputClass } from "./continuousCopierControls";
import { localizeAccountStatus } from "./continuousCopierModel";

export function CopierGroupIdentityFields({
  draft,
  view,
  accounts,
  busy,
  onChange,
  setGroup,
}: {
  draft: ContinuousCopyGroupDraft;
  view?: ContinuousCopyGroupView;
  accounts: ExecutionAccountSummary[];
  busy: boolean;
  onChange: (draft: ContinuousCopyGroupDraft) => void;
  setGroup: (patch: Partial<ContinuousCopyGroupDraft["group"]>) => void;
}) {
  const { t } = useI18n();
  return (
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
            onChange(ensureContinuousCopyTargets({ ...draft, group }, accounts));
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
  );
}

export function CopierCoverageFields({
  draft,
  view,
  setConfig,
  setGroup,
}: {
  draft: ContinuousCopyGroupDraft;
  view?: ContinuousCopyGroupView;
  setConfig: (patch: Partial<ContinuousCopyConfig>) => void;
  setGroup: (patch: Partial<ContinuousCopyGroupDraft["group"]>) => void;
}) {
  const { t } = useI18n();
  return (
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
  );
}

export function CopierFilterFields({
  draft,
  setConfig,
}: {
  draft: ContinuousCopyGroupDraft;
  setConfig: (patch: Partial<ContinuousCopyConfig>) => void;
}) {
  const { t } = useI18n();
  return (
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
              setConfig({
                sourceCommentPrefix: event.target.value || undefined,
              })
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
  );
}
