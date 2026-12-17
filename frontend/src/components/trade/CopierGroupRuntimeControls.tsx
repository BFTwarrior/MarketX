"use client";

import {
  Archive,
  CirclePause,
  RefreshCw,
  Zap,
} from "lucide-react";
import type {
  ContinuousCopyGroupAction,
  ContinuousCopyGroupView,
} from "@/types/execution";
import { useI18n } from "@/hooks/useI18n";
import { ActionButton } from "./continuousCopierControls";

export function CopierGroupRuntimeControls({
  view,
  dirty,
  busy,
  archiveArmed,
  onArchiveArmed,
  onAction,
}: {
  view: ContinuousCopyGroupView;
  dirty: boolean;
  busy: boolean;
  archiveArmed: boolean;
  onArchiveArmed: (armed: boolean) => void;
  onAction: (action: ContinuousCopyGroupAction) => void;
}) {
  const { t } = useI18n();
  return (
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
  );
}
