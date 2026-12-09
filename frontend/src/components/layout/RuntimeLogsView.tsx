"use client";

import { useAtomValue } from "jotai";
import { Download } from "lucide-react";
import { exportRuntimeLogs, runtimeLogSource } from "@/services/feedback/runtimeLogs";
import { useI18n } from "@/hooks/useI18n";
import { logsAtom } from "@/store/uiStore";
import { APP_LOCALES } from "@/i18n/localization";

const LEVELS = {
  info: { label: "panel.logInfo", className: "text-ink-muted" },
  warn: { label: "panel.logWarning", className: "text-choch" },
  error: { label: "panel.logError", className: "text-bear" },
} as const;

export function RuntimeLogsView() {
  const { t, language } = useI18n();
  const logs = useAtomValue(logsAtom);
  const dateTime = new Intl.DateTimeFormat(APP_LOCALES[language], {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 justify-end border-b border-terminal-border px-3 py-1">
        <button
          type="button"
          disabled={logs.length === 0}
          onClick={() => exportRuntimeLogs(logs)}
          className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-sm text-ink enabled:hover:bg-toolbar-hover disabled:opacity-40"
        >
          <Download size={14} aria-hidden="true" />
          {t("panel.exportRuntimeLogs")}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table aria-label={t("panel.logs")} className="w-full table-fixed text-left text-sm">
          <colgroup>
            <col className="w-40" />
            <col className="w-20" />
            <col className="w-24" />
            <col />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-terminal-panel text-ink-muted">
            <tr className="border-b border-terminal-border">
              <th scope="col" className="px-3 py-2 font-medium">{t("panel.logTime")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("panel.logLevel")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("panel.logSource")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("panel.logMessage")}</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-4 text-ink-muted">{t("panel.noEvents")}</td></tr>
            )}
            {logs.map(({ id, time, level, msg, context }) => (
              <tr key={id} className="border-b border-terminal-border align-top hover:bg-terminal-hover">
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">{dateTime.format(time * 1000)}</td>
                <td className={`px-3 py-2 font-medium ${LEVELS[level].className}`}>{t(LEVELS[level].label)}</td>
                <td className="px-3 py-2 text-ink-muted">{t(`panel.logSource.${runtimeLogSource(context)}`)}</td>
                <td className="px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-ink">
                  {msg}
                  {context && (
                    <div className="mt-0.5 text-xs text-ink-muted">
                      {context.event}{context.httpStatus !== undefined && ` · HTTP ${context.httpStatus}`}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
