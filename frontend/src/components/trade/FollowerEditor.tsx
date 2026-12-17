"use client";

import { ChevronDown } from "lucide-react";
import type {
  ContinuousCopyProtectionConfig,
  ContinuousCopyTargetRuntimeStatus,
  ContinuousCopyTargetWrite,
  ExecutionAccountSummary,
} from "@/types/execution";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { RuntimeBadge } from "./continuousCopierControls";
import { localizeAccountStatus } from "./continuousCopierModel";
import { FollowerProtectionFields, FollowerSizingFields } from "./FollowerEditorFields";
import { SymbolMappingEditor } from "./SymbolMappingEditor";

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
    setConfig({ protection: { ...target.config.protection, ...patch } });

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
        <ChevronDown
          size={14}
          className="shrink-0 text-ink-faint transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 border-t border-terminal-border p-3">
        {statusMessage && (
          <p className="rounded-lg bg-terminal-panel px-2.5 py-2 text-xs leading-4 text-ink-muted">
            {statusMessage}
          </p>
        )}
        <FollowerSizingFields target={target} setConfig={setConfig} />
        <SymbolMappingEditor
          mapping={target.config.symbolMapping}
          onChange={(symbolMapping) => setConfig({ symbolMapping })}
        />
        <FollowerProtectionFields
          protection={target.config.protection}
          setProtection={setProtection}
        />
      </div>
    </details>
  );
}
