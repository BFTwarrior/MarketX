"use client";

import { Activity, AlertCircle, Link2 } from "lucide-react";
import type { ContinuousCopyGroupView } from "@/types/execution";
import { useI18n } from "@/hooks/useI18n";
import { ActivityMetric } from "./continuousCopierControls";

export function CopierGroupMetrics({ view }: { view: ContinuousCopyGroupView }) {
  const { t } = useI18n();
  return (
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
  );
}
