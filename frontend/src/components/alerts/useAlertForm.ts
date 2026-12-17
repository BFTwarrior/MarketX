"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { symbolAtom } from "@/store/chartStore";
import { themeAtom } from "@/store/uiStore";
import { marketCandleSeriesAtom, marketQuoteAtom, selectedTimeframeAtom } from "@/store/marketDataStore";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { useAlertStore, type Alert, type AlertCondition } from "@/store/alertStore";
import {
  alertChannelsFromFlags, expiresAtForExpiryKind, type AlertChannel, type AlertExpiryKind,
} from "@/store/alertModel";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { symbolAliasCandidates } from "@/services/market-data/symbolAliases";
import { conditionForTargetSide } from "@/services/alertConditions";
import { fmtPrice } from "@/utils/format";
import { useI18n } from "@/hooks/useI18n";
import { translateLegacyCopy } from "@/i18n/documentLocalization";
import {
  formatTargetPrice, OPERATOR_LABEL, parseTargetPrice, type ConditionRow, type OperatorValue,
} from "./AlertFormCondition";
import { backendSessionAtom } from "@/store/authStore";
import { buildSubmit } from "./alertSubmission";

const EXPIRY_LABEL: Record<AlertExpiryKind, string> = {
  never: "No limit",
  endOfDay: "End of day",
  oneWeek: "1 week",
  oneMonth: "1 month",
  custom: "Custom date",
};

let rowSequence = 0;
export function newRow(price = ""): ConditionRow {
  rowSequence += 1;
  return { key: `row-${rowSequence}`, operator: "cross", price };
}

function localDateTimeValue(epochSeconds: number | null | undefined): string {
  if (typeof epochSeconds !== "number" || !Number.isFinite(epochSeconds)) {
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

function useFormState({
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

  const backend = useAtomValue(backendSessionAtom);
  return {
    chartSymbol, createAlert, updateAlert, deleteAlert, locale, copy, symbol, setSymbol,
    displaySymbol, generatedMessage, rows, setRows, priceEditedRef, recurring, setRecurring,
    expiryKind, setExpiryKind, customExpiry, setCustomExpiry, message, setMessage,
    messageCustom, setMessageCustom, channels, setChannels, messageExpanded,
    setMessageExpanded, error, setError, ctaColor, livePrice, precision, sortedSymbols,
    geometryLocked, channelLocked, isDrawingTarget, canAddCondition, open, mode, alert,
    initialSymbol, initialPrice, onClose, onSaved, backend,
  };
}

export type FormState = ReturnType<typeof useFormState>;

function useFormInitialization(form: FormState) {
  const {
    chartSymbol, symbol, setSymbol, displaySymbol, generatedMessage, rows, setRows,
    priceEditedRef, setRecurring, setExpiryKind, setCustomExpiry, message,
    setMessage, messageCustom, setMessageCustom, setChannels, setMessageExpanded,
    setError, livePrice, precision, open, mode, alert, initialSymbol, initialPrice, onClose,
  } = form;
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
}

export function useAlertForm(props: AlertFormDialogProps) {
  const form = useFormState(props);
  useFormInitialization(form);
  const { locale, copy, rows, setRows, priceEditedRef, livePrice, precision, canAddCondition } = form;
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
  const submit = buildSubmit(form, resolveOperator);
  return { ...form, expiryOptionLabel, stepPrice, updateRow, addRow, removeRow, submit };
}

export type AlertForm = ReturnType<typeof useAlertForm>;
