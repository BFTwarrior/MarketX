"use client";

import { ShieldCheck } from "lucide-react";
import type {
  ContinuousCopyProtectionConfig,
  ContinuousCopyTargetWrite,
} from "@/types/execution";
import { continuousCopyAllocationValue } from "@/services/execution/continuousCopier";
import { useI18n } from "@/hooks/useI18n";
import {
  Field,
  PercentInput,
  ProtectionPointInput,
  Toggle,
  inputClass,
} from "./continuousCopierControls";
import {
  allocationForMode,
  allocationWithValue,
} from "./continuousCopierModel";

export function FollowerSizingFields({
  target,
  setConfig,
}: {
  target: ContinuousCopyTargetWrite;
  setConfig: (patch: Partial<ContinuousCopyTargetWrite["config"]>) => void;
}) {
  const { t } = useI18n();
  return (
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
          suffix={
            target.config.allocation.mode === "riskPercent" ? "%" : undefined
          }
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
  );
}

export function FollowerProtectionFields({
  protection,
  setProtection,
}: {
  protection: ContinuousCopyProtectionConfig;
  setProtection: (patch: Partial<ContinuousCopyProtectionConfig>) => void;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="rounded-xl border border-terminal-border bg-terminal-panel/40 p-3">
      <legend className="flex items-center gap-1.5 px-1 text-xs font-semibold text-ink">
        <ShieldCheck size={13} className="text-brand" />
        {t("copier.continuous.protection")}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Toggle
          label={t("copier.continuous.marginCap")}
          description={t("copier.continuous.marginCapDescription")}
          checked={Boolean(protection.brokerMarginCap)}
          onChange={(checked) =>
            setProtection({
              brokerMarginCap: checked
                ? { basis: "balance", basisPoints: 3_500, alert: false }
                : undefined,
            })
          }
          compact
        />
        {protection.brokerMarginCap && (
          <BrokerMarginFields
            protection={protection}
            setProtection={setProtection}
          />
        )}
        <Field
          label={t("copier.continuous.maxDrawdown")}
          suffix="%"
          description={t("copier.continuous.maxDrawdownDescription")}
        >
          <PercentInput
            value={protection.maxDrawdownBasisPoints}
            optional
            onChange={(maxDrawdownBasisPoints) =>
              setProtection({ maxDrawdownBasisPoints })
            }
          />
        </Field>
      </div>
      <TrailingProtectionFields protection={protection} setProtection={setProtection} />
      <p className="mt-2 text-xs leading-4 text-ink-faint">
        {t("copier.continuous.protectionDescription")}
      </p>
    </fieldset>
  );
}

function BrokerMarginFields({
  protection,
  setProtection,
}: {
  protection: ContinuousCopyProtectionConfig;
  setProtection: (patch: Partial<ContinuousCopyProtectionConfig>) => void;
}) {
  const { t } = useI18n();
  const margin = protection.brokerMarginCap;
  if (!margin) return null;
  return (
    <>
      <Field label={t("copier.continuous.marginBasis")}>
        <select
          value={margin.basis}
          onChange={(event) =>
            setProtection({
              brokerMarginCap: {
                ...margin,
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
          value={margin.basisPoints}
          onChange={(basisPoints) =>
            setProtection({
              brokerMarginCap: { ...margin, basisPoints: basisPoints ?? 0 },
            })
          }
        />
      </Field>
      <Toggle
        label={t("copier.continuous.marginAlert")}
        description={t("copier.continuous.marginAlertDescription")}
        checked={margin.alert}
        onChange={(alert) =>
          setProtection({ brokerMarginCap: { ...margin, alert } })
        }
        compact
      />
    </>
  );
}

function TrailingProtectionFields({
  protection,
  setProtection,
}: {
  protection: ContinuousCopyProtectionConfig;
  setProtection: (patch: Partial<ContinuousCopyProtectionConfig>) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="mt-3 grid gap-3 border-t border-terminal-border pt-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label={t("copier.continuous.trailingStart")} suffix="points">
        <ProtectionPointInput
          value={protection.trailingStartPoints}
          onChange={(trailingStartPoints) => setProtection({ trailingStartPoints })}
        />
      </Field>
      <Field label={t("copier.continuous.trailingDistance")} suffix="points">
        <ProtectionPointInput
          value={protection.trailingStopPoints}
          onChange={(trailingStopPoints) => setProtection({ trailingStopPoints })}
        />
      </Field>
      <Field label={t("copier.continuous.trailingStep")} suffix="points">
        <ProtectionPointInput
          value={protection.trailingStepPoints}
          onChange={(trailingStepPoints) => setProtection({ trailingStepPoints })}
        />
      </Field>
      <Field label={t("copier.continuous.breakevenTrigger")} suffix="points">
        <ProtectionPointInput
          value={protection.breakevenTriggerPoints}
          onChange={(breakevenTriggerPoints) => setProtection({ breakevenTriggerPoints })}
        />
      </Field>
      <Field label={t("copier.continuous.breakevenOffset")} suffix="points">
        <ProtectionPointInput
          value={protection.breakevenOffsetPoints}
          onChange={(breakevenOffsetPoints) => setProtection({ breakevenOffsetPoints })}
        />
      </Field>
    </div>
  );
}
