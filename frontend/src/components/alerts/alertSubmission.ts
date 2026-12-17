"use client";

import { type Alert, type AlertCondition } from "@/store/alertStore";
import { expiresAtForExpiryKind } from "@/store/alertModel";
import { parseTargetPrice, type ConditionRow, type OperatorValue } from "./AlertFormCondition";
import type { FormState } from "./useAlertForm";

export function buildSubmit(form: FormState, resolveOperator: (operator: OperatorValue, target: number) => AlertCondition) {
  const {
    createAlert, updateAlert, copy, symbol, generatedMessage, rows, recurring, expiryKind,
    customExpiry, message, messageCustom, channels, setError, precision, mode, alert, onClose,
    onSaved,
  } = form;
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
  return submit;
}
