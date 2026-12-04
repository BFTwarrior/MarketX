import { download } from "@/services/exporters";

const EVENTS = {
  "workspace.connecting": ["workspace", "Connecting to the guest workspace."],
  "workspace.connected": ["workspace", "Guest workspace connected."],
  "workspace.recovered": ["workspace", "Guest workspace connection recovered."],
  "workspace.local-only": ["workspace", "Guest workspace API is not configured; using local data."],
  "workspace.local-fallback": ["workspace", "Guest workspace request failed; using local data and retrying."],
  "network.offline": ["network", "The browser reported that it went offline."],
  "network.online": ["network", "The browser reported that it went online."],
  "mt5.catalog-ready": ["mt5", "MT5 symbol catalog loaded."],
  "mt5.catalog-failed": ["mt5", "MT5 symbol catalog request failed."],
  "mt5.stream-disabled": ["mt5", "MT5 streaming is disabled."],
  "mt5.bridge-warning": ["mt5", "The MT5 bridge reported a warning."],
} as const;

export type RuntimeLogSource = (typeof EVENTS)[keyof typeof EVENTS][0] | "app";
export type RuntimeLogLevel = "info" | "warn" | "error";

export interface RuntimeLogContext {
  event: keyof typeof EVENTS;
  httpStatus?: number;
  attempt?: number;
  retryInMs?: number;
  symbolCount?: number;
}

export interface RuntimeLog {
  id: number;
  time: number;
  level: RuntimeLogLevel;
  msg: string;
  context?: RuntimeLogContext;
}

export function runtimeLogSource(context?: RuntimeLogContext): RuntimeLogSource {
  return context ? EVENTS[context.event][0] : "app";
}

export function runtimeLogMessage(context: RuntimeLogContext): string {
  return EVENTS[context.event][1];
}

export function exportRuntimeLogs(logs: readonly RuntimeLog[]) {
  const exportedAt = new Date().toISOString();
  const entries = logs.map(({ id, time, level, context }) => ({
    id,
    timestamp: new Date(time * 1000).toISOString(),
    level,
    source: runtimeLogSource(context),
    event: context?.event ?? "app.unclassified",
    // Free-form messages can contain user data or credentials from upstream errors.
    message: context ? runtimeLogMessage(context) : undefined,
    httpStatus: context?.httpStatus,
    attempt: context?.attempt,
    retryInMs: context?.retryInMs,
    symbolCount: context?.symbolCount,
  }));
  const report = { schemaVersion: 1, product: "Market X", exportedAt, entries };
  download(
    `market-x-runtime-logs_${exportedAt.replace(/[:.]/g, "-")}.json`,
    JSON.stringify(report, null, 2),
    "application/json;charset=utf-8",
  );
}
