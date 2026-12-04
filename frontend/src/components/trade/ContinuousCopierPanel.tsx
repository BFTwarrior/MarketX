"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  Activity,
  AlertCircle,
  Archive,
  ChevronDown,
  CirclePause,
  Link2,
  LoaderCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Zap,
} from "lucide-react";
import {
  getContinuousCopyGroups,
  runContinuousCopyGroupAction,
  saveContinuousCopyGroup,
} from "@/services/api/resources/executionApi";
import {
  buildContinuousCopyGroupRequest,
  continuousCopyAllocationValue,
  continuousCopyGroupViewToDraft,
  createContinuousCopyGroupDraft,
  ensureContinuousCopyTargets,
  validateContinuousCopyGroupDraft,
  type ContinuousCopyGroupDraft,
} from "@/services/execution/continuousCopier";
import {
  executionAccountsAtom,
  selectedExecutionAccountIdAtom,
} from "@/store/executionRegistryStore";
import { pushToastAtom } from "@/store/toastStore";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import type {
  ContinuousCopyAllocation,
  ContinuousCopyConfig,
  ContinuousCopyGroupAction,
  ContinuousCopyGroupRuntimeStatus,
  ContinuousCopyGroupView,
  ContinuousCopyProtectionConfig,
  ContinuousCopyTargetRuntimeStatus,
  ContinuousCopyTargetWrite,
  ExecutionAccountSummary,
} from "@/types/execution";
import { cn } from "@/utils/cn";
import { useI18n } from "@/hooks/useI18n";
import type { Translate, TranslationKey } from "@/i18n/localization";
import {
  allocationForMode,
  allocationWithValue,
  continuousActionTitleKey,
  localizeAccountStatus,
  localizeContinuousValidation,
  localizeRuntimeStatus,
} from "./continuousCopierModel";
import {
  ActionButton,
  ActivityMetric,
  Field,
  IntegerInput,
  PercentInput,
  ProtectionPointInput,
  RuntimeBadge,
  Toggle,
  inputClass,
} from "./continuousCopierControls";
import { CopierGroupEditor } from "./copierEditors";

type RequestStatus = "idle" | "loading" | "saving" | "acting" | "error";

export function ContinuousCopierPanel() {
  const { t } = useI18n();
  const accounts = useAtomValue(executionAccountsAtom);
  const selectedAccountId = useAtomValue(selectedExecutionAccountIdAtom);
  const pushToast = useSetAtom(pushToastAtom);
  const { requestConfirm, dialog } = usePlatformDialog();
  const [groups, setGroups] = useState<ContinuousCopyGroupView[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ContinuousCopyGroupDraft | null>(null);
  const [baseline, setBaseline] = useState("");
  const [status, setStatus] = useState<RequestStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [archiveArmed, setArchiveArmed] = useState(false);
  const initialLoadStartedRef = useRef(false);
  const mutationInFlightRef = useRef(false);

  const selectedView = groups.find(
    (view) => view.group.id === selectedGroupId,
  );
  const signature = useMemo(() => JSON.stringify(draft), [draft]);
  const dirty = Boolean(draft && baseline && signature !== baseline);

  const installView = useCallback(
    (view: ContinuousCopyGroupView) => {
      const nextDraft = continuousCopyGroupViewToDraft(view, accounts);
      setGroups((current) => [
        view,
        ...current.filter((item) => item.group.id !== view.group.id),
      ]);
      setSelectedGroupId(view.group.id);
      setDraft(nextDraft);
      setBaseline(JSON.stringify(nextDraft));
      setMessage(null);
      setArchiveArmed(false);
    },
    [accounts],
  );

  const refresh = useCallback(
    async (resetSelection: boolean) => {
      if (!resetSelection && mutationInFlightRef.current) return;
      if (resetSelection) setStatus("loading");
      try {
        const next = await getContinuousCopyGroups();
        // Do not let a poll that started before a mutation replace the newer
        // response or make the editor appear idle while approval is pending.
        if (!resetSelection && mutationInFlightRef.current) return;
        setGroups(next);
        setStatus("idle");
        if (resetSelection) setMessage(null);
        if (!resetSelection) return;
        const preferred =
          next.find((item) => item.group.sourceAccountId === selectedAccountId) ??
          next[0];
        if (preferred) {
          const nextDraft = continuousCopyGroupViewToDraft(preferred, accounts);
          setSelectedGroupId(preferred.group.id);
          setDraft(nextDraft);
          setBaseline(JSON.stringify(nextDraft));
        } else {
          const nextDraft = createContinuousCopyGroupDraft(
            accounts,
            selectedAccountId,
          );
          setSelectedGroupId(null);
          setDraft(nextDraft);
          setBaseline(JSON.stringify(nextDraft));
        }
      } catch {
        if (!resetSelection) return;
        setStatus("error");
        setMessage(t("copier.continuous.unavailable"));
      }
    },
    [accounts, selectedAccountId, t],
  );

  useEffect(() => {
    if (initialLoadStartedRef.current) return;
    initialLoadStartedRef.current = true;
    void refresh(true);
  }, [refresh]);

  useEffect(() => {
    if (!draft || dirty || accounts.length === 0) return;
    const next = draft.group.sourceAccountId
      ? ensureContinuousCopyTargets(draft, accounts)
      : createContinuousCopyGroupDraft(accounts, selectedAccountId);
    const nextSignature = JSON.stringify(next);
    if (nextSignature === signature) return;
    setDraft(next);
    setBaseline(nextSignature);
  }, [accounts, dirty, draft, selectedAccountId, signature]);

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(false), 10_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const confirmDiscard = useCallback(
    async (description: string) =>
      !dirty ||
      requestConfirm({
        title: t("copier.continuous.unsaved"),
        description,
        confirmLabel: t("copier.continuous.discard"),
        cancelLabel: t("copier.continuous.cancel"),
        tone: "danger",
      }),
    [dirty, requestConfirm, t],
  );

  const selectView = async (view: ContinuousCopyGroupView) => {
    if (
      !(await confirmDiscard(
        t("copier.continuous.confirm.open"),
      ))
    ) {
      return;
    }
    installView(view);
  };

  const createGroup = async () => {
    if (
      !(await confirmDiscard(
        t("copier.continuous.confirm.create"),
      ))
    ) {
      return;
    }
    const nextDraft = createContinuousCopyGroupDraft(accounts, selectedAccountId);
    setSelectedGroupId(null);
    setDraft(nextDraft);
    setBaseline(JSON.stringify(nextDraft));
    setMessage(null);
    setArchiveArmed(false);
  };

  const refreshFromServer = async () => {
    if (
      !(await confirmDiscard(
        t("copier.continuous.confirm.refresh"),
      ))
    ) {
      return;
    }
    await refresh(true);
  };

  const save = async () => {
    if (!draft) return;
    const validation = validateContinuousCopyGroupDraft(draft);
    if (validation.length) {
      setMessage(
        validation
          .map((item) => localizeContinuousValidation(t, item))
          .join(" "),
      );
      return;
    }
    mutationInFlightRef.current = true;
    setStatus("saving");
    setMessage(null);
    try {
      const saved = await saveContinuousCopyGroup(
        buildContinuousCopyGroupRequest(draft),
      );
      installView(saved);
      setStatus("idle");
      pushToast({
        title: draft.groupId
          ? t("copier.continuous.toast.updated")
          : t("copier.continuous.toast.created"),
        message: t("copier.continuous.toast.saved"),
        variant: "success",
      });
    } catch {
      setStatus("error");
      setMessage(
        t("copier.continuous.saveError"),
      );
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  const runAction = async (action: ContinuousCopyGroupAction) => {
    if (!selectedView) return;
    mutationInFlightRef.current = true;
    setStatus("acting");
    setMessage(null);
    try {
      const saved = await runContinuousCopyGroupAction({
        groupId: selectedView.group.id,
        expectedRevision: selectedView.group.revision,
        action,
      });
      installView(saved);
      setStatus("idle");
      pushToast({
        title: t(continuousActionTitleKey(action)),
        message:
          action === "reconcile"
            ? t("copier.continuous.toast.reconcileMessage")
            : t("copier.continuous.toast.actionMessage"),
        variant: "success",
      });
    } catch {
      setStatus("error");
      setMessage(t("copier.continuous.actionError"));
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  if (status === "loading" && !draft) {
    return (
      <div className="grid min-h-64 place-items-center" aria-live="polite">
        <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
          <LoaderCircle size={15} className="animate-spin" />
          {t("copier.continuous.loading")}
        </span>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-auto p-3 sm:p-4">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-col gap-3 border-b border-terminal-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                {t("copier.continuous.title")}
              </h2>
              <span className="rounded-md border border-bull/25 bg-bull/10 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-bull">
                {t("copier.continuous.badge")}
              </span>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-4 text-ink-muted sm:text-xs sm:leading-5">
              {t("copier.continuous.description")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshFromServer()}
            disabled={status === "loading" || status === "saving" || status === "acting"}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-terminal-border-strong px-3 text-xs font-semibold text-ink-muted transition-colors hover:border-brand/45 hover:text-brand disabled:opacity-45 focus-ring sm:min-h-9"
          >
            <RefreshCw size={13} aria-hidden="true" />
            {t("copier.continuous.refresh")}
          </button>
        </header>

        {message && (
          <div
            role="alert"
            className="mt-3 flex gap-2 rounded-xl border border-bear/25 bg-bear/5 p-3 text-xs leading-4 text-bear"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        <div className="mt-4 grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
          <aside aria-label={t("copier.continuous.groupsAria")} className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <strong className="block text-xs text-ink">
                  {t("copier.continuous.groups")}
                </strong>
                <span className="text-xs text-ink-faint">
                  {t("copier.continuous.groupCount", { count: groups.length })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void createGroup()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-ring sm:min-h-9"
              >
                <Plus size={13} aria-hidden="true" />
                {t("copier.continuous.new")}
              </button>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {groups.map((view) => {
                const account = accounts.find(
                  (item) => item.id === view.group.sourceAccountId,
                );
                const active = view.group.id === selectedGroupId;
                return (
                  <button
                    key={view.group.id}
                    type="button"
                    onClick={() => void selectView(view)}
                    aria-pressed={active}
                    className={cn(
                      "min-h-[76px] rounded-xl border p-3 text-left transition-colors focus-ring",
                      active
                        ? "border-brand/45 bg-brand/10"
                        : "border-terminal-border bg-terminal-panel-2/45 hover:border-terminal-border-strong",
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <strong className="truncate text-xs text-ink">
                        {view.group.name}
                      </strong>
                      <RuntimeBadge status={view.group.runtimeStatus} />
                    </span>
                    <span className="mt-1 block truncate text-xs text-ink-faint">
                      {t("copier.continuous.source", {
                        account: account?.label ?? view.group.sourceAccountId,
                      })}
                    </span>
                    <span className="mt-2 flex items-center gap-3 text-xs uppercase tracking-wide text-ink-faint">
                      <span>{t("copier.continuous.links", { count: view.activeLinks })}</span>
                      <span>{t("copier.continuous.queued", { count: view.pendingWork })}</span>
                      <span className={view.unresolvedErrors ? "text-bear" : undefined}>
                        {t("copier.continuous.errors", { count: view.unresolvedErrors })}
                      </span>
                    </span>
                  </button>
                );
              })}
              {groups.length === 0 && (
                <div className="rounded-xl border border-dashed border-terminal-border-strong bg-terminal-panel-2/25 p-4 text-xs leading-4 text-ink-faint sm:col-span-2 xl:col-span-1">
                  {t("copier.continuous.emptyGroups")}
                </div>
              )}
            </div>
          </aside>

          {draft ? (
            <CopierGroupEditor
              draft={draft}
              view={selectedView}
              accounts={accounts}
              dirty={dirty}
              busy={status === "loading" || status === "saving" || status === "acting"}
              archiveArmed={archiveArmed}
              onArchiveArmed={setArchiveArmed}
              onChange={setDraft}
              onSave={() => void save()}
              onDiscard={() => {
                if (selectedView) installView(selectedView);
                else void createGroup();
              }}
              onAction={(action) => void runAction(action)}
            />
          ) : (
            <div className="grid min-h-64 place-items-center rounded-xl border border-dashed border-terminal-border-strong text-xs text-ink-faint">
              {t("copier.continuous.selectGroup")}
            </div>
          )}
        </div>
      </div>
      {dialog}
    </div>
  );
}



