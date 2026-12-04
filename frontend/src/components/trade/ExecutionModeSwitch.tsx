"use client";
import {
  executionModeAtom,
  mt5EnabledAtom,
  mt5ExecutionBlockReasonAtom,
  setExecutionModeAtom,
} from "@/store/mt5Store";
import { cn } from "@/utils/cn";
import { useAtomValue, useSetAtom } from "jotai";
import { Radio, Wifi } from "lucide-react";
import type { ExecutionMode } from "@/types/mt5";
import { useEffect } from "react";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { useI18n } from "@/hooks/useI18n";
import { getTradeWorkspaceCopy } from "@/i18n/tradeWorkspaceCopy";

const MODES: { value: ExecutionMode; label: string }[] = [
  { value: "simulator", label: "Sim" },
  { value: "mt5", label: "MT5" },
];

export function ExecutionModeSwitch() {
  const { language } = useI18n();
  const copy = getTradeWorkspaceCopy(language);
  const mode = useAtomValue(executionModeAtom);
  const enabled = useAtomValue(mt5EnabledAtom);
  const mt5AccessReason = useAtomValue(mt5ExecutionBlockReasonAtom);
  const setMode = useSetAtom(setExecutionModeAtom);
  const isolatedReplay = Boolean(useReplayClientProjection().snapshot);

  useEffect(() => {
    if (isolatedReplay && mode !== "simulator") setMode("simulator");
  }, [isolatedReplay, mode, setMode]);

  return (
    <div
      className="flex items-center gap-1 rounded-xs border border-terminal-border bg-terminal-bg p-0.5"
      role="group"
      aria-label={copy.mode}
    >
      {MODES.map((item) => {
        const active = mode === item.value;
        const disabled = item.value === "mt5" && (!enabled || isolatedReplay);
        return (
          <button
            key={item.value}
            disabled={disabled}
            onClick={() => setMode(item.value)}
            aria-pressed={active}
            className={cn(
              "flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/50",
              active
                ? item.value === "mt5"
                  ? "bg-bear/15 text-bear"
                  : "bg-toolbar-active text-ink"
                : "text-ink-muted hover:bg-terminal-hover hover:text-ink",
              disabled && "cursor-default opacity-45 hover:bg-transparent",
            )}
            title={
              disabled
                ? isolatedReplay
                  ? copy.replayDisabled
                  : copy.credentialsRequired
                : item.value === "mt5" && mt5AccessReason
                  ? mt5AccessReason
                  : copy.modeTitle(item.value === "simulator" ? copy.sim : item.label)
            }
          >
            {item.value === "mt5" ? <Wifi size={12} /> : <Radio size={12} />}
            {item.value === "simulator" ? copy.sim : item.label}
          </button>
        );
      })}
    </div>
  );
}
