"use client";

import { LoaderCircle, RotateCcw, Save } from "lucide-react";
import type { ContinuousCopyGroupDraft } from "@/services/execution/continuousCopier";
import type { ExecutionAccountSummary } from "@/types/execution";
import type { ContinuousCopyGroupView } from "@/types/execution";
import { useI18n } from "@/hooks/useI18n";
import { RuntimeBadge } from "./continuousCopierControls";

export function CopierGroupHeader({
  draft,
  view,
  accounts,
  dirty,
  busy,
  onSave,
  onDiscard,
}: {
  draft: ContinuousCopyGroupDraft;
  view?: ContinuousCopyGroupView;
  accounts: ExecutionAccountSummary[];
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3 border-b border-terminal-border p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="truncate text-xs text-ink">
            {draft.groupId ? draft.group.name : t("copier.continuous.newGroup")}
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
          {accounts.find(
            (account) => account.id === draft.group.sourceAccountId,
          )
            ? t("copier.continuous.sourceAuthority", {
                account: accounts.find(
                  (account) => account.id === draft.group.sourceAccountId,
                )!.label,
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
  );
}
