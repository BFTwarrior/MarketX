"use client";

import type {
  ContinuousCopyConfig,
  ContinuousCopyGroupAction,
  ContinuousCopyGroupView,
  ContinuousCopyTargetWrite,
  ExecutionAccountSummary,
} from "@/types/execution";
import type { ContinuousCopyGroupDraft } from "@/services/execution/continuousCopier";
import { useI18n } from "@/hooks/useI18n";
import { CopierGroupHeader } from "./CopierGroupHeader";
import { CopierGroupMetrics } from "./CopierGroupMetrics";
import { CopierCoverageFields, CopierFilterFields, CopierGroupIdentityFields } from "./CopierGroupFields";
import { CopierGroupRuntimeControls } from "./CopierGroupRuntimeControls";
import { FollowerEditor } from "./FollowerEditor";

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
  return (
    <section className="min-w-0 rounded-xl border border-terminal-border bg-terminal-panel-2/30">
      <CopierGroupHeader
        draft={draft}
        view={view}
        accounts={accounts}
        dirty={dirty}
        busy={busy}
        onSave={onSave}
        onDiscard={onDiscard}
      />
      {view && <CopierGroupMetrics view={view} />}
      <div className="space-y-4 p-3 sm:p-4">
        <CopierGroupIdentityFields
          draft={draft}
          view={view}
          accounts={accounts}
          busy={busy}
          onChange={onChange}
          setGroup={setGroup}
        />
        <CopierCoverageFields
          draft={draft}
          view={view}
          setConfig={setConfig}
          setGroup={setGroup}
        />
        <CopierFilterFields draft={draft} setConfig={setConfig} />
        <fieldset>
          <legend className="text-xs font-semibold text-ink">
            {t("copier.continuous.followers")}
          </legend>
          <p className="mt-1 text-xs leading-4 text-ink-faint">
            {t("copier.continuous.followersDescription")}
          </p>
          <div className="mt-2 space-y-2">
            {draft.targets.map((target) => {
              const account = accounts.find(
                (item) => item.id === target.accountId,
              );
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
          <CopierGroupRuntimeControls
            view={view}
            dirty={dirty}
            busy={busy}
            archiveArmed={archiveArmed}
            onArchiveArmed={onArchiveArmed}
            onAction={onAction}
          />
        )}
      </div>
    </section>
  );
}
