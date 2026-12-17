"use client";

import { ChevronDown } from "lucide-react";
import { type AlertExpiryKind } from "@/store/alertModel";
import { type AlertForm } from "./useAlertForm";

const EXPIRY_KINDS: readonly AlertExpiryKind[] = [
  "never",
  "endOfDay",
  "oneWeek",
  "oneMonth",
  "custom",
];

/**
 * TradingView sizes its dropdowns to the value they show; native <select>
 * sizes to the longest option. Measure the current label so the chevron sits
 * right after the text instead of at the column edge.
 */
const labelWidthCache = new Map<string, number>();
function labelWidth(text: string): number {
  if (typeof document === "undefined") return text.length * 10;
  const font = '14px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
  const key = `${font}|${text}`;
  const cached = labelWidthCache.get(key);
  if (cached !== undefined) return cached;
  const context = document.createElement("canvas").getContext("2d");
  let width = text.length * 10;
  if (context) {
    context.font = font;
    width = context.measureText(text).width;
  }
  labelWidthCache.set(key, width);
  return width;
}

function widthForLabel(text: string): number {
  return Math.ceil(labelWidth(text) + 34);
}

export function TriggerAndExpiry({ form }: { form: AlertForm }) {
  const {
    copy, recurring, setRecurring, expiryKind, setExpiryKind, customExpiry, setCustomExpiry,
    expiryOptionLabel,
  } = form;
  return (
    <>
      {/* Trigger */}
      <div className="flex h-[30px] items-center">
        <span className="w-[131px] shrink-0 text-sm text-ink-muted">{copy("Trigger")}</span>
        <div className="relative min-w-0">
          <select
            aria-label="Alert trigger"
            data-testid="alert-frequency-select"
            value={recurring ? "recurring" : "once"}
            onChange={(event) => setRecurring(event.target.value === "recurring")}
            style={{
              width: widthForLabel(
                copy(recurring ? "Repeating (once per minute)" : "Only once"),
              ),
            }}
            className="h-[30px] appearance-none whitespace-nowrap bg-transparent pr-5 text-sm text-ink outline-hidden"
          >
            <option value="once">{copy("Only once")}</option>
            <option value="recurring">{copy("Repeating (once per minute)")}</option>
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-ink-faint"
          />
        </div>
      </div>

      {/* Expiry */}
      <div className="flex h-[30px] items-center">
        <span className="w-[131px] shrink-0 text-sm text-ink-muted">{copy("Expiry")}</span>
        <div className="relative min-w-0">
          <select
            aria-label="Alert expiry"
            data-testid="alert-expiry-select"
            value={expiryKind}
            onChange={(event) =>
              setExpiryKind(event.target.value as AlertExpiryKind)
            }
            style={{ width: widthForLabel(expiryOptionLabel(expiryKind)) }}
            className="h-[30px] appearance-none whitespace-nowrap bg-transparent pr-5 text-sm text-ink outline-hidden"
          >
            {EXPIRY_KINDS.map((kind) => {
              return (
                <option key={kind} value={kind}>
                  {expiryOptionLabel(kind)}
                </option>
              );
            })}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-ink-faint"
          />
        </div>
      </div>
      {expiryKind === "custom" && (
        <div className="flex items-start pt-1">
          <span className="w-[131px] shrink-0" />
          <input
            aria-label="Custom expiry"
            type="datetime-local"
            value={customExpiry}
            onChange={(event) => setCustomExpiry(event.target.value)}
            className="h-[34px] w-full rounded-lg border border-terminal-border bg-terminal-panel-2 px-2 text-sm text-ink outline-hidden focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15"
          />
        </div>
      )}
    </>
  );
}
