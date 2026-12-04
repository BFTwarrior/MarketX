"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  LockKeyhole,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  PropRiskActions,
  PropRiskAssignment,
  PropRiskProfile,
  PropRiskRules,
} from "@/types/execution";
import { presentPropRiskHeadroom } from "@/services/execution/propRiskEvaluation";
import { cn } from "@/utils/cn";
import {
  REASON_LABELS,
  createMoneyFormatter,
  dailyReferenceLabel,
  formatMoneyResult,
  formatPercent,
  maxLossModeLabel,
  type GuardDraft,
} from "./propRiskGuardModel";

/**
 * The panels and form controls the prop-firm risk guard is assembled from: the
 * profile/objective summary, the two policy editors, the risk status board and
 * its objective rows, meters, notices, rule summaries, and the labelled
 * capital/integer/percent/select/action controls.
 *
 * Extracted from `PropRiskGuardCard.tsx`. Every one takes its data through props
 * and reports changes through callbacks — including `CustomProfileEditor` and
 * `LocalGuardPolicyEditor`, which receive `setDraft` and use it exactly as a
 * controlled input would. The card keeps the fetch/save flow and all state.
 *
 * `patchRule` / `patchAction` live here with the controls because they are the
 * setState helpers those controls' parents need; they are not domain logic.
 *
 * Rule for future work: props in, markup out. No atom reads, no API calls.
 */

export function ProfileObjectiveSummary({ profile }: { profile: PropRiskProfile }) {
  const rules = profile.rules;
  return (
    <div className="rounded-xl border border-brand/20 bg-brand/5 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink">Objectives từ catalog v{profile.version}</p>
          <p className="mt-0.5 text-xs leading-4 text-ink-muted">
            Công thức được khóa theo phiên bản; policy an toàn bên dưới vẫn do bạn cấu hình.
          </p>
        </div>
        {profile.officialSourceUrl && (
          <a
            href={profile.officialSourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-xs text-brand hover:underline focus-ring"
          >
            Nguồn
            <ExternalLink size={10} />
          </a>
        )}
      </div>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        <RuleSummary
          label="Max Daily Loss"
          value={`${formatPercent(rules.dailyLossLimitBasisPoints)} · ${dailyReferenceLabel(rules.dailyLossReference)}`}
        />
        <RuleSummary
          label="Max Loss"
          value={`${formatPercent(rules.maxLossLimitBasisPoints)} · ${maxLossModeLabel(rules.maxLossMode)}`}
        />
        {rules.profitTargetBasisPoints != null && (
          <RuleSummary
            label="Profit Target"
            value={formatPercent(rules.profitTargetBasisPoints)}
          />
        )}
        {rules.bestDayLimitBasisPoints != null && (
          <RuleSummary
            label="Best Day"
            value={`Tối đa ${formatPercent(rules.bestDayLimitBasisPoints)} tổng ngày dương`}
          />
        )}
        {rules.minimumTradingDays != null && (
          <RuleSummary
            label="Minimum Trading Days"
            value={`${rules.minimumTradingDays} ngày`}
          />
        )}
        <RuleSummary label="Múi giờ reset" value={profile.timezone} />
      </div>
    </div>
  );
}

export function CustomProfileEditor({
  draft,
  setDraft,
}: {
  draft: GuardDraft;
  setDraft: Dispatch<SetStateAction<GuardDraft | null>>;
}) {
  return (
    <fieldset className="space-y-2 rounded-xl border border-brand/20 bg-brand/5 p-2.5">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-brand">
        Profile tùy chỉnh
      </legend>
      <div className="grid gap-2 sm:grid-cols-3">
        <Field
          label="Tên hiển thị"
          value={draft.displayName}
          onChange={(value) => setDraft({ ...draft, displayName: value })}
        />
        <Field
          label="Mã quỹ"
          value={draft.providerCode}
          onChange={(value) => setDraft({ ...draft, providerCode: value.toLowerCase() })}
        />
        <Field
          label="Mã chương trình"
          value={draft.programCode}
          onChange={(value) => setDraft({ ...draft, programCode: value.toLowerCase() })}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <PercentField
          label="Max Daily Loss"
          basisPoints={draft.rules.dailyLossLimitBasisPoints}
          onChange={(value) => patchRule(setDraft, "dailyLossLimitBasisPoints", value)}
        />
        <SelectField
          label="Mốc Daily Loss"
          value={draft.rules.dailyLossReference}
          options={[
            ["startOfDayBalance", "Balance đầu ngày"],
            ["initialBalance", "Vốn gốc"],
          ]}
          onChange={(value) =>
            patchRule(
              setDraft,
              "dailyLossReference",
              value as PropRiskRules["dailyLossReference"],
            )
          }
        />
        <PercentField
          label="Max Loss"
          basisPoints={draft.rules.maxLossLimitBasisPoints}
          onChange={(value) => patchRule(setDraft, "maxLossLimitBasisPoints", value)}
        />
        <SelectField
          label="Chiến lược Max Loss"
          value={draft.rules.maxLossMode}
          options={[
            ["static", "Static"],
            ["endOfDayTrailing", "EOD trailing"],
          ]}
          onChange={(value) =>
            patchRule(setDraft, "maxLossMode", value as PropRiskRules["maxLossMode"])
          }
        />
        <PercentField
          label="Profit Target (tùy chọn)"
          basisPoints={draft.rules.profitTargetBasisPoints ?? null}
          allowEmpty
          onChange={(value) =>
            patchRule(setDraft, "profitTargetBasisPoints", value || null)
          }
        />
        <PercentField
          label="Best Day tối đa (tùy chọn)"
          basisPoints={draft.rules.bestDayLimitBasisPoints ?? null}
          allowEmpty
          onChange={(value) =>
            patchRule(setDraft, "bestDayLimitBasisPoints", value || null)
          }
        />
        <IntegerField
          label="Minimum Trading Days (tùy chọn)"
          value={draft.rules.minimumTradingDays ?? null}
          onChange={(value) => patchRule(setDraft, "minimumTradingDays", value)}
        />
        <Field
          label="Múi giờ reset (IANA)"
          value={draft.timezone}
          onChange={(value) => setDraft({ ...draft, timezone: value })}
        />
      </div>
    </fieldset>
  );
}

export function LocalGuardPolicyEditor({
  draft,
  setDraft,
}: {
  draft: GuardDraft;
  setDraft: Dispatch<SetStateAction<GuardDraft | null>>;
}) {
  return (
    <fieldset className="rounded-lg border border-terminal-border p-2.5">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        Policy bảo vệ cục bộ
      </legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <PercentField
          label="Risk tối đa/lệnh"
          basisPoints={draft.rules.maxRiskPerTradeBasisPoints}
          onChange={(value) => patchRule(setDraft, "maxRiskPerTradeBasisPoints", value)}
        />
        <PercentField
          label="Tổng risk đang mở"
          basisPoints={draft.rules.maxTotalOpenRiskBasisPoints}
          onChange={(value) => patchRule(setDraft, "maxTotalOpenRiskBasisPoints", value)}
        />
        <PercentField
          label="Cảnh báo trước"
          basisPoints={draft.rules.warningBufferBasisPoints}
          onChange={(value) => patchRule(setDraft, "warningBufferBasisPoints", value)}
        />
        <PercentField
          label="Đóng khẩn cấp trước"
          basisPoints={draft.rules.emergencyBufferBasisPoints}
          onChange={(value) => patchRule(setDraft, "emergencyBufferBasisPoints", value)}
        />
        <PercentField
          label="Target ngày cục bộ (tùy chọn)"
          basisPoints={draft.rules.dailyProfitTargetBasisPoints ?? null}
          allowEmpty
          onChange={(value) =>
            patchRule(setDraft, "dailyProfitTargetBasisPoints", value || null)
          }
        />
      </div>
    </fieldset>
  );
}

export function RiskStatus({
  assignment,
  currency,
}: {
  assignment: PropRiskAssignment;
  currency: string;
}) {
  const evaluation = assignment.evaluation!;
  const locked = evaluation.status === "locked" || evaluation.status === "breached";
  const warning = evaluation.status === "warning";
  const Icon = locked ? LockKeyhole : warning ? AlertTriangle : ShieldCheck;
  const format = createMoneyFormatter(currency);
  const initialBalance = assignment.initialBalance;

  return (
    <div
      aria-live="polite"
      className={cn(
        "rounded-xl border p-2.5",
        locked
          ? "border-bear/30 bg-bear/5"
          : warning
            ? "border-amber-400/30 bg-amber-400/5"
            : "border-bull/25 bg-bull/5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-xs font-semibold",
            locked ? "text-bear" : warning ? "text-amber-300" : "text-bull",
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {locked ? "ĐÃ KHÓA GIAO DỊCH" : warning ? "CẢNH BÁO RỦI RO" : "ĐANG BẢO VỆ"}
        </span>
        <span className="text-xs text-ink-faint">{assignment.tradingDay}</span>
      </div>

      {evaluation.reason && (
        <p className="mt-1.5 text-xs text-ink-muted">
          {REASON_LABELS[evaluation.reason]}
        </p>
      )}

      <div className="mt-2 overflow-hidden rounded-lg border border-terminal-border bg-terminal-bg/45">
        <ObjectiveRow
          label={`Max Daily Loss: -${format(evaluation.dailyLossLimit)}`}
          result={formatMoneyResult(evaluation.dailyLossResult, initialBalance, format)}
          state={evaluation.dailyLossRemaining > 0 ? "pass" : "fail"}
        />
        <ObjectiveRow
          label={`Max Loss (${maxLossModeLabel(assignment.rules.maxLossMode)}): -${format(evaluation.maxLossLimit)}`}
          result={formatMoneyResult(evaluation.maxLossResult, initialBalance, format)}
          state={evaluation.maxLossRemaining > 0 ? "pass" : "fail"}
        />
        {evaluation.profitTarget != null && evaluation.profitTargetResult != null && (
          <ObjectiveRow
            label={`Profit Target: +${format(evaluation.profitTarget)}`}
            result={formatMoneyResult(evaluation.profitTargetResult, initialBalance, format)}
            state={evaluation.profitTargetMet ? "pass" : "pending"}
          />
        )}
        {assignment.rules.bestDayLimitBasisPoints != null && (
          <BestDayObjective assignment={assignment} format={format} />
        )}
        {evaluation.minimumTradingDays != null && (
          <ObjectiveRow
            label={`Minimum Trading Days: ${evaluation.minimumTradingDays}`}
            result={
              evaluation.tradingDays == null
                ? "Chờ dữ liệu xác thực"
                : `${evaluation.tradingDays} ngày`
            }
            state={
              evaluation.tradingDays == null
                ? "pending"
                : evaluation.tradingDays >= evaluation.minimumTradingDays
                  ? "pass"
                  : "pending"
            }
          />
        )}
      </div>

      {evaluation.historyQuality !== "authoritative" && (
        <p className="mt-2 flex items-start gap-1.5 text-xs leading-4 text-ink-faint">
          <CircleDashed size={11} className="mt-0.5 shrink-0" />
          Kết quả EOD trailing, Best Day và lịch sử chỉ gồm dữ liệu từ khi Guard được bật;
          không được xem là lịch sử chính thức trước thời điểm đó.
        </p>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <RiskMeter
          label="Headroom hôm nay"
          exceededLabel="Đã vượt hôm nay"
          value={evaluation.dailyLossRemaining}
          limit={evaluation.dailyLossLimit}
          floor={evaluation.equity - evaluation.dailyLossRemaining}
          format={format}
        />
        <RiskMeter
          label="Headroom tổng"
          exceededLabel="Đã vượt tổng"
          value={evaluation.maxLossRemaining}
          limit={evaluation.maxLossLimit}
          floor={evaluation.equity - evaluation.maxLossRemaining}
          format={format}
        />
      </div>
    </div>
  );
}

export function BestDayObjective({
  assignment,
  format,
}: {
  assignment: PropRiskAssignment;
  format: (value: number) => string;
}) {
  const evaluation = assignment.evaluation!;
  const total = evaluation.positiveDaysProfit ?? 0;
  const best = evaluation.bestDayProfit ?? 0;
  const other = Math.max(0, total - best);
  const hasData = total > 0 && evaluation.bestDayRatioBasisPoints != null;
  const ratio = hasData ? (evaluation.bestDayRatioBasisPoints ?? 0) / 100 : 0;

  return (
    <div className="grid gap-2 border-t border-terminal-border px-2.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(150px,1.2fr)_auto] sm:items-center">
      <div>
        <span className="block text-xs font-medium text-ink">
          Best Day: tối đa {formatPercent(assignment.rules.bestDayLimitBasisPoints ?? 0)}
        </span>
        <span className="mt-0.5 block text-xs text-ink-faint">
          {hasData ? `${ratio.toFixed(2)}% tổng ngày dương` : "Chờ ngày dương"}
        </span>
      </div>
      <div>
        <span className="flex h-1.5 overflow-hidden rounded-full bg-terminal-border">
          {total > 0 && (
            <>
              <span
                className="bg-brand"
                style={{ width: `${Math.min(100, (best / total) * 100)}%` }}
              />
              <span className="flex-1 bg-bull/70" />
            </>
          )}
        </span>
        <span className="mt-1 flex justify-between gap-2 text-xs tabular-nums text-ink-faint">
          <span>Best: {format(best)}</span>
          <span>Ngày dương khác: {format(other)}</span>
        </span>
      </div>
      <ObjectiveStateIcon
        state={!hasData ? "pending" : evaluation.bestDayMet ? "pass" : "pending"}
      />
    </div>
  );
}

export function ObjectiveRow({
  label,
  result,
  state,
}: {
  label: string;
  result: string;
  state: ObjectiveState;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-t border-terminal-border px-2.5 py-2 first:border-t-0">
      <span className="min-w-0 text-xs font-medium text-ink">{label}</span>
      <span className="text-right text-xs tabular-nums text-ink-muted">{result}</span>
      <ObjectiveStateIcon state={state} />
    </div>
  );
}

type ObjectiveState = "pass" | "fail" | "pending";

export function ObjectiveStateIcon({ state }: { state: ObjectiveState }) {
  if (state === "pass") {
    return <CheckCircle2 size={14} className="text-bull" aria-label="Đạt" />;
  }
  if (state === "fail") {
    return <XCircle size={14} className="text-bear" aria-label="Vi phạm" />;
  }
  return <CircleDashed size={14} className="text-amber-300" aria-label="Chưa đạt" />;
}

export function RiskMeter({
  label,
  exceededLabel,
  value,
  limit,
  floor,
  format,
}: {
  label: string;
  exceededLabel: string;
  value: number;
  limit: number;
  floor: number;
  format: (value: number) => string;
}) {
  const presentation = presentPropRiskHeadroom(value, limit);
  return (
    <div className="rounded-lg bg-terminal-bg/70 p-2">
      <span className="text-xs text-ink-faint">
        {presentation.exceeded ? exceededLabel : label}
      </span>
      <strong
        className={cn(
          "mt-0.5 block text-xs tabular-nums",
          presentation.exceeded ? "text-bear" : "text-ink",
        )}
      >
        {format(presentation.displayValue)}
      </strong>
      <span className="mt-0.5 block text-xs tabular-nums text-ink-faint">
        Ngưỡng equity: {format(floor)}
      </span>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-terminal-border">
        <span
          className={cn(
            "block h-full rounded-full",
            presentation.ratio > 0.4
              ? "bg-bull"
              : presentation.ratio > 0.15
                ? "bg-amber-400"
                : "bg-bear",
          )}
          style={{ width: `${presentation.ratio * 100}%` }}
        />
      </span>
    </div>
  );
}

export function Notice({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "warning" | "danger";
}) {
  return (
    <p
      role={tone === "danger" ? "alert" : undefined}
      className={cn(
        "flex items-start gap-2 rounded-lg border p-2.5 text-xs leading-4",
        tone === "danger"
          ? "border-bear/30 bg-bear/5 text-bear"
          : "border-amber-400/30 bg-amber-400/5 text-amber-200",
      )}
    >
      <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function RuleSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-terminal-bg/60 px-2 py-1.5">
      <span className="block text-xs uppercase tracking-wide text-ink-faint">{label}</span>
      <span className="mt-0.5 block text-xs font-medium text-ink">{value}</span>
    </div>
  );
}

export function CapitalSelect({
  value,
  balances,
  onChange,
}: {
  value: string;
  balances: readonly number[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-1 text-xs text-ink-muted">
      <span className="font-medium">Vốn gốc (gợi ý, cần xác nhận)</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs tabular-nums text-ink outline-hidden focus:border-brand focus-ring"
      >
        <option value="">Chọn vốn gốc</option>
        {balances.map((balance) => (
          <option key={balance} value={balance}>
            {new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(balance)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Field({
  label,
  value,
  onChange,
  inputMode,
  readOnly,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "decimal";
  readOnly?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="space-y-1 text-xs text-ink-muted">
      <span className="font-medium">{label}</span>
      <input
        value={value}
        inputMode={inputMode}
        readOnly={readOnly}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs tabular-nums text-ink outline-hidden read-only:text-ink-faint disabled:cursor-default disabled:opacity-55 focus:border-brand focus-ring"
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-1 text-xs text-ink-muted">
      <span className="font-medium">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs text-ink outline-hidden focus:border-brand focus-ring"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

export function IntegerField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [textValue, setTextValue] = useState(value == null ? "" : String(value));
  useEffect(() => {
    setTextValue(value == null ? "" : String(value));
  }, [value]);
  return (
    <label className="space-y-1 text-xs text-ink-muted">
      <span className="font-medium">{label}</span>
      <input
        value={textValue}
        inputMode="numeric"
        onChange={(event) => {
          const next = event.target.value;
          setTextValue(next);
          if (next.trim() === "") {
            onChange(null);
            return;
          }
          const parsed = Number(next);
          if (Number.isInteger(parsed)) onChange(parsed);
        }}
        className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs tabular-nums text-ink outline-hidden focus:border-brand focus-ring"
      />
    </label>
  );
}

export function PercentField({
  label,
  basisPoints,
  onChange,
  allowEmpty,
}: {
  label: string;
  basisPoints: number | null;
  onChange: (basisPoints: number) => void;
  allowEmpty?: boolean;
}) {
  const [value, setValue] = useState(
    basisPoints == null ? "" : String(basisPoints / 100),
  );
  useEffect(() => {
    setValue(basisPoints == null ? "" : String(basisPoints / 100));
  }, [basisPoints]);
  return (
    <label className="space-y-1 text-xs text-ink-muted">
      <span className="font-medium">{label}</span>
      <span className="relative block">
        <input
          value={value}
          inputMode="decimal"
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            if (allowEmpty && next.trim() === "") {
              onChange(0);
              return;
            }
            const percent = Number(next);
            if (Number.isFinite(percent)) onChange(Math.round(percent * 100));
          }}
          className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 pr-7 text-xs tabular-nums text-ink outline-hidden focus:border-brand focus-ring"
        />
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-ink-faint">
          %
        </span>
      </span>
    </label>
  );
}

export function ActionToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-terminal-bg/60 px-2 text-xs text-ink-muted hover:text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 accent-(--accent)"
      />
      {label}
    </label>
  );
}

export function patchRule<K extends keyof PropRiskRules>(
  setDraft: Dispatch<SetStateAction<GuardDraft | null>>,
  key: K,
  value: PropRiskRules[K],
) {
  setDraft((current) =>
    current
      ? { ...current, rules: { ...current.rules, [key]: value } }
      : current,
  );
}

export function patchAction<K extends keyof PropRiskActions>(
  setDraft: Dispatch<SetStateAction<GuardDraft | null>>,
  key: K,
  value: PropRiskActions[K],
) {
  setDraft((current) =>
    current
      ? { ...current, actions: { ...current.actions, [key]: value } }
      : current,
  );
}
