"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  Save,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import {
  getExecutionPropRisk,
  updateExecutionPropRisk,
} from "@/services/api/resources/executionApi";
import { presentPropRiskHeadroom } from "@/services/execution/propRiskEvaluation";
import {
  findExactPropRiskProfile,
  resolveProfileInitialBalance,
} from "@/services/execution/propRiskProfile";
import type {
  ExecutionAccountSummary,
  PropRiskActions,
  PropRiskAssignment,
  PropRiskGuard,
  PropRiskProfile,
  PropRiskRules,
} from "@/types/execution";
import { cn } from "@/utils/cn";
import {
  GuardDraft,
  REASON_LABELS,
  createMoneyFormatter,
  dailyReferenceLabel,
  draftFromGuard,
  formatMoneyResult,
  formatPercent,
  groupProfiles,
  maxLossModeLabel,
  mergeCatalogObjectivesWithLocalPolicy,

} from "./propRiskGuardModel";
import {
  ActionToggle,
  CapitalSelect,
  CustomProfileEditor,
  Field,
  LocalGuardPolicyEditor,
  Notice,
  ProfileObjectiveSummary,
  RiskStatus,
  patchAction,
  patchRule,
} from "./propRiskGuardParts";


export function PropRiskCompactStatus({
  account,
}: {
  account: ExecutionAccountSummary | null;
}) {
  const [assignment, setAssignment] = useState<PropRiskAssignment | null>(null);
  const accountId = account?.id;

  useEffect(() => {
    setAssignment(null);
    if (!accountId) return;

    let active = true;
    const refresh = () => {
      void getExecutionPropRisk(accountId)
        .then((guard) => {
          if (active) setAssignment(guard.assignment);
        })
        .catch(() => {
          if (active) setAssignment(null);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [accountId]);

  const currentAssignment = assignment?.accountId === accountId ? assignment : null;
  const evaluation = currentAssignment?.evaluation;
  if (!currentAssignment?.enabled) return null;

  const locked = evaluation?.status === "locked" || evaluation?.status === "breached";
  const warning = !evaluation || evaluation.status === "warning";
  const label = locked
    ? "Risk locked"
    : !evaluation
      ? "Risk syncing"
      : warning
        ? "Risk warning"
        : "Risk guard";

  return (
    <span
      aria-live="polite"
      title={
        evaluation?.reason
          ? REASON_LABELS[evaluation.reason]
          : evaluation
            ? currentAssignment.displayName
            : "Đang chờ heartbeat tài khoản đầu tiên; lệnh mới được fail-closed."
      }
      className={cn(
        "inline-flex min-h-7 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold",
        locked
          ? "border-bear/30 bg-bear/10 text-bear"
          : warning
            ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
            : "border-bull/25 bg-bull/10 text-bull",
      )}
    >
      {locked ? (
        <LockKeyhole size={11} />
      ) : warning ? (
        <AlertTriangle size={11} />
      ) : (
        <ShieldCheck size={11} />
      )}
      {label}
      {evaluation && (
        <span className="tabular-nums text-ink-muted">
          · {Math.max(0, evaluation.dailyLossRemaining).toFixed(0)} {account?.currency}
        </span>
      )}
    </span>
  );
}

export function PropRiskGuardCard({
  account,
}: {
  account: ExecutionAccountSummary;
}) {
  const latestAccount = useRef(account);
  latestAccount.current = account;
  const accountId = account.id;
  const [guard, setGuard] = useState<PropRiskGuard | null>(null);
  const [draft, setDraft] = useState<GuardDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setGuard(null);
    setDraft(null);
    setLoading(true);
    setError(null);
    void getExecutionPropRisk(accountId)
      .then((next) => {
        if (!active) return;
        setGuard(next);
        setDraft(draftFromGuard(next));
      })
      .catch(() => {
        if (active) setError("Không thể tải cấu hình bảo vệ quỹ.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountId]);

  const selectedProfile = useMemo(
    () => guard?.profiles.find((profile) => profile.id === draft?.profileId),
    [draft?.profileId, guard?.profiles],
  );
  const assignment = guard?.assignment ?? null;
  const exactAssignedProfile = useMemo(
    () =>
      assignment && guard
        ? findExactPropRiskProfile(
            guard.profiles,
            assignment.profileId,
            assignment.profileVersion,
          )
        : undefined,
    [assignment, guard],
  );
  const legacyAssignment = Boolean(assignment && !exactAssignedProfile);
  const hasLoadedGuard = guard !== null;
  const profileGroups = useMemo(() => groupProfiles(guard?.profiles ?? []), [guard?.profiles]);

  useEffect(() => {
    if (!hasLoadedGuard || saving) return;
    let active = true;
    let timeoutId: number | undefined;

    const refresh = async () => {
      try {
        const next = await getExecutionPropRisk(accountId);
        if (active) setGuard(next);
      } catch {
        // Keep the last known guard and unsaved edits visible.
      } finally {
        if (active) timeoutId = window.setTimeout(() => void refresh(), 5_000);
      }
    };

    timeoutId = window.setTimeout(() => void refresh(), 5_000);
    return () => {
      active = false;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [accountId, hasLoadedGuard, saving]);

  const chooseProfile = (profile: PropRiskProfile) => {
    setDraft((current) => {
      const suggestedCapital = resolveProfileInitialBalance(
        profile.capitalMode,
        profile.referenceBalances,
        latestAccount.current.balance ?? latestAccount.current.equity,
      );
      return {
        enabled: current?.enabled ?? false,
        profileId: profile.id,
        initialBalance: String(suggestedCapital ?? current?.initialBalance ?? ""),
        providerCode: profile.providerCode,
        programCode: profile.programCode,
        displayName: profile.displayName,
        timezone: profile.timezone,
        rules: profile.rulesLocked
          ? mergeCatalogObjectivesWithLocalPolicy(profile.rules, current?.rules)
          : { ...profile.rules },
        actions: current?.actions ? { ...current.actions } : { ...profile.actions },
      };
    });
    setError(null);
  };

  const save = async () => {
    if (!draft || !selectedProfile) {
      setError("Hãy chọn đúng quỹ, chương trình và giai đoạn trước khi lưu.");
      return;
    }
    const initialBalance = Number(draft.initialBalance);
    if (!Number.isFinite(initialBalance) || initialBalance <= 0) {
      setError("Vốn gốc phải là một số dương và cần được bạn xác nhận.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const next = await updateExecutionPropRisk({
        accountId,
        enabled: draft.enabled,
        profileId: draft.profileId,
        initialBalance,
        timezone: draft.timezone,
        rules: draft.rules,
        actions: draft.actions,
        displayName: draft.displayName,
        providerCode: draft.providerCode,
        programCode: draft.programCode,
      });
      setGuard(next);
      setDraft(draftFromGuard(next));
    } catch {
      setError("Không thể lưu cấu hình. Account chưa thay đổi.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-xl border border-terminal-border bg-terminal-panel-2/40 p-3">
        <div className="flex min-h-24 items-center justify-center gap-2 text-xs text-ink-muted">
          <LoaderCircle size={14} className="animate-spin text-brand" />
          Đang tải Prop Risk Guard…
        </div>
      </section>
    );
  }

  if (!draft || !guard) {
    return (
      <section
        role="alert"
        className="rounded-xl border border-bear/30 bg-bear/5 p-3 text-xs text-bear"
      >
        {error ?? "Prop Risk Guard hiện chưa khả dụng."}
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border border-terminal-border bg-terminal-panel-2/40">
      <div className="border-b border-terminal-border bg-[linear-gradient(120deg,rgba(124,92,255,0.14),transparent_58%)] p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand">
              <ShieldCheck size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <strong className="block text-xs text-ink">Prop Risk Guard</strong>
              <p className="mt-1 text-xs leading-4 text-ink-muted">
                Chọn đúng quỹ, chương trình và giai đoạn cho từng account. Guard áp dụng
                strategy từ catalog dữ liệu, không suy đoán giai đoạn từ broker hoặc login.
              </p>
            </div>
          </div>
          <label
            className={cn(
              "flex shrink-0 items-center gap-2 text-xs font-semibold",
              selectedProfile ? "cursor-pointer text-ink" : "cursor-default text-ink-faint",
            )}
          >
            <span>
              {!selectedProfile ? "Chưa cấu hình" : draft.enabled ? "Đang bật" : "Đang tắt"}
            </span>
            <input
              type="checkbox"
              checked={draft.enabled}
              disabled={!selectedProfile}
              onChange={(event) =>
                setDraft((current) =>
                  current ? { ...current, enabled: event.target.checked } : current,
                )
              }
              className="size-4 accent-(--accent)"
              aria-label="Bật bảo vệ tài khoản quỹ tự động"
            />
          </label>
        </div>
      </div>

      <div className="space-y-3 p-3">
        {assignment?.evaluation && !legacyAssignment && (
          <RiskStatus assignment={assignment} currency={account.currency} />
        )}

        {assignment?.enabled && !assignment.evaluation && !legacyAssignment && (
          <Notice tone="warning">
            Đang chờ heartbeat đầu tiên để tạo trạng thái theo dõi. Trong thời gian này,
            lệnh mới được chặn an toàn nếu bật fail-closed.
          </Notice>
        )}

        {legacyAssignment && (
          <Notice tone="warning">
            Cấu hình cũ không khớp một phiên bản catalog đang hoạt động. Hệ thống không tự
            đổi sang giai đoạn khác; hãy chọn lại và xác nhận một lần cho account này.
          </Notice>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-ink-muted">
            <span className="font-medium">Quỹ / chương trình / giai đoạn</span>
            <select
              value={draft.profileId}
              onChange={(event) => {
                const profile = guard.profiles.find(
                  (candidate) => candidate.id === event.target.value,
                );
                if (profile) chooseProfile(profile);
              }}
              disabled={guard.profiles.length === 0}
              className="h-10 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs text-ink outline-hidden disabled:cursor-default disabled:opacity-60 focus:border-brand focus-ring"
            >
              <option value="">Chọn chương trình / giai đoạn</option>
              {profileGroups.map(([providerCode, profiles]) => (
                <optgroup key={providerCode} label={providerCode.toUpperCase()}>
                  {profiles.map((profile) => (
                    <option key={`${profile.id}:${profile.version}`} value={profile.id}>
                      {profile.displayName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {selectedProfile?.capitalMode === "referenceBalances" ? (
            <CapitalSelect
              value={draft.initialBalance}
              balances={selectedProfile.referenceBalances}
              onChange={(value) => setDraft({ ...draft, initialBalance: value })}
            />
          ) : (
            <Field
              label="Vốn gốc chính xác"
              value={draft.initialBalance}
              onChange={(value) => setDraft({ ...draft, initialBalance: value })}
              inputMode="decimal"
              disabled={!selectedProfile}
            />
          )}
        </div>

        {guard.profiles.length === 0 && (
          <Notice tone="danger">
            Catalog profile chưa khả dụng. Guard không chọn profile mặc định và sẽ không bật.
          </Notice>
        )}

        {selectedProfile && (
          <>
            {selectedProfile.rulesLocked ? (
              <ProfileObjectiveSummary profile={selectedProfile} />
            ) : (
              <CustomProfileEditor draft={draft} setDraft={setDraft} />
            )}

            <LocalGuardPolicyEditor draft={draft} setDraft={setDraft} />

            <fieldset className="rounded-lg border border-terminal-border p-2.5">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                Tự động xử lý
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <ActionToggle
                  label="Chặn lệnh mới"
                  checked={draft.actions.blockNewOrders}
                  onChange={(checked) => patchAction(setDraft, "blockNewOrders", checked)}
                />
                <ActionToggle
                  label="Hủy toàn bộ pending"
                  checked={draft.actions.cancelPendingOrders}
                  onChange={(checked) => patchAction(setDraft, "cancelPendingOrders", checked)}
                />
                <ActionToggle
                  label="Đóng toàn bộ position"
                  checked={draft.actions.closeOpenPositions}
                  onChange={(checked) => patchAction(setDraft, "closeOpenPositions", checked)}
                />
                <ActionToggle
                  label="Fail closed khi mất dữ liệu"
                  checked={draft.actions.failClosedOnStaleData}
                  onChange={(checked) =>
                    patchAction(setDraft, "failClosedOnStaleData", checked)
                  }
                />
                <ActionToggle
                  label="Bắt buộc Stop Loss"
                  checked={draft.rules.requireStopLoss}
                  onChange={(checked) => patchRule(setDraft, "requireStopLoss", checked)}
                />
                <ActionToggle
                  label="Khóa khi đạt target ngày cục bộ"
                  checked={draft.actions.lockAfterProfitTarget}
                  onChange={(checked) =>
                    patchAction(setDraft, "lockAfterProfitTarget", checked)
                  }
                />
              </div>
            </fieldset>
          </>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-1.5 text-xs leading-4 text-ink-faint">
            <Zap size={11} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            Rule của quỹ và policy bảo vệ cục bộ được lưu riêng theo account. Các số lịch sử
            trước lúc bật Guard không được giả định là dữ liệu chính thức.
          </p>
          <button
            type="button"
            disabled={saving || !selectedProfile}
            onClick={() => void save()}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 text-xs font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:cursor-default disabled:opacity-50 focus-ring"
          >
            {saving ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <Save size={13} />
            )}
            {legacyAssignment ? "Xác nhận & lưu" : "Lưu cấu hình"}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-xs text-bear">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

