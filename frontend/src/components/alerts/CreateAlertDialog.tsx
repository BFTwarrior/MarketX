"use client";
/**
 * TradingView-style centered alert composer.
 *
 * Geometry follows the TradingView desktop/web dialog captured on 2026-10-25:
 * 480px card, 70px header (20px title + ghost symbol pill + pop-out/close), a
 * 131px label column beside a 305px control column, 34px controls with 8px
 * gaps, 30px text-button rows for trigger/expiry/message/notifications, and a
 * 67px footer with a secondary cancel button and a solid primary action.
 *
 * Presentation-only: it writes through the existing alert store
 * (`createAlert` / `updateAlert`), so the Phase 1 data model and the alert
 * engine are untouched. `AlertEditDialog` reuses the same component with
 * `mode="edit"` so creation and editing share one layout.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useAtomValue } from "jotai";
import { symbolAtom } from "@/store/chartStore";
import { themeAtom } from "@/store/uiStore";
import {
  marketCandleSeriesAtom,
  marketQuoteAtom,
  selectedTimeframeAtom,
} from "@/store/marketDataStore";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { useAlertStore, type Alert, type AlertCondition } from "@/store/alertStore";
import {
  ALERT_CHANNELS,
  MAX_ALERT_MESSAGE_LENGTH,
  alertChannelsFromFlags,
  expiresAtForExpiryKind,
  type AlertChannel,
  type AlertExpiryKind,
} from "@/store/alertModel";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { symbolAliasCandidates } from "@/services/market-data/symbolAliases";
import { conditionForTargetSide } from "@/services/alertConditions";
import { fmtPrice } from "@/utils/format";
import { useI18n } from "@/hooks/useI18n";
import { translateLegacyCopy } from "@/i18n/documentLocalization";
import { Dropdown } from "@/components/ui/Dropdown";
import { cn } from "@/utils/cn";

/** TV's operator list: two-way crossing first, then the directional variants. */
type OperatorValue = "cross" | "crossUp" | "crossDown" | "above" | "below";

const OPERATORS: readonly OperatorValue[] = [
  "cross",
  "crossUp",
  "crossDown",
  "above",
  "below",
];

const OPERATOR_LABEL: Record<OperatorValue, string> = {
  cross: "Crossing",
  crossUp: "Crossing up",
  crossDown: "Crossing down",
  above: "Above",
  below: "Below",
};

const EXPIRY_KINDS: readonly AlertExpiryKind[] = [
  "never",
  "endOfDay",
  "oneWeek",
  "oneMonth",
  "custom",
];

const EXPIRY_LABEL: Record<AlertExpiryKind, string> = {
  never: "No limit",
  endOfDay: "End of day",
  oneWeek: "1 week",
  oneMonth: "1 month",
  custom: "Custom date",
};

const CHANNEL_LABEL: Record<AlertChannel, string> = {
  popup: "App",
  sound: "Sound",
  email: "Email",
  emailPlain: "Plain-text email",
  webhook: "Webhook",
  browser: "Popup",
  push: "Push",
  telegram: "Telegram",
  discord: "Discord",
};

type ConditionRow = {
  key: string;
  operator: OperatorValue;
  price: string;
};

let rowSequence = 0;
function newRow(price = ""): ConditionRow {
  rowSequence += 1;
  return { key: `row-${rowSequence}`, operator: "cross", price };
}

/** TV prints grouped prices ("80,472.4"); parse the same text back. */
function parseTargetPrice(value: string): number {
  return Number(value.replace(/,/g, "").trim());
}

function formatTargetPrice(value: number, precision: number): string {
  return fmtPrice(value, precision);
}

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

function localDateTimeValue(epochSeconds: number | null | undefined): string {  if (typeof epochSeconds !== "number" || !Number.isFinite(epochSeconds)) {
    return "";
  }
  const date = new Date(epochSeconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  ].join("T");
}

function formatExpiryTimestamp(epochSeconds: number, locale: string): string {
  // Every shipped language formats through Intl so the expiry timestamp reads
  // natively (locale-specific date-time strings and "Oct 26, 2026, 12:30 PM", …).
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(epochSeconds * 1000));
}

/** TV's alert dialog opens with App + pop-up preselected. */
const TV_DEFAULT_CHANNELS: AlertChannel[] = ["popup", "browser"];

function useLivePrice(symbol: string): number | undefined {
  const timeframe = useAtomValue(selectedTimeframeAtom);
  const quote = useAtomValue(marketQuoteAtom(symbol));
  const candles = useAtomValue(marketCandleSeriesAtom(symbol, timeframe));
  if (quote?.last != null && Number.isFinite(quote.last) && quote.last > 0) {
    return quote.last;
  }
  const close = candles.at(-1)?.close;
  return close != null && Number.isFinite(close) && close > 0 ? close : undefined;
}

export interface AlertFormDialogProps {
  open: boolean;
  mode: "create" | "edit";
  alert?: Alert | null;
  initialSymbol?: string;
  initialPrice?: number;
  onClose: () => void;
  onSaved?: (alert: Alert) => void;
}

/**
 * One centered modal for both creation and editing. It intentionally only
 * handles price alerts; drawing alerts still enter through their drawing
 * context menu and keep their immutable technical target read-only here.
 */
export function AlertFormDialog({
  open,
  mode,
  alert,
  initialSymbol,
  initialPrice,
  onClose,
  onSaved,
}: AlertFormDialogProps) {
  const chartSymbol = useAtomValue(symbolAtom);
  const marketSymbols = useMarketSymbols();
  const createAlert = useAlertStore((s) => s.createAlert);
  const updateAlert = useAlertStore((s) => s.updateAlert);
  const deleteAlert = useAlertStore((s) => s.deleteAlert);
  const { language, locale } = useI18n();
  const copy = useCallback(
    (text: string) => translateLegacyCopy(language, text),
    [language],
  );

  const [symbol, setSymbol] = useState(initialSymbol ?? chartSymbol);

  /** TV's short instrument label (no exchange prefix). */
  const displaySymbol = symbol.split(":").pop() ?? symbol;

  /** TV's generated message concatenates the symbol directly with its localized condition label, then adds a space before the target price. */
  const generatedMessage = useCallback(
    (operator: OperatorValue, target: number, targetPrecision: number) =>
      `${displaySymbol}${copy(OPERATOR_LABEL[operator])} ${fmtPrice(target, targetPrecision)}`,
    [copy, displaySymbol],
  );
  const [rows, setRows] = useState<ConditionRow[]>([newRow()]);
  const priceEditedRef = useRef(false);
  const [recurring, setRecurring] = useState(false);
  const [expiryKind, setExpiryKind] = useState<AlertExpiryKind>("oneMonth");
  const [customExpiry, setCustomExpiry] = useState("");
  const [message, setMessage] = useState("");
  const [messageCustom, setMessageCustom] = useState(false);
  const [channels, setChannels] = useState<AlertChannel[]>(TV_DEFAULT_CHANNELS);
  const [messageExpanded, setMessageExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const theme = useAtomValue(themeAtom);
  const ctaColor = theme === "light" ? "#1a1a1a" : "#2962ff";

  const livePrice = useLivePrice(symbol);
  const precision =
    symbolAliasCandidates(symbol)
      .map((candidate) => getMarketSymbol(candidate)?.pricePrecision)
      .find((value): value is number => value !== undefined) ?? 2;
  const sortedSymbols = marketSymbols.map((item) => item.id);
  const geometryLocked = Boolean(
    mode === "edit" && alert?.technicalTarget && alert.technicalTarget.kind !== "fixed-price",
  );
  const channelLocked = Boolean(
    mode === "edit" && alert?.technicalTarget?.kind === "dynamic-channel",
  );
  const isDrawingTarget = Boolean(
    mode === "edit" && alert?.technicalTarget && alert.technicalTarget.kind !== "fixed-price",
  );
  const canAddCondition = mode === "create" && rows.length < 3;

  /** Same text the expiry option renders, reused for the select width. */
  const expiryOptionLabel = (kind: AlertExpiryKind): string => {
    if (kind === "custom") return copy(EXPIRY_LABEL.custom);
    const timestamp = expiresAtForExpiryKind(kind);
    return kind === "never" || timestamp === null
      ? copy(EXPIRY_LABEL.never)
      : formatExpiryTimestamp(timestamp, locale);
  };

  /** TV's price field has up/down spinners that step by the instrument tick. */
  const stepPrice = (key: string, direction: 1 | -1) => {
    const step = Number(`1e-${precision}`);
    const row = rows.find((item) => item.key === key);
    const parsed = parseTargetPrice(row?.price ?? "");
    const base = Number.isFinite(parsed) && parsed > 0 ? parsed : livePrice ?? 0;
    const next = Math.max(step, Number((base + direction * step).toFixed(precision)));
    priceEditedRef.current = true;
    updateRow(key, { price: formatTargetPrice(next, precision) });
  };

  // Load the edit target, or reset to a clean create form, once per opening.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setMessageExpanded(false);
    if (mode === "edit" && alert) {
      setSymbol(alert.symbol);
      const editPrecision =
        symbolAliasCandidates(alert.symbol)
          .map((candidate) => getMarketSymbol(candidate)?.pricePrecision)
          .find((value): value is number => value !== undefined) ?? 2;
      setRows([
        {
          key: "row-edit",
          operator: alert.condition,
          price: formatTargetPrice(alert.price, editPrecision),
        },
      ]);
      priceEditedRef.current = true;
      setRecurring(alert.recurring);
      setExpiryKind(alert.expiryKind ?? "never");
      setCustomExpiry(
        alert.expiryKind === "custom"
          ? localDateTimeValue(alert.expiresAt)
          : "",
      );
      setMessage(alert.message ?? "");
      setMessageCustom(alert.messageCustom ?? Boolean(alert.message));
      setChannels(
        alert.channels ??
          alertChannelsFromFlags({
            toast: alert.toast,
            sound: alert.sound,
            email: alert.email,
            emailPlain: alert.emailPlain,
            webhook: alert.webhook,
            browser: alert.browser,
            push: alert.push,
            telegram: alert.telegram,
            discord: alert.discord,
          }),
      );
      return;
    }
    setSymbol(initialSymbol ?? chartSymbol);
    const prefill = initialPrice != null && Number.isFinite(initialPrice) && initialPrice > 0;
    setRows([newRow(prefill ? formatTargetPrice(initialPrice, getMarketSymbol(initialSymbol ?? chartSymbol)?.pricePrecision ?? precision) : "")]);
    priceEditedRef.current = prefill;
    setRecurring(false);
    setExpiryKind("oneMonth");
    setCustomExpiry("");
    setMessage("");
    setMessageCustom(false);
    setChannels(TV_DEFAULT_CHANNELS);
    // Depends on `alert?.id`, not on `alert`. This effect must run once per
    // opening: while the dialog is open the store keeps replacing the alert
    // object it points at (a recurring alert stamps a new trigger time on every
    // tick at alertStore.ts:722-735, and remote snapshots replace the whole
    // list), so depending on the object would reset the form mid-edit and throw
    // away whatever the user has typed in price/message/channels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, alert?.id, initialSymbol, initialPrice, chartSymbol]);

  // Fill the first target with the live quote until the user types a price.
  useEffect(() => {
    if (!open || mode === "edit" || priceEditedRef.current) return;
    if (livePrice == null) return;
    setRows((current) =>
      current.map((row, index) =>
        index === 0 && row.price === ""
          ? { ...row, price: formatTargetPrice(livePrice, precision) }
          : row,
      ),
    );
  }, [livePrice, open, mode, precision, symbol]);

  // Keep the TV-style auto message in sync until it is edited by the user.
  useEffect(() => {
    if (!open || messageCustom) return;
    if (mode === "edit" && !alert?.message && !alert?.messageCustom) return;
    const first = rows[0];
    const target = parseTargetPrice(first?.price ?? "");
    if (!Number.isFinite(target) || target <= 0) return;
    setMessage(generatedMessage(first.operator, target, precision));
    // `generatedMessage` closes over `displaySymbol` and the localized `copy`,
    // so it is recreated on every render. Listing it keeps the effect correct;
    // the guards above make the extra runs cheap, and `setMessage` with an
    // unchanged value does not re-render.
  }, [alert?.message, alert?.messageCustom, generatedMessage, livePrice, messageCustom, mode, open, rows, symbol, precision, displaySymbol]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (typeof document === "undefined" || !open) return null;

  const notificationSummary =
    channels.length === 0
      ? copy("None")
      : channels.map((channel) => copy(CHANNEL_LABEL[channel])).join(", ");

  const resolveOperator = (operator: OperatorValue, target: number): AlertCondition => {
    if (operator === "cross") {
      return conditionForTargetSide("crossUp", target, livePrice);
    }
    return operator;
  };


  const updateRow = (key: string, patch: Partial<ConditionRow>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    if (!canAddCondition) return;
    setRows((current) => [
      ...current,
      {
        ...newRow(livePrice != null ? formatTargetPrice(livePrice, precision) : ""),
      },
    ]);
  };

  const removeRow = (key: string) => {
    setRows((current) =>
      current.length === 1 ? current : current.filter((row) => row.key !== key),
    );
  };

  const submit = () => {
    setError(null);
    if (!symbol.trim()) {
      setError(copy("Choose a market symbol first."));
      return;
    }
    const parsed = rows.map((row) => ({ row, target: parseTargetPrice(row.price) }));
    if (parsed.some(({ target }) => !Number.isFinite(target) || target <= 0)) {
      setError(copy("Enter a target price greater than zero."));
      return;
    }

    let expiresAt: number | null = null;
    if (expiryKind === "custom") {
      const customMs = customExpiry ? Date.parse(customExpiry) : Number.NaN;
      if (!Number.isFinite(customMs) || customMs <= Date.now()) {
        setError(copy("Choose a custom expiry date in the future."));
        return;
      }
      expiresAt = customMs / 1000;
    } else {
      expiresAt = expiresAtForExpiryKind(expiryKind);
    }
    if (expiryKind !== "never" && expiresAt === null) {
      setError(copy("Choose an alert expiry."));
      return;
    }
    if (expiresAt !== null && expiresAt * 1000 <= Date.now()) {
      setError(copy("Choose an alert expiry in the future."));
      return;
    }

    const messageFor = (row: ConditionRow, target: number) =>
      messageCustom && message.trim()
        ? message.trim()
        : generatedMessage(row.operator, target, precision);

    try {
      if (mode === "create") {
        let firstCreated: Alert | undefined;
        for (const { row, target } of parsed) {
          const condition = resolveOperator(row.operator, target);
          const created = createAlert({
            symbol,
            condition,
            price: target,
            recurring,
            expiryKind,
            expiresAt,
            message: messageFor(row, target),
            messageCustom,
            channels,
          });
          firstCreated ??= created;
        }
        if (firstCreated) onSaved?.(firstCreated);
        onClose();
        return;
      }
      if (!alert) return;
      const { row, target } = parsed[0];
      const condition = resolveOperator(row.operator, target);
      updateAlert(alert.id, {
        condition,
        price: target,
        recurring,
        expiryKind,
        expiresAt,
        message: messageFor(row, target),
        messageCustom,
        channels,
        ...(alert.technicalTarget?.kind === "fixed-price"
          ? {
              technicalTarget: {
                version: 1 as const,
                kind: "fixed-price" as const,
                price: target,
              },
            }
          : {}),
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : copy("The alert could not be saved."),
      );
    }
  };

  return createPortal(
    <div
      data-chart-ui
      className="platform-dialog-overlay fixed inset-0 z-1350 flex items-center justify-center bg-(--scrim) p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        data-testid="create-alert-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={mode === "create" ? "Create alert" : "Edit alert"}
        style={{ ["--alert-cta" as string]: ctaColor } as React.CSSProperties}
        className="platform-dialog flex max-h-[min(88vh,640px)] w-full max-w-[480px] flex-col overflow-hidden rounded-md border border-terminal-border-strong bg-terminal-panel shadow-floating"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header: title + symbol pill + pop-out/close (TradingView 70px header) */}
        <div
          data-dialog-header
          className="flex h-[70px] shrink-0 items-center gap-2 border-b border-terminal-border px-5"
        >
          <span className="shrink-0 text-xl font-semibold text-ink">
            {mode === "edit" ? copy("Edit alert") : copy("Create alert")}
          </span>
          <div className="relative flex w-[160px] shrink-0 items-center">
            <span
              aria-hidden
              className="pointer-events-none absolute left-2 h-2 w-2 rounded-full bg-ink-muted"
            />
            <select
              aria-label="Alert symbol"
              data-testid="alert-symbol-select"
              value={symbol}
              disabled={mode === "edit"}
              onChange={(event) => {
                setSymbol(event.target.value);
                priceEditedRef.current = false;
                setRows([newRow()]);
              }}
              className="h-[34px] w-full appearance-none truncate rounded-lg border border-transparent bg-transparent pl-5 pr-7 text-base font-semibold text-ink outline-hidden hover:bg-terminal-hover focus:border-[#2962ff] disabled:opacity-80"
            >
              {sortedSymbols.map((id) => (
                <option key={id} value={id}>
                  {id.split(":").pop() ?? id}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint"
            />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-4">
            <button
              type="button"
              data-testid="alert-popout"
              aria-disabled="true"
              aria-label={copy("Pop out alert")}
              title={copy("Pop out to a separate window (not implemented)")}
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink"
            >
              <PopOutGlyph />
            </button>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4">
          {/* Condition section */}
          <div className="grid grid-cols-[131px_minmax(0,1fr)] items-start">
            <span className="pt-[9px] text-sm text-ink-muted">{copy("Condition")}</span>
            <div className="space-y-2">
              <div
                aria-label="Condition type"
                data-testid="alert-condition-type"
                className="flex h-[34px] items-center rounded-lg border border-transparent bg-terminal-panel-3 px-2 text-sm text-ink"
              >
                {isDrawingTarget ? copy("Drawing target") : copy("Price")}
              </div>

              {rows.map((row, index) => (
                <div key={row.key} className="space-y-2" data-testid="alert-condition-row">
                  <div className="relative min-w-0">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint">
                      <CrossingGlyph />
                    </span>
                    <select
                      aria-label="Condition operator"
                      data-testid={index === 0 ? "alert-operator-select" : undefined}
                      value={row.operator}
                      disabled={channelLocked}
                      onChange={(event) =>
                        updateRow(row.key, {
                          operator: event.target.value as OperatorValue,
                        })
                      }
                      className="h-[34px] w-full appearance-none rounded-lg border border-terminal-border bg-terminal-panel-2 pl-8 pr-8 text-sm text-ink outline-hidden hover:bg-terminal-hover focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15 disabled:opacity-60"
                    >
                      {OPERATORS.map((value) => (
                        <option key={value} value={value}>
                          {copy(OPERATOR_LABEL[value])}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={14}
                      className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
                    />
                  </div>
                  <div className="relative min-w-0">
                    <input
                      aria-label="Target price"
                      data-testid={index === 0 ? "alert-price-input" : `alert-price-input-${index}`}
                      type="text"
                      inputMode="decimal"
                      autoFocus={index === 0}
                      value={row.price}
                      disabled={geometryLocked && index === 0}
                      onChange={(event) => {
                        priceEditedRef.current = true;
                        updateRow(row.key, { price: event.target.value });
                      }}
                      onBlur={() => {
                        const parsed = parseTargetPrice(row.price);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          updateRow(row.key, {
                            price: formatTargetPrice(parsed, precision),
                          });
                        }
                      }}
                      placeholder={
                        livePrice != null
                          ? `Live ${formatTargetPrice(livePrice, precision)}`
                          : "Price"
                      }
                      className="h-[34px] w-full rounded-lg border border-terminal-border bg-terminal-panel-2 px-2 pr-7 text-sm tabular-nums text-ink outline-hidden placeholder:text-ink-faint focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15 disabled:opacity-60"
                    />
                    {rows.length === 1 && (
                      <div className="absolute right-1 top-1/2 flex h-[32px] w-[18px] -translate-y-1/2 flex-col items-center justify-center">
                        <button
                          type="button"
                          aria-label={copy("Increase price")}
                          title={copy("Increase price")}
                          onClick={() => stepPrice(row.key, 1)}
                          className="flex h-4 w-full items-center justify-center rounded-[3px] text-ink-faint outline-hidden hover:bg-terminal-hover hover:text-ink"
                        >
                          <ChevronUp size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label={copy("Decrease price")}
                          title={copy("Decrease price")}
                          onClick={() => stepPrice(row.key, -1)}
                          className="flex h-4 w-full items-center justify-center rounded-[3px] text-ink-faint outline-hidden hover:bg-terminal-hover hover:text-ink"
                        >
                          <ChevronDown size={11} />
                        </button>
                      </div>
                    )}
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        aria-label={copy("Remove condition")}
                        title={copy("Remove condition")}
                        className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint hover:bg-terminal-hover hover:text-bear"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={addRow}
                  disabled={!canAddCondition}
                  title={
                    canAddCondition
                      ? copy("Add condition")
                      : copy("Multiple conditions are not available while editing")
                  }
                  data-testid="alert-add-condition"
                  className="inline-flex items-center gap-1 text-sm text-[#2962ff] hover:opacity-80 disabled:cursor-default disabled:text-ink-faint"
                >
                  <Plus size={14} />
                  {copy("Add condition")}
                </button>
                <span
                  aria-hidden
                  title={copy("Each condition is checked against the live price")}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-ink-faint text-xs font-semibold leading-none text-ink-faint"
                >
                  ?
                </span>
              </div>
            </div>
          </div>

          <div className="my-4 border-t border-terminal-border" />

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

          {/* Message */}
          <div className={cn("flex items-start", messageExpanded ? "pt-1" : "h-[30px] items-center")}>
            <span className="w-[131px] shrink-0 text-sm text-ink-muted">{copy("Message")}</span>
            <div className="relative min-w-0 flex-1">
              {messageExpanded ? (
                <textarea
                  aria-label="Alert message"
                  data-testid="alert-message-input"
                  value={message}
                  maxLength={MAX_ALERT_MESSAGE_LENGTH}
                  rows={3}
                  onChange={(event) => {
                    setMessageCustom(true);
                    setMessage(event.target.value);
                  }}
                  className="w-full resize-none rounded-lg border border-terminal-border bg-terminal-panel-2 px-2 py-2 pr-8 text-sm text-ink outline-hidden focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15"
                />
              ) : (
                <button
                  type="button"
                  aria-label="Alert message"
                  data-testid="alert-message-input"
                  onClick={() => setMessageExpanded(true)}
                  className="flex h-[30px] max-w-full items-center gap-1 text-left text-sm text-ink"
                >
                  <span className={cn("truncate", !message && "text-ink-faint")}>
                    {message || copy("Generated from the condition")}
                  </span>
                  <ChevronRightIcon />
                </button>
              )}
              {messageExpanded && (
                <button
                  type="button"
                  data-testid="alert-message-expand"
                  aria-label="Collapse message"
                  onClick={() => setMessageExpanded(false)}
                  className="absolute right-0 top-0 flex h-[30px] w-6 items-center justify-center text-ink-faint hover:text-ink"
                >
                  <ChevronDown size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Notifications */}
          <div className="flex h-[30px] items-center">
            <span className="w-[131px] shrink-0 text-sm text-ink-muted">
              {copy("Notifications")}
            </span>
            <Dropdown
              align="left"
              width={300}
              panelStyle={{ zIndex: 1400 }}
              panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised p-2 shadow-popover"
              trigger={(isOpen) => (
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isOpen}
                  data-testid="alert-notifications-trigger"
                  className="inline-flex h-[30px] max-w-full items-center gap-1 text-left text-sm text-ink outline-hidden"
                >
                  <span className="min-w-0 truncate">{notificationSummary}</span>
                  <ChevronRightIcon />
                </button>
              )}
            >
              {() => (
                <div role="listbox" aria-label="Notification channels" data-testid="alert-notifications-menu">
                  {ALERT_CHANNELS.map((channel) => {
                    const selected = channels.includes(channel);
                    return (
                      <label
                        key={channel}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-terminal-hover"
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() =>
                            setChannels((current) =>
                              current.includes(channel)
                                ? current.filter((item) => item !== channel)
                                : [...current, channel],
                            )
                          }
                          className="h-3.5 w-3.5 accent-[#2962ff]"
                        />
                        {copy(CHANNEL_LABEL[channel])}
                      </label>
                    );
                  })}
                  <div className="mt-1 border-t border-terminal-border px-2 pt-2 text-xs leading-4 text-ink-faint">
                    {copy("Notification schedule: 24/7")}
                  </div>
                </div>
              )}
            </Dropdown>
          </div>

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-bear/30 bg-bear/10 px-2.5 py-2 text-xs leading-4 text-bear">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          data-dialog-footer
          className="flex shrink-0 items-center justify-between border-t border-terminal-border px-5"
          style={{ height: 67 }}
        >
          <div>
            {mode === "edit" && alert && (
              <button
                type="button"
                onClick={() => {
                  deleteAlert(alert.id);
                  onClose();
                }}
                className="inline-flex h-[34px] items-center gap-1 rounded-lg px-2 text-sm font-semibold text-bear hover:bg-bear/10"
              >
                <Trash2 size={14} />
                {copy("Delete")}
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="h-[34px] rounded-lg border border-terminal-border px-[11px] text-sm text-ink hover:bg-terminal-hover"
            >
              {copy("Cancel")}
            </button>
            <button
              type="button"
              onClick={submit}
              data-testid="alert-submit"
              className="h-[34px] rounded-lg bg-(--alert-cta) px-[11px] text-sm font-semibold text-white hover:opacity-90"
            >
              {mode === "create" ? copy("Create alert") : copy("Save")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PopOutGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2.3" y="2.3" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <rect x="9.5" y="2.3" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <rect x="2.3" y="9.5" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9.7 11.6h4M11.7 9.6v4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function CrossingGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2.5 5.5 13.5 10.5M2.5 10.5 13.5 5.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M6 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CreateAlertDialog({
  open,
  initialSymbol,
  initialPrice,
  onClose,
}: {
  open: boolean;
  initialSymbol?: string;
  initialPrice?: number;
  onClose: () => void;
}) {
  return (
    <AlertFormDialog
      open={open}
      mode="create"
      initialSymbol={initialSymbol}
      initialPrice={initialPrice}
      onClose={onClose}
    />
  );
}
